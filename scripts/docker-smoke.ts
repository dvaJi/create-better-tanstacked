#!/usr/bin/env bun
// Live smoke test for Docker deployments: scaffolds each combination, builds
// the images, starts the stack, and probes the running services.
// Requires a running Docker daemon. Usage: bun run smoke:docker
import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { $, sleep } from "bun";

import {
  appendToResults,
  getResultsPath,
  recordResult,
  resetResults,
  runCliScaffold,
} from "./smoke-utils";

interface DockerSmokeTest {
  name: string;
  flags: string[];
  webInternal: "3001" | "80" | "none";
  hasServer: boolean;
  spa: boolean;
}

function smokeTest(
  name: string,
  flags: string,
  webInternal: "3001" | "80" | "none",
  hasServer: boolean,
  spa: boolean,
): DockerSmokeTest {
  return { name, flags: flags.split(" "), webInternal, hasServer, spa };
}

const TESTS: DockerSmokeTest[] = [
  smokeTest(
    "next-hono-node-pnpm",
    "--frontend next --backend hono --runtime node --database postgres --orm drizzle --db-setup docker --web-deploy docker --server-deploy docker --api trpc --auth better-auth --payments none --addons turborepo --examples none --package-manager pnpm",
    "3001",
    true,
    false,
  ),
  smokeTest(
    "nuxt-fastify-node-pnpm",
    "--frontend nuxt --backend fastify --runtime node --database none --orm none --db-setup none --web-deploy docker --server-deploy docker --api orpc --auth none --payments none --addons none --examples none --package-manager pnpm",
    "3001",
    true,
    false,
  ),
  smokeTest(
    "nuxt-express-node-npm",
    "--frontend nuxt --backend express --runtime node --database postgres --orm drizzle --db-setup docker --web-deploy docker --server-deploy docker --api orpc --auth none --payments none --addons none --examples none --package-manager npm",
    "3001",
    true,
    false,
  ),
  smokeTest(
    "svelte-self-npm",
    "--frontend svelte --backend self --runtime none --database postgres --orm drizzle --db-setup docker --web-deploy docker --server-deploy none --api orpc --auth better-auth --payments none --addons none --examples none --package-manager npm",
    "3001",
    false,
    false,
  ),
  smokeTest(
    "astro-elysia-bun-bun",
    "--frontend astro --backend elysia --runtime bun --database none --orm none --db-setup none --web-deploy docker --server-deploy docker --api orpc --auth none --payments none --addons none --examples none --package-manager bun",
    "3001",
    true,
    false,
  ),
  smokeTest(
    "react-router-npm",
    "--frontend react-router --backend none --runtime none --database none --orm none --db-setup none --web-deploy docker --server-deploy none --api none --auth none --payments none --addons none --examples none --package-manager npm",
    "3001",
    false,
    false,
  ),
  smokeTest(
    "tanstack-router-hono-bun-bun",
    "--frontend tanstack-router --backend hono --runtime bun --database postgres --orm drizzle --db-setup docker --web-deploy docker --server-deploy docker --api trpc --auth better-auth --payments none --addons turborepo --examples none --package-manager bun",
    "80",
    true,
    true,
  ),
  smokeTest(
    "tanstack-start-express-node-pnpm",
    "--frontend tanstack-start --backend express --runtime node --database none --orm none --db-setup none --web-deploy docker --server-deploy docker --api orpc --auth none --payments none --addons none --examples none --package-manager pnpm",
    "3001",
    true,
    false,
  ),
  smokeTest(
    "solid-bun",
    "--frontend solid --backend none --runtime none --database none --orm none --db-setup none --web-deploy docker --server-deploy none --api none --auth none --payments none --addons none --examples none --package-manager bun",
    "80",
    false,
    true,
  ),
  smokeTest(
    "mongo-hono-bun-bun",
    "--frontend tanstack-router --backend hono --runtime bun --database mongodb --orm mongoose --db-setup docker --web-deploy docker --server-deploy docker --api orpc --auth none --payments none --addons none --examples none --package-manager bun",
    "80",
    true,
    true,
  ),
  smokeTest(
    "mysql-elysia-bun-prisma",
    "--frontend tanstack-start --backend elysia --runtime bun --database mysql --orm prisma --db-setup docker --web-deploy docker --server-deploy docker --api orpc --auth better-auth --payments none --addons turborepo --examples none --package-manager bun",
    "3001",
    true,
    false,
  ),
  smokeTest(
    "fastify-node-server-only-npm",
    "--frontend none --backend fastify --runtime node --database postgres --orm drizzle --db-setup docker --web-deploy none --server-deploy docker --api orpc --auth none --payments none --addons none --examples none --package-manager npm",
    "none",
    true,
    false,
  ),
  smokeTest(
    "nuxt-self-bun",
    "--frontend nuxt --backend self --runtime none --database postgres --orm drizzle --db-setup docker --web-deploy docker --server-deploy none --api orpc --auth better-auth --payments none --addons none --examples none --package-manager bun",
    "3001",
    false,
    false,
  ),
];

