import { chmodSync, cpSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";

export type BunBuildOptions = {
  entrypoints: string[];
  root: string;
  outdir?: string;
  dts?: boolean;
  banner?: string;
  define?: Record<string, string>;
  executable?: string[];
  assets?: Array<{ from: string; to: string }>;
  sourcemap?: "linked" | "none";
};

function runtimeExternalDeps(): string[] {
  const packageJson = JSON.parse(
    readFileSync(path.join(process.cwd(), "package.json"), "utf8"),
  ) as { dependencies?: Record<string, string> };

  return Object.keys(packageJson.dependencies ?? {}).flatMap((name) => [name, `${name}/*`]);
}

export async function buildPackage(options: BunBuildOptions): Promise<void> {
  const outdir = options.outdir ?? "dist";
  rmSync(outdir, { recursive: true, force: true });

  const result = await Bun.build({
    entrypoints: options.entrypoints,
    outdir,
    target: "node",
    format: "esm",
    splitting: true,
    root: options.root,
    naming: { entry: "[dir]/[name].mjs" },
    dts: options.dts ?? false,
    external: runtimeExternalDeps(),
    banner: options.banner,
    sourcemap: options.sourcemap ?? "linked",
    define: options.define,
  });

  for (const output of result.outputs) {
    if (output.kind === "aot-source") {
      rmSync(output.path, { force: true });
    }
  }

  for (const file of options.executable ?? []) {
    if (process.platform !== "win32") {
      chmodSync(path.join(outdir, file), 0o755);
    }
  }

  copyAssets(options, outdir);
}

function copyAssets(options: BunBuildOptions, outdir: string): void {
  for (const asset of options.assets ?? []) {
    cpSync(asset.from, path.join(outdir, asset.to), { recursive: true, force: true });
  }
}

function watchArgs(options: BunBuildOptions, outdir: string): string[] {
  const args = [
    "build",
    ...options.entrypoints,
    "--outdir",
    outdir,
    "--target",
    "node",
    "--format",
    "esm",
    "--splitting",
    "--root",
    options.root,
    "--entry-naming",
    "[dir]/[name].mjs",
    `--sourcemap=${options.sourcemap ?? "linked"}`,
    "--watch",
  ];

  if (options.dts) args.push("--dts");
  for (const external of runtimeExternalDeps()) args.push("--external", external);
  if (options.banner) args.push("--banner", options.banner);
  for (const [key, value] of Object.entries(options.define ?? {})) {
    args.push(`--define=${key}:${value}`);
  }

  return args;
}

export async function watchPackage(options: BunBuildOptions): Promise<void> {
  const outdir = options.outdir ?? "dist";
  rmSync(outdir, { recursive: true, force: true });
  copyAssets(options, outdir);

  const child = Bun.spawn([process.execPath, ...watchArgs(options, outdir)], {
    stdio: ["inherit", "inherit", "inherit"],
  });
  const exitCode = await child.exited;
  if (exitCode !== 0) process.exit(exitCode);
}
