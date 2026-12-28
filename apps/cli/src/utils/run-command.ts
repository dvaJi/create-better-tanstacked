import { spawn } from "node:child_process";

export type CommandOptions = {
  cwd?: string;
  env?: Record<string, string | undefined>;
  reject?: boolean;
  stdio?: "pipe" | "inherit" | "ignore";
  stderr?: "pipe" | "inherit" | "ignore";
  cancelSignal?: AbortSignal;
  timeout?: number;
  forceKillAfterDelay?: number;
  onStdout?: (chunk: string) => void;
  onStderr?: (chunk: string) => void;
};

export type CommandResult = {
  stdout: string;
  stderr: string;
  exitCode: number;
};

export type TemplateValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | ReadonlyArray<string | number | boolean | null | undefined>;

type StreamMode = "pipe" | "inherit" | "ignore";

type ResolvedStreams = {
  stdin: "inherit" | "ignore";
  stdout: StreamMode;
  stderr: StreamMode;
};

type TemplateTag = (
  strings: TemplateStringsArray,
  ...values: TemplateValue[]
) => Promise<CommandResult>;

type ParsedCommand = {
  command: string;
  args: string[];
};

function resolveStreams(options: CommandOptions): ResolvedStreams {
  const mode = options.stdio ?? "pipe";
  return {
    stdin: mode === "inherit" ? "inherit" : "ignore",
    stdout: mode,
    stderr: options.stderr ?? mode,
  };
}

function stripFinalNewline(value: string): string {
  return value.replace(/\r?\n$/, "");
}

function makeError(command: string, args: string[], result: CommandResult): Error {
  const detail = result.stderr || result.stdout;
  const error = new Error(
    `Command failed (exit ${result.exitCode}): ${command} ${args.join(" ")}${detail ? `\n${detail}` : ""}`,
  ) as Error & { exitCode: number; stdout: string; stderr: string };
  error.exitCode = result.exitCode;
  error.stdout = result.stdout;
  error.stderr = result.stderr;
  return error;
}

function mergeEnv(env: Record<string, string | undefined> | undefined): NodeJS.ProcessEnv {
  return env ? { ...process.env, ...env } : process.env;
}

async function readWebStream(
  stream: ReadableStream<Uint8Array> | null | undefined,
  onChunk?: (chunk: string) => void,
): Promise<string> {
  if (!stream) return "";
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let output = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const text = decoder.decode(value, { stream: true });
      output += text;
      onChunk?.(text);
    }
    const remaining = decoder.decode();
    output += remaining;
    if (remaining) onChunk?.(remaining);
  } finally {
    reader.releaseLock();
  }
  return output;
}

async function runWithBun(
  command: string,
  args: string[],
  options: CommandOptions,
  streams: ResolvedStreams,
): Promise<CommandResult> {
  const proc = Bun.spawn([command, ...args], {
    cwd: options.cwd,
    env: mergeEnv(options.env),
    stdin: streams.stdin,
    stdout: streams.stdout,
    stderr: streams.stderr,
  });

  const abortHandler = () => proc.kill();
  if (options.cancelSignal) {
    if (options.cancelSignal.aborted) proc.kill();
    else options.cancelSignal.addEventListener("abort", abortHandler, { once: true });
  }
  let timedOut = false;
  const timer = options.timeout
    ? setTimeout(() => {
        timedOut = true;
        proc.kill();
      }, options.timeout)
    : undefined;

  try {
    const [stdout, stderr, exitCode] = await Promise.all([
      readWebStream(proc.stdout, options.onStdout),
      readWebStream(proc.stderr, options.onStderr),
      proc.exited,
    ]);
    if (timer) clearTimeout(timer);
    options.cancelSignal?.removeEventListener("abort", abortHandler);
    const result: CommandResult = {
      stdout: stripFinalNewline(stdout),
      stderr: stripFinalNewline(timedOut ? `${stderr}\nCommand timed out`.trimStart() : stderr),
      exitCode: timedOut ? 1 : exitCode,
    };
    if (result.exitCode !== 0 && options.reject !== false) {
      throw makeError(command, args, result);
    }
    return result;
  } catch (error) {
    if (timer) clearTimeout(timer);
    options.cancelSignal?.removeEventListener("abort", abortHandler);
    if (error instanceof Error && "exitCode" in error) throw error;
    if (options.reject === false) {
      return {
        stdout: "",
        stderr: error instanceof Error ? error.message : String(error),
        exitCode: 1,
      };
    }
    throw error;
  }
}

