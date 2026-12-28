import { describe, expect, test } from "bun:test";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { commandExists } from "../src/utils/command-exists";
import { parseJsonc, updateJsonc } from "../src/utils/jsonc";
import { $, runCommand } from "../src/utils/run-command";
import { normalizeVersion, satisfies } from "../src/utils/semver";

const nodeExecutable = Bun.which("node") ?? "node";
const runCommandModuleUrl = pathToFileURL(
  path.resolve(import.meta.dir, "../src/utils/run-command.ts"),
).href;

describe("semver helper", () => {
  test("normalizes versions and checks supported ranges", () => {
    expect(normalizeVersion("v22.12.0")).toBe("22.12.0");
    expect(normalizeVersion("bun 1.5.0")).toBe("1.5.0");
    expect(normalizeVersion("not-a-version")).toBeNull();

    expect(satisfies("22.12.0", "^20.19.0 || >=22.12.0")).toBe(true);
    expect(satisfies("22.11.0", "^20.19.0 || >=22.12.0")).toBe(false);
    expect(satisfies("24.11.0", "^22.18.0 || >=24.11.0")).toBe(true);
    expect(satisfies("23.0.0", "^22.18.0 || >=24.11.0")).toBe(false);
    expect(satisfies("1.3.3", ">=1.3.3")).toBe(true);
    expect(satisfies("1.3.2", ">=1.3.3")).toBe(false);
    expect(satisfies("1.4.0", ">=1.4.0")).toBe(true);
  });
});

describe("jsonc helper", () => {
  test("parses comments and trailing commas", () => {
    const parsed = parseJsonc(`// project settings
{
  "addons": ["oxlint",],
  "nested": { "value": 1, },
}`);
    expect(parsed).toEqual({ addons: ["oxlint"], nested: { value: 1 } });
  });

  test("updates existing and missing keys while preserving comments", () => {
    const input = `// keep this comment
{
  // user field comment
  "addons": ["biome"],
  "custom": true
}
`;
    const updated = updateJsonc(input, {
      addons: ["oxlint"],
      webDeploy: "none",
    });

    expect(updated).toContain("// keep this comment");
    expect(updated).toContain("// user field comment");
    expect(parseJsonc(updated)).toEqual({
      addons: ["oxlint"],
      custom: true,
      webDeploy: "none",
    });
  });

  test("inserts keys into a trailing-comma object", () => {
    const input = `{
  "extends": "@app/config/tsconfig.base.json",
}
`;
    const updated = updateJsonc(input, {
      files: [],
      references: [{ path: "./apps/web" }],
    });
    expect(parseJsonc(updated)).toEqual({
      extends: "@app/config/tsconfig.base.json",
      files: [],
      references: [{ path: "./apps/web" }],
    });
  });

  test("rejects malformed input", () => {
    expect(() => parseJsonc(`{"addons": ["biome"]`)).toThrow();
  });
});

describe("run-command helper", () => {
  test("captures output and handles non-zero exits", async () => {
    const ok = await runCommand(process.execPath, ["--version"]);
    expect(ok.exitCode).toBe(0);
    expect(ok.stdout).toMatch(/\d+\.\d+\.\d+/);

    const failed = await runCommand(process.execPath, ["-e", "process.exit(3)"], {
      reject: false,
    });
    expect(failed.exitCode).toBe(3);

    let errorMessage = "";
    try {
      await runCommand(process.execPath, ["-e", "process.exit(3)"]);
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : String(error);
    }
    expect(errorMessage).toContain("Command failed");
  });

  test("template shell tag expands arrays and preserves quoted values", async () => {
    const versionResult = await $`${[process.execPath, "--version"]}`;
    expect(versionResult.exitCode).toBe(0);
    expect(versionResult.stdout).toMatch(/\d+\.\d+\.\d+/);

    const quoted = await $`${process.execPath} -e ${"console.log('quoted ok')"}`;
    expect(quoted.exitCode).toBe(0);
    expect(quoted.stdout).toBe("quoted ok");
  });

  test("commandExists resolves available and missing commands", async () => {
    expect(await commandExists("node")).toBe(true);
    expect(await commandExists("bts-definitely-missing-command")).toBe(false);
  });

  test("Node runtime uses the child_process fallback", async () => {
    const script = `
      import { runCommand } from ${JSON.stringify(runCommandModuleUrl)};
      const ok = await runCommand(process.execPath, ["-e", "console.log('node-branch-ok')"]);
      const failed = await runCommand(process.execPath, ["-e", "process.exit(4)"], { reject: false });
      console.log(JSON.stringify({ ok, failed }));
    `;
    const result = await runCommand(nodeExecutable, ["--input-type=module", "-e", script]);
    expect(result.exitCode).toBe(0);
    const parsed = JSON.parse(result.stdout) as {
      ok: { exitCode: number; stdout: string; stderr: string };
      failed: { exitCode: number };
    };
    expect(parsed.ok.exitCode).toBe(0);
    expect(parsed.ok.stdout).toBe("node-branch-ok");
    expect(parsed.failed.exitCode).toBe(4);
  });
});
