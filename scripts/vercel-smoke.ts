#!/usr/bin/env bun
// Live smoke test for Vercel deployments: scaffolds each combination, validates
// the generated vercel.json and env-sync script, builds the web service with the
// exact generated buildCommand, and boots the server entrypoint locally.
// Runs fully offline (no Vercel account needed). Usage: bun run smoke:vercel
import { existsSync } from "node:fs";
import { appendFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { $, sleep } from "bun";

import {
  appendToResults,
  getResultsPath,
  recordResult,
  resetResults,
  runCliScaffold,
  tailFile,
} from "./smoke-utils";

interface VercelSmokeTest {
  name: string;
  flags: string[];
  webKind: "vite" | "rrssr" | "next" | "astro" | "none";
  serverRuntime: "bun" | "node" | "none";
  vercelGuard: boolean;
}

type VercelService = {
  buildCommand?: string;
};

type VercelConfig = {
  services?: {
    web?: VercelService;
    server?: VercelService;
  };
  rewrites?: Record<string, string>[];
};

interface ServerState {
  process: ReturnType<typeof Bun.spawn>;
  log: Promise<void>;
}

function smokeTest(
  name: string,
  flags: string,
  webKind: VercelSmokeTest["webKind"],
  serverRuntime: VercelSmokeTest["serverRuntime"],
  vercelGuard: boolean,
): VercelSmokeTest {
  return { name, flags: flags.split(" "), webKind, serverRuntime, vercelGuard };
}

const TESTS: VercelSmokeTest[] = [
  smokeTest(
    "tsr-hono-bun-combined",
    "--frontend tanstack-router --backend hono --runtime bun --database sqlite --orm drizzle --db-setup none --web-deploy vercel --server-deploy vercel --api trpc --auth better-auth --payments none --addons none --examples none --package-manager bun",
    "vite",
    "bun",
    false,
  ),
  smokeTest(
    "rr-hono-bun-combined",
    "--frontend react-router --backend hono --runtime bun --database none --orm none --db-setup none --web-deploy vercel --server-deploy vercel --api orpc --auth none --payments none --addons none --examples none --package-manager bun",
    "rrssr",
    "bun",
    false,
  ),
  smokeTest(
    "next-hono-node-combined",
    "--frontend next --backend hono --runtime node --database none --orm none --db-setup none --web-deploy vercel --server-deploy vercel --api trpc --auth none --payments none --addons none --examples none --package-manager bun",
    "next",
    "node",
    true,
  ),
  smokeTest(
    "next-self-web-only",
    "--frontend next --backend self --runtime none --database none --orm none --db-setup none --web-deploy vercel --server-deploy none --api orpc --auth none --payments none --addons none --examples none --package-manager bun",
    "next",
    "none",
    false,
  ),
  smokeTest(
    "astro-elysia-bun-combined",
    "--frontend astro --backend elysia --runtime bun --database none --orm none --db-setup none --web-deploy vercel --server-deploy vercel --api orpc --auth none --payments none --addons none --examples none --package-manager bun",
    "astro",
    "bun",
    true,
  ),
  smokeTest(
    "elysia-node-server-only",
    "--frontend none --backend elysia --runtime node --database none --orm none --db-setup none --web-deploy none --server-deploy vercel --api trpc --auth none --payments none --addons none --examples none --package-manager bun",
    "none",
    "node",
    true,
  ),
  smokeTest(
    "express-node-server-only",
    "--frontend none --backend express --runtime node --database none --orm none --db-setup none --web-deploy none --server-deploy vercel --api orpc --auth none --payments none --addons none --examples none --package-manager bun",
    "none",
    "node",
    false,
  ),
];

const REPO = path.resolve(import.meta.dir, "..");
const SCRATCH = path.join(REPO, ".scratch-vercel-smoke");
const LOGS = path.join(SCRATCH, ".logs");
const resultsPath = getResultsPath("vercel-smoke-results.txt");
const SERVER_PORT = 3000;

async function readStream(stream: ReadableStream<Uint8Array> | null | undefined): Promise<string> {
  if (!stream) return "";
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let output = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      output += decoder.decode(value, { stream: true });
    }
    output += decoder.decode();
  } finally {
    reader.releaseLock();
  }
  return output;
}