function runWithNode(
  command: string,
  args: string[],
  options: CommandOptions,
  streams: ResolvedStreams,
): Promise<CommandResult> {
  return new Promise((resolve, reject) => {
    let stdout = "";
    let stderr = "";
    let settled = false;
    let timedOut = false;

    const child = spawn(command, args, {
      cwd: options.cwd,
      env: mergeEnv(options.env),
      stdio: [streams.stdin, streams.stdout, streams.stderr],
      signal: options.cancelSignal,
      windowsHide: true,
    });

    const timer = options.timeout
      ? setTimeout(() => {
          timedOut = true;
          child.kill();
        }, options.timeout)
      : undefined;

    const finish = (exitCode: number) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      const result: CommandResult = {
        stdout: stripFinalNewline(stdout),
        stderr: stripFinalNewline(timedOut ? `${stderr}\nCommand timed out`.trimStart() : stderr),
        exitCode: timedOut ? 1 : exitCode,
      };
      if (result.exitCode === 0 || options.reject === false) {
        resolve(result);
      } else {
        reject(makeError(command, args, result));
      }
    };

    child.stdout?.on("data", (chunk: Buffer | string) => {
      const text = String(chunk);
      stdout += text;
      options.onStdout?.(text);
    });
    child.stderr?.on("data", (chunk: Buffer | string) => {
      const text = String(chunk);
      stderr += text;
      options.onStderr?.(text);
    });
    child.on("error", (error) => {
      if (settled) return;
      if (options.reject === false) {
        stderr += error.message;
        finish(1);
        return;
      }
      settled = true;
      if (timer) clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => finish(code ?? 1));
  });
}

export async function runCommand(
  command: string,
  args: string[] = [],
  options: CommandOptions = {},
): Promise<CommandResult> {
  if (!command) throw new Error("Command is required");
  const streams = resolveStreams(options);
  if (process.versions.bun) {
    return runWithBun(command, args, options, streams);
  }
  return runWithNode(command, args, options, streams);
}

function parseTemplate(strings: TemplateStringsArray, values: TemplateValue[]): ParsedCommand {
  const tokens: string[] = [];
  let current = "";
  let hasCurrent = false;
  let quote: "'" | '"' | null = null;

  const flush = () => {
    if (hasCurrent) {
      tokens.push(current);
      current = "";
      hasCurrent = false;
    }
  };

  const appendStatic = (text: string) => {
    for (let index = 0; index < text.length; index++) {
      const char = text[index]!;
      if (quote) {
        if (char === quote) quote = null;
        else if (char === "\\" && quote === '"' && index + 1 < text.length) {
          index++;
          current += text[index];
          hasCurrent = true;
        } else {
          current += char;
          hasCurrent = true;
        }
        continue;
      }
      if (char === "'" || char === '"') {
        quote = char;
        hasCurrent = true;
        continue;
      }
      if (/\s/.test(char)) {
        flush();
        continue;
      }
      if (char === "\\" && index + 1 < text.length) {
        index++;
        current += text[index];
        hasCurrent = true;
        continue;
      }
      current += char;
      hasCurrent = true;
    }
  };

  const appendValue = (value: TemplateValue) => {
    if (Array.isArray(value)) {
      flush();
      for (const item of value) tokens.push(String(item));
      return;
    }
    current += value === undefined || value === null ? "" : String(value);
    hasCurrent = true;
  };

  for (let index = 0; index < strings.length; index++) {
    appendStatic(strings[index] ?? "");
    if (index < values.length) appendValue(values[index]!);
  }
  flush();

  const [command, ...args] = tokens;
  if (!command) throw new Error("Command is required");
  return { command, args };
}

export function $(
  strings: TemplateStringsArray,
  ...values: TemplateValue[]
): Promise<CommandResult>;
export function $(options: CommandOptions): TemplateTag;
export function $(
  first?: CommandOptions | TemplateStringsArray,
  ...rest: TemplateValue[]
): Promise<CommandResult> | TemplateTag {
  if (first !== undefined && "raw" in first) {
    const { command, args } = parseTemplate(first, rest);
    return runCommand(command, args);
  }
  const options = (first as CommandOptions | undefined) ?? {};
  return (strings, ...values) => {
    const { command, args } = parseTemplate(strings, values);
    return runCommand(command, args, options);
  };
}
