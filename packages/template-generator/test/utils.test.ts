import { describe, expect, test } from "bun:test";
import path from "node:path";
import { pathToFileURL } from "node:url";

import isBinaryPath from "../src/utils/is-binary-path";
import { dirname, extname, join, normalize, relative } from "../src/utils/path";
import { parseYaml, stringifyYaml } from "../src/utils/yaml";

const nodeExecutable = Bun.which("node") ?? "node";
const yamlModuleUrl = pathToFileURL(path.resolve(import.meta.dir, "../src/utils/yaml.ts")).href;

const sampleYaml = [
  "packages:",
  "  - apps/*",
  '  - "packages/*"',
  "allowBuilds:",
  "  esbuild: true",
  "  '@biomejs/biome': false",
  "catalog:",
  "  zod: ^4.6.7",
  '  "@types/node": ^26.6.12',
].join("\n");

const expectedYamlValue = {
  packages: ["apps/*", "packages/*"],
  allowBuilds: { esbuild: true, "@biomejs/biome": false },
  catalog: { zod: "^4.6.7", "@types/node": "^26.6.12" },
};

describe("template-generator utility helpers", () => {
  test("path helpers normalize and resolve posix paths", () => {
    expect(normalize("a\\b\\..\\c")).toBe("a/c");
    expect(join("apps", "server", "src", "index.ts")).toBe("apps/server/src/index.ts");
    expect(dirname("apps/server/src/index.ts")).toBe("apps/server/src");
    expect(dirname("index.ts")).toBe(".");
    expect(extname("apps/web/public/logo.png")).toBe(".png");
    expect(relative("apps/server/src", "packages/db/src/index.ts")).toBe(
      "../../../packages/db/src/index.ts",
    );
  });

  test("binary path helper detects common binary extensions", () => {
    expect(isBinaryPath("logo.png")).toBe(true);
    expect(isBinaryPath("archive.tar.gz")).toBe(true);
    expect(isBinaryPath("src/index.ts")).toBe(false);
    expect(isBinaryPath(".env")).toBe(false);
  });

  test("yaml helper parses quoted keys and nested mappings", () => {
    expect(parseYaml(sampleYaml)).toEqual(expectedYamlValue);
  });

  test("yaml helper round-trips pnpm workspace data", () => {
    const yaml = stringifyYaml(expectedYamlValue);
    expect(parseYaml(yaml)).toEqual(expectedYamlValue);
  });

  test("Node runtime uses the dependency-free YAML fallback", async () => {
    const script = `
      import { parseYaml, stringifyYaml } from ${JSON.stringify(yamlModuleUrl)};
      const value = parseYaml(${JSON.stringify(sampleYaml)});
      const output = stringifyYaml(value);
      console.log(JSON.stringify({ value, output, reparsed: parseYaml(output) }));
    `;
    const proc = Bun.spawnSync([nodeExecutable, "--input-type=module", "-e", script]);
    expect(proc.exitCode).toBe(0);
    const parsed = JSON.parse(proc.stdout.toString()) as {
      value: typeof expectedYamlValue;
      output: string;
      reparsed: typeof expectedYamlValue;
    };
    expect(parsed.value).toEqual(expectedYamlValue);
    expect(parsed.reparsed).toEqual(expectedYamlValue);
    expect(parsed.output).toContain('"@types/node"');
  });
});