async function startServer(
  args: string[],
  cwd: string,
  logPath: string,
  extraEnv: Record<string, string> = {},
): Promise<ServerState> {
  const proc = Bun.spawn(args, {
    cwd,
    env: { ...process.env, ...extraEnv },
    stdout: "pipe",
    stderr: "pipe",
  });
  const log = Promise.all([readStream(proc.stdout), readStream(proc.stderr)]).then(
    async ([stdout, stderr]) => {
      await writeFile(logPath, `${stdout}${stderr}`);
    },
  );
  return { process: proc, log };
}

async function stopServer(state: ServerState | undefined): Promise<void> {
  if (state) {
    if (state.process.exitCode === null) state.process.kill();
    await state.process.exited;
    await state.log;
  }
  await sleep(1_000);
  const lsofPath = Bun.which("lsof");
  if (lsofPath) {
    const result = await $`${lsofPath} -ti tcp:${SERVER_PORT}`.nothrow().quiet();
    const pids = result.stdout
      .toString()
      .split(/\s+/)
      .filter(Boolean)
      .map(Number)
      .filter((pid) => Number.isInteger(pid) && pid > 0);
    for (const pid of pids) {
      try {
        process.kill(pid, "SIGTERM");
      } catch {
        // The process already exited.
      }
    }
  }
}

async function waitForServer(url: string): Promise<string | null> {
  for (let attempt = 0; attempt < 30; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(2_000) });
      if (response.ok) return await response.text();
    } catch {
      // Server is not listening yet.
    }
    await sleep(500);
  }
  return null;
}

async function serverIsReachable(url: string): Promise<boolean> {
  try {
    await fetch(url, { signal: AbortSignal.timeout(2_000) });
    return true;
  } catch {
    return false;
  }
}

function resolveNodeBin(): string {
  return Bun.which("node") ?? "node";
}

function hasWebOutput(projectDir: string, webKind: VercelSmokeTest["webKind"]): boolean {
  const webDir = path.join(projectDir, "apps/web");
  if (webKind === "vite") return existsSync(path.join(webDir, "dist/index.html"));
  if (webKind === "rrssr") {
    return (
      existsSync(path.join(webDir, "build/client")) &&
      existsSync(path.join(webDir, "build/server/index.js"))
    );
  }
  if (webKind === "next") return existsSync(path.join(webDir, ".next"));
  if (webKind === "astro") return existsSync(path.join(webDir, ".vercel/output/config.json"));
  return true;
}

function webOutputFailure(webKind: VercelSmokeTest["webKind"]): string {
  if (webKind === "rrssr") return "web-output(build/server)";
  if (webKind === "astro") return "web-output(.vercel/output)";
  return "web-output";
}

await resetResults(resultsPath);
await mkdir(SCRATCH, { recursive: true });
await mkdir(LOGS, { recursive: true });

let passed = 0;
const failedResults: string[] = [];

