import { describe, expect, it } from "bun:test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { expectSuccess, runCreateTest } from "./test-utils";

type PackageJson = {
  scripts?: Record<string, string>;
};

async function readServerScripts(projectDir: string): Promise<Record<string, string>> {
  const packageJson = JSON.parse(
    await readFile(join(projectDir, "apps/server/package.json"), "utf8"),
  ) as PackageJson;
  return packageJson.scripts ?? {};
}

describe("Bun compile script", () => {
  it("uses bun compile when the runtime is Bun", async () => {
    const result = await runCreateTest({
      projectName: "bun-compile-runtime",
      runtime: "bun",
    });
    expectSuccess(result);

    const scripts = await readServerScripts(result.projectDir);
    expect(scripts.compile).toBe(
      "bun compile --no-script --no-compile-autoload-dotenv --sourcemap=external ./src/index.ts --outfile server",
    );
  });

  it("uses bun compile when Bun is the package manager", async () => {
    const result = await runCreateTest({
      projectName: "bun-compile-package-manager",
      runtime: "node",
      packageManager: "bun",
    });
    expectSuccess(result);

    const scripts = await readServerScripts(result.projectDir);
    expect(scripts.compile).toContain("bun compile");
  });

  it("omits the compile script when Bun is not used", async () => {
    const result = await runCreateTest({
      projectName: "bun-compile-omitted",
      runtime: "node",
      packageManager: "npm",
    });
    expectSuccess(result);

    const scripts = await readServerScripts(result.projectDir);
    expect(scripts.compile).toBeUndefined();
  });

  it("omits the compile script for Workers runtimes", async () => {
    const result = await runCreateTest({
      projectName: "bun-compile-workers",
      runtime: "workers",
      backend: "hono",
      database: "sqlite",
      orm: "drizzle",
      dbSetup: "d1",
      serverDeploy: "cloudflare",
      packageManager: "bun",
    });
    expectSuccess(result);

    const scripts = await readServerScripts(result.projectDir);
    expect(scripts.compile).toBeUndefined();
  });
});
