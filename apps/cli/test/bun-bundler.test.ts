import { describe, expect, it } from "bun:test";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { expectSuccess, runCreateTest } from "./test-utils";

type PackageJson = {
  scripts?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

async function readServerPackage(projectDir: string): Promise<PackageJson> {
  return JSON.parse(
    await readFile(join(projectDir, "apps/server/package.json"), "utf8"),
  ) as PackageJson;
}

describe("Bun server bundler", () => {
  it("uses Bun.build for Bun package manager and Bun runtime", async () => {
    const result = await runCreateTest({
      projectName: "bun-server-build-runtime",
      runtime: "bun",
      packageManager: "bun",
    });
    expectSuccess(result);

    const serverDir = join(result.projectDir, "apps/server");
    expect(existsSync(join(serverDir, "build.mjs"))).toBe(true);
    expect(existsSync(join(serverDir, "tsdown.config.ts"))).toBe(false);

    const pkg = await readServerPackage(result.projectDir);
    expect(pkg.scripts?.build).toBe("bun run build.mjs");
    expect(pkg.devDependencies?.tsdown).toBeUndefined();
    expect(await readFile(join(serverDir, "build.mjs"), "utf8")).toContain('target: "bun"');
  });

  it("takes the Node target for a Node runtime with Bun package manager", async () => {
    const result = await runCreateTest({
      projectName: "bun-server-build-node",
      runtime: "node",
      packageManager: "bun",
    });
    expectSuccess(result);

    const serverDir = join(result.projectDir, "apps/server");
    const pkg = await readServerPackage(result.projectDir);
    expect(pkg.scripts?.build).toBe("bun run build.mjs");
    expect(pkg.devDependencies?.tsdown).toBeUndefined();
    expect(await readFile(join(serverDir, "build.mjs"), "utf8")).toContain('target: "node"');
  });

  it("keeps tsdown for non-Bun package managers", async () => {
    const result = await runCreateTest({
      projectName: "bun-server-build-npm",
      runtime: "node",
      packageManager: "npm",
    });
    expectSuccess(result);

    const serverDir = join(result.projectDir, "apps/server");
    expect(existsSync(join(serverDir, "build.mjs"))).toBe(false);
    expect(existsSync(join(serverDir, "tsdown.config.ts"))).toBe(true);

    const pkg = await readServerPackage(result.projectDir);
    expect(pkg.scripts?.build).toBe("tsdown");
    expect(pkg.devDependencies?.tsdown).toBeDefined();
  });

  it("uses Bun.build for Workers with Bun package manager", async () => {
    const result = await runCreateTest({
      projectName: "bun-server-build-workers",
      runtime: "workers",
      backend: "hono",
      database: "sqlite",
      orm: "drizzle",
      dbSetup: "d1",
      serverDeploy: "cloudflare",
      packageManager: "bun",
    });
    expectSuccess(result);

    const serverDir = join(result.projectDir, "apps/server");
    expect(existsSync(join(serverDir, "build.mjs"))).toBe(true);
    expect(existsSync(join(serverDir, "tsdown.config.ts"))).toBe(false);

    const pkg = await readServerPackage(result.projectDir);
    expect(pkg.scripts?.build).toContain("bun run build.mjs");
    expect(pkg.devDependencies?.tsdown).toBeUndefined();
    const buildScript = await readFile(join(serverDir, "build.mjs"), "utf8");
    expect(buildScript).toContain('target: "browser"');
    expect(buildScript).toContain('external.push("cloudflare:workers")');
    expect(buildScript).toContain('external.push("node:*")');
  });

  it("keeps tsdown for Workers with non-Bun package managers", async () => {
    const result = await runCreateTest({
      projectName: "bun-server-build-workers-npm",
      runtime: "workers",
      backend: "hono",
      database: "sqlite",
      orm: "drizzle",
      dbSetup: "d1",
      serverDeploy: "cloudflare",
      packageManager: "npm",
    });
    expectSuccess(result);

    const serverDir = join(result.projectDir, "apps/server");
    expect(existsSync(join(serverDir, "build.mjs"))).toBe(false);
    expect(existsSync(join(serverDir, "tsdown.config.ts"))).toBe(true);
    expect((await readServerPackage(result.projectDir)).scripts?.build).toContain("tsdown");
  });
});

describe("generated tsconfig settings", () => {
  it("sets noEmit for typecheck-only packages and rootDir for emitting packages", async () => {
    const result = await runCreateTest({
      projectName: "generated-tsconfig-settings",
      frontend: ["tanstack-router"],
      api: "orpc",
      database: "postgres",
      orm: "drizzle",
      auth: "better-auth",
      runtime: "bun",
      packageManager: "bun",
    });
    expectSuccess(result);

    const baseConfig = JSON.parse(
      await readFile(join(result.projectDir, "packages/config/tsconfig.base.json"), "utf8"),
    ) as { compilerOptions?: { noEmit?: boolean } };
    expect(baseConfig.compilerOptions?.noEmit).toBe(true);

    for (const pkg of ["api", "db", "auth"]) {
      const config = JSON.parse(
        await readFile(join(result.projectDir, `packages/${pkg}/tsconfig.json`), "utf8"),
      ) as { compilerOptions?: { noEmit?: boolean; rootDir?: string; outDir?: string } };
      expect(config.compilerOptions?.outDir).toBe("dist");
      expect(config.compilerOptions?.rootDir).toBe("src");
      expect(config.compilerOptions?.noEmit).toBe(false);
    }

    const webConfig = JSON.parse(
      await readFile(join(result.projectDir, "apps/web/tsconfig.json"), "utf8"),
    ) as { compilerOptions?: { noEmit?: boolean } };
    expect(webConfig.compilerOptions?.noEmit).toBe(true);
  });
});