const REPO = path.resolve(import.meta.dir, "..");
const SCRATCH = path.join(REPO, ".scratch-docker-smoke");
const LOGS = path.join(SCRATCH, ".logs");
const resultsPath = getResultsPath("docker-smoke-results.txt");
const problemPattern = /cannot find module|unhandled|ECONNREFUSED|EADDRINUSE|MODULE_NOT_FOUND/i;

interface ProbeResult {
  status: number;
  body: string;
}

async function probe(url: string): Promise<ProbeResult> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    return { status: response.status, body: await response.text() };
  } catch {
    return { status: 0, body: "" };
  }
}

async function rewriteComposePorts(
  composePath: string,
  webPort: number,
  serverPort: number,
  dbPort: number,
): Promise<void> {
  const content = await readFile(composePath, "utf8");
  const rewritten = content
    .replaceAll('"3001:3001"', `"${webPort}:3001"`)
    .replaceAll('"3001:80"', `"${webPort}:80"`)
    .replaceAll('"3000:3000"', `"${serverPort}:3000"`)
    .replaceAll('"5432:5432"', `"${dbPort}:5432"`)
    .replaceAll('"3306:3306"', `"${dbPort}:3306"`)
    .replaceAll('"27017:27017"', `"${dbPort}:27017"`);
  await writeFile(composePath, rewritten);
}

function countProblemLines(text: string): number {
  let count = 0;
  for (const line of text.split(/\r?\n/)) {
    if (problemPattern.test(line)) count++;
  }
  return count;
}

await resetResults(resultsPath);
await mkdir(SCRATCH, { recursive: true });
await mkdir(LOGS, { recursive: true });

let passed = 0;
const failedResults: string[] = [];

for (const [index, test] of TESTS.entries()) {
  const webPort = 4100 + index + 1;
  const serverPort = 4200 + index + 1;
  const dbPort = 4300 + index + 1;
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
    extraArgs: ["--no-install", "--no-git"],
    logPath: scaffoldLog,
  });

  const composePath = path.join(dir, "docker-compose.yml");
  if (!existsSync(composePath)) {
    const line = `${label}: FAIL (scaffold - no compose)`;
    failedResults.push(line);
    await recordResult(resultsPath, line);
    continue;
  }

  await rewriteComposePorts(composePath, webPort, serverPort, dbPort);

  const config = await $`docker compose config --quiet`.cwd(dir).nothrow().quiet();
  if (config.exitCode !== 0) {
    const line = `${label}: FAIL (compose config)`;
    failedResults.push(line);
    await recordResult(resultsPath, line);
    continue;
  }

  const buildLog = path.join(LOGS, `${test.name}-build.log`);
  const build = await $`docker compose build`.cwd(dir).nothrow().quiet();
  await writeFile(buildLog, `${build.stdout.toString()}${build.stderr.toString()}`);
  if (build.exitCode !== 0) {
    const line = `${label}: FAIL (build exit ${build.exitCode}, log: ${buildLog})`;
    failedResults.push(line);
    await recordResult(resultsPath, line);
    continue;
  }

  const upLog = path.join(LOGS, `${test.name}-up.log`);
  const up = await $`docker compose up -d --wait`.cwd(dir).nothrow().quiet();
  await writeFile(upLog, `${up.stdout.toString()}${up.stderr.toString()}`);
  await sleep(4_000);

  const failures: string[] = [];
  if (test.webInternal !== "none") {
    const webUrl = `http://localhost:${webPort}`;
    const web = await probe(webUrl);
    if (web.status !== 200) failures.push(`web:${web.status}`);
    if (!web.body.toLowerCase().includes("<html")) failures.push("web:not-html");
    if (test.spa) {
      const deepLink = await probe(`${webUrl}/some/deep/route`);
      if (deepLink.status !== 200) failures.push(`deeplink:${deepLink.status}`);
    }
  }
  if (test.hasServer) {
    const server = await probe(`http://localhost:${serverPort}`);
    if (server.status !== 200) failures.push(`server:${server.status}`);
  }

  const composeLogs = await $`docker compose logs web server`.cwd(dir).nothrow().quiet();
  const composeText = composeLogs.stdout.toString();
  const errorCount = countProblemLines(composeText);
  if (errorCount > 0) failures.push(`logs:${errorCount}-errors`);
  if (up.exitCode !== 0) failures.push(`up-exit:${up.exitCode}`);

  if (failures.length === 0) {
    passed++;
    await recordResult(resultsPath, `${label}: PASS`);
  } else {
    const line = `${label}: FAIL (${failures.join(" ")})`;
    failedResults.push(line);
    await recordResult(resultsPath, line);
    const lines = composeText.split(/\r?\n/);
    const tail = lines.slice(-15).join("\n");
    if (tail) await appendToResults(resultsPath, `${tail}\n`);
  }

  await $`docker compose down -v --rmi local`.cwd(dir).nothrow().quiet();
}

await recordResult(resultsPath, "=== DONE ===");
await recordResult(resultsPath, `${passed}/${TESTS.length} passed`);
for (const line of failedResults) console.log(line);
process.exit(passed === TESTS.length ? 0 : 1);
