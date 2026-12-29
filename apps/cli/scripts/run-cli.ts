import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const cliDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(cliDir, "../..");
const distEntry = path.join(cliDir, "dist", "cli.mjs");
const compiledBinary = path.join(
  cliDir,
  ".compile",
  process.platform === "win32" ? "create-better-tanstacked.exe" : "create-better-tanstacked",
);
const templatesAsset = path.join(repoRoot, "packages", "template-generator", "templates-binary");

const forwardedArgs = process.argv.slice(2);
const bunUsed = process.versions.bun !== undefined;
const interactiveTerminal =
  process.env.CI === undefined && process.stdin.isTTY === true && process.stdout.isTTY === true;

function runCommand(command: string, args: string[], env?: NodeJS.ProcessEnv) {
  const result = spawnSync(command, args, {
    cwd: cliDir,
    env,
    stdio: "inherit",
  });

  if (result.error) {
    process.stderr.write(`${result.error.message}\n`);
    process.exit(1);
  }

  process.exit(result.status ?? 1);
}

function getLatestMtime(target: string): number {
  if (!existsSync(target)) return 0;
  const stat = statSync(target);
  if (!stat.isDirectory()) return stat.mtimeMs;

  let latest = stat.mtimeMs;
  for (const entry of readdirSync(target, { withFileTypes: true })) {
    latest = Math.max(latest, getLatestMtime(path.join(target, entry.name)));
  }
  return latest;
}

function needsCompile(): boolean {
  if (!existsSync(compiledBinary)) return true;

  const compiledMtime = statSync(compiledBinary).mtimeMs;
  return [
    path.join(cliDir, "src"),
    path.join(cliDir, "package.json"),
    path.join(repoRoot, "packages", "template-generator", "dist"),
    path.join(repoRoot, "packages", "types", "dist"),
    templatesAsset,
  ].some((input) => getLatestMtime(input) > compiledMtime);
}

function compileCli(): boolean {
  mkdirSync(path.dirname(compiledBinary), { recursive: true });

  const result = spawnSync(
    process.execPath,
    [
      "compile",
      "--no-script",
      "--no-compile-autoload-dotenv",
      "--sourcemap=external",
      "--asset",
      "../../packages/template-generator/templates-binary",
      "--asset",
      "package.json",
      "--outfile",
      compiledBinary,
      "./src/cli.ts",
    ],
    {
      cwd: cliDir,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );

  if (result.status === 0) return true;

  if (result.stdout) process.stderr.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  return false;
}

if (bunUsed && interactiveTerminal) {
  if (!needsCompile() || compileCli()) {
    runCommand(compiledBinary, forwardedArgs, {
      ...process.env,
      BTS_TELEMETRY: process.env.BTS_TELEMETRY ?? "0",
    });
  }
}

runCommand("node", [distEntry, ...forwardedArgs]);