for (const [index, test] of TESTS.entries()) {
  const dir = path.join(SCRATCH, test.name);
  const label = `RESULT ${test.name}`;
  await recordResult(resultsPath, `=== [${index + 1}/${TESTS.length}] ${test.name} ===`);
  await rm(dir, { recursive: true, force: true });

  const scaffoldLog = path.join(LOGS, `${test.name}-scaffold.log`);
  await runCliScaffold({
    repoRoot: REPO,
    cwd: SCRATCH,
    name: test.name,
    flags: test.flags,
    extraArgs: ["--install", "--no-git"],
    logPath: scaffoldLog,
  });

  if (!existsSync(dir)) {
    const line = `${label}: FAIL (scaffold, log: ${scaffoldLog})`;
    failedResults.push(line);
    await recordResult(resultsPath, line);
    continue;
  }

  const failures: string[] = [];
  const configLog = path.join(LOGS, `${test.name}-config.log`);
  const webBuildLog = path.join(LOGS, `${test.name}-webbuild.log`);
  const serverLog = path.join(LOGS, `${test.name}-server.log`);

  let vercelConfig: VercelConfig | null = null;
  try {
    vercelConfig = JSON.parse(
      await readFile(path.join(dir, "vercel.json"), "utf8"),
    ) as VercelConfig;
    const wantWeb = test.webKind !== "none";
    const wantServer = test.serverRuntime !== "none";
    if (wantWeb !== Boolean(vercelConfig.services?.web)) throw new Error("web service mismatch");
    if (wantServer !== Boolean(vercelConfig.services?.server)) {
      throw new Error("server service mismatch");
    }
    if (!Array.isArray(vercelConfig.rewrites) || vercelConfig.rewrites.length === 0) {
      throw new Error("missing rewrites");
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await appendFile(configLog, `${message}\n`);
    failures.push("vercel.json");
  }

  if (!existsSync(path.join(dir, "scripts/sync-vercel-env.ts"))) {
    failures.push("sync-script-missing");
  } else {
    const syncParse = await $`${process.execPath} build scripts/sync-vercel-env.ts --target=node`
      .cwd(dir)
      .nothrow()
      .quiet();
    await appendFile(configLog, `${syncParse.stdout.toString()}${syncParse.stderr.toString()}`);
    if (syncParse.exitCode !== 0) failures.push("sync-script-parse");
  }

  if (test.webKind !== "none" && failures.length === 0) {
    const buildCommand = vercelConfig?.services?.web?.buildCommand ?? "bun run build";
    const build = await $`${{ raw: buildCommand }}`
      .cwd(path.join(dir, "apps/web"))
      .nothrow()
      .quiet();
    await writeFile(webBuildLog, `${build.stdout.toString()}${build.stderr.toString()}`);
    if (build.exitCode !== 0) {
      failures.push("web-build");
    } else if (!hasWebOutput(dir, test.webKind)) {
      failures.push(webOutputFailure(test.webKind));
    }
  }

  if (test.serverRuntime !== "none" && failures.length === 0) {
    const serverDir = path.join(dir, "apps/server");
    const serverArgs =
      test.serverRuntime === "bun"
        ? [process.execPath, "run", "src/index.ts"]
        : [resolveNodeBin(), "--import", "tsx", "src/index.ts"];

    const state = await startServer(serverArgs, serverDir, serverLog);
    const body = await waitForServer(`http://localhost:${SERVER_PORT}/`);
    if (body === null) failures.push("server-no-listen");
    else if (!body.includes("OK")) failures.push("server-body");
    await stopServer(state);

    if (test.vercelGuard) {
      const guardState = await startServer(serverArgs, serverDir, serverLog, { VERCEL: "1" });
      await sleep(3_000);
      const bound = await serverIsReachable(`http://localhost:${SERVER_PORT}/`);
      if (bound) failures.push("vercel-guard-bound");
      await stopServer(guardState);
    }
  }

  if (failures.length === 0) {
    passed++;
    await recordResult(resultsPath, `${label}: PASS`);
  } else {
    const line = `${label}: FAIL (${failures.join(" ")})`;
    failedResults.push(line);
    await recordResult(resultsPath, line);
    const tail = [await tailFile(webBuildLog, 15), await tailFile(serverLog, 15)]
      .filter(Boolean)
      .join("\n");
    if (tail) await appendToResults(resultsPath, `${tail}\n`);
  }
}

await recordResult(resultsPath, "=== DONE ===");
await recordResult(resultsPath, `${passed}/${TESTS.length} passed`);
for (const line of failedResults) console.log(line);
process.exit(passed === TESTS.length ? 0 : 1);
