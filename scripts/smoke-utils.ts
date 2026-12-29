import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { $ } from "bun";

export interface CliScaffoldOptions {
  repoRoot: string;
  cwd: string;
  name: string;
  flags: string[];
  extraArgs: string[];
  logPath: string;
}

export function getResultsPath(defaultName: string): string {
  return process.env.RESULTS || path.join(os.tmpdir(), defaultName);
}

export async function resetResults(resultsPath: string): Promise<void> {
  await mkdir(path.dirname(resultsPath), { recursive: true });
  await writeFile(resultsPath, "");
}

export async function recordResult(resultsPath: string, line: string): Promise<void> {
  console.log(line);
  await appendFile(resultsPath, `${line}\n`);
}

export async function appendToResults(resultsPath: string, content: string): Promise<void> {
  await appendFile(resultsPath, content);
}

export async function tailFile(filePath: string, lineCount: number): Promise<string> {
  try {
    const content = await readFile(filePath, "utf8");
    const lines = content.split(/\r?\n/);
    while (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
    return lines.slice(-lineCount).join("\n");
  } catch {
    return "";
  }
}

export async function runCliScaffold(options: CliScaffoldOptions): Promise<number> {
  const cliPath = path.join(options.repoRoot, "apps/cli/src/cli.ts");
  const args = [cliPath, options.name, ...options.flags, ...options.extraArgs];
  const result = await $`${process.execPath} ${args}`
    .cwd(options.cwd)
    .env({ ...process.env, BTS_TELEMETRY: "0" })
    .nothrow()
    .quiet();
  await writeFile(options.logPath, `${result.stdout.toString()}${result.stderr.toString()}`);
  return result.exitCode;
}
