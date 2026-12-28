import { describe, expect, test } from "bun:test";

import type { ProjectConfig } from "@better-t-stack/types";

import { VirtualFileSystem } from "../src/core/virtual-fs";
import { createAlchemyWriter, writeObject } from "../src/generators/alchemy/writer";
import { processAuthPlugins } from "../src/processors/auth-plugins";
import { processPwaPlugins } from "../src/processors/pwa-plugins";
import {
  appendArrayElement,
  ensureNamedImport,
  findMatchingDelimiter,
  findObjectProperty,
  hasModuleImport,
} from "../src/utils/source-edit";

function makeConfig(overrides: Partial<ProjectConfig>): ProjectConfig {
  return {
    projectName: "demo",
    projectDir: "/tmp/demo",
    relativePath: "demo",
    database: "sqlite",
    orm: "drizzle",
    backend: "hono",
    runtime: "bun",
    frontend: ["tanstack-router"],
    addons: [],
    examples: [],
    auth: "none",
    payments: "none",
    git: false,
    packageManager: "bun",
    install: false,
    dbSetup: "none",
    api: "orpc",
    webDeploy: "none",
    serverDeploy: "none",
    ...overrides,
  };
}

describe("source editing helpers", () => {
  test("finds matching delimiters across strings, comments, and template expressions", () => {
    const source = 'const value = ({ a: "]", b: `x${obj["}"]}`, c: [1, 2] /* } */ });';
    const open = source.indexOf("(");
    const close = findMatchingDelimiter(source, open);
    expect(close).toBe(source.length - 2);
    expect(source.slice(open + 1, close).trim()).toContain("c: [1, 2]");
  });

  test("finds top-level object properties and shorthand entries", () => {
    const source = `{
  // comment
  server: { port: 3001 },
  "plugins": [react()],
  shorthand,
}`;
    const plugins = findObjectProperty(source, 0, "plugins");
    expect(plugins).toMatchObject({ kind: "property" });
    if (plugins?.kind !== "property") throw new Error("expected plugins property");
    expect(source.slice(plugins.valueStart, plugins.valueEnd)).toBe("[react()]");

    expect(findObjectProperty(source, 0, "shorthand")).toMatchObject({
      kind: "shorthand",
      keyName: "shorthand",
    });
  });

  test("appends array elements with correct commas and idempotent imports", () => {
    const arraySource = "export default { plugins: [\n    react(),\n  ] };";
    const arrayOpen = arraySource.indexOf("[");
    const appended = appendArrayElement(arraySource, arrayOpen, "VitePWA({})");
    expect(appended).toContain("    react(),\n    VitePWA({}),\n");
    expect(appendArrayElement(appended, arrayOpen, "next()")).toContain(
      "    VitePWA({}),\n    next(),\n",
    );

    const withImport = ensureNamedImport(
      'import { defineConfig } from "vite";\n',
      "vite-plugin-pwa",
      "VitePWA",
    );
    expect(hasModuleImport(withImport, "vite-plugin-pwa")).toBe(true);
    expect(ensureNamedImport(withImport, "vite-plugin-pwa", "VitePWA")).toBe(withImport);

    const existingImport = ensureNamedImport(
      'import { other } from "vite-plugin-pwa";\n',
      "vite-plugin-pwa",
      "VitePWA",
    );
    expect(existingImport).toContain("import { VitePWA, other } from");
  });
});

describe("PWA plugin processor", () => {
  test("adds VitePWA to a config object and is idempotent", () => {
    const vfs = new VirtualFileSystem();
    vfs.writeFile(
      "apps/web/vite.config.ts",
      `import { defineConfig } from "vite";

export default defineConfig({
  server: { port: 3001 },
  plugins: [
    react(),
  ],
});
`,
    );

    const config = makeConfig({ addons: ["pwa"], projectName: "my-pwa" });
    processPwaPlugins(vfs, config);
    const result = vfs.readFile("apps/web/vite.config.ts") ?? "";

    expect(result).toContain('import { VitePWA } from "vite-plugin-pwa";');
    expect(result).toContain("VitePWA({");
    expect(result).toContain('name: "my-pwa"');
    expect(result.match(/VitePWA\(/g)).toHaveLength(1);

    processPwaPlugins(vfs, config);
    expect(vfs.readFile("apps/web/vite.config.ts")).toBe(result);
  });

  test("handles callback configs, shorthand plugins, and non-array plugins", () => {
    const callbackVfs = new VirtualFileSystem();
    callbackVfs.writeFile(
      "apps/web/vite.config.ts",
      `import { defineConfig } from "vite";
export default defineConfig(() => ({
  plugins: [react()],
}));
`,
    );
    processPwaPlugins(callbackVfs, makeConfig({ addons: ["pwa"] }));
    expect(callbackVfs.readFile("apps/web/vite.config.ts")).toContain("VitePWA({");

    const blockCallbackVfs = new VirtualFileSystem();
    blockCallbackVfs.writeFile(
      "apps/web/vite.config.ts",
      `import { defineConfig } from "vite";
export default defineConfig(() => {
  return { plugins: existingPlugins };
});
`,
    );
    processPwaPlugins(blockCallbackVfs, makeConfig({ addons: ["pwa"] }));
    const blockResult = blockCallbackVfs.readFile("apps/web/vite.config.ts") ?? "";
    expect(blockResult).toContain("plugins: [existingPlugins, VitePWA({");

    const shorthandVfs = new VirtualFileSystem();
    shorthandVfs.writeFile(
      "apps/web/vite.config.ts",
      `import { defineConfig } from "vite";
const plugins = [react()];
export default defineConfig({ plugins });
`,
    );
    processPwaPlugins(shorthandVfs, makeConfig({ addons: ["pwa"] }));
    expect(shorthandVfs.readFile("apps/web/vite.config.ts")).toContain(
      "plugins: [plugins, VitePWA({",
    );

    const emptyVfs = new VirtualFileSystem();
    emptyVfs.writeFile(
      "apps/web/vite.config.ts",
      `import { defineConfig } from "vite";
export default defineConfig({});
`,
    );
    processPwaPlugins(emptyVfs, makeConfig({ addons: ["pwa"] }));
    expect(emptyVfs.readFile("apps/web/vite.config.ts")).toContain("plugins: [VitePWA({");
  });
});

describe("auth plugin processor", () => {
  test("appends tanstackStartCookies to the betterAuth plugins array once", () => {
    const vfs = new VirtualFileSystem();
    vfs.writeFile(
      "packages/auth/src/index.ts",
      `import { betterAuth } from "better-auth/minimal";

export function createAuth() {
  return betterAuth({
    database: {},
    plugins: [
      polar({}),
    ],
  });
}
`,
    );

    const config = makeConfig({
      backend: "self",
      runtime: "none",
      frontend: ["tanstack-start"],
      auth: "better-auth",
      payments: "polar",
    });
    processAuthPlugins(vfs, config);
    const result = vfs.readFile("packages/auth/src/index.ts") ?? "";

    expect(result).toContain('import { tanstackStartCookies } from "better-auth/tanstack-start";');
    expect(result).toContain("tanstackStartCookies(),");
    expect(result.match(/plugins:/g)).toHaveLength(1);

    processAuthPlugins(vfs, config);
    expect(vfs.readFile("packages/auth/src/index.ts")).toBe(result);
  });

  test("creates a plugins array when the config has none", () => {
    const vfs = new VirtualFileSystem();
    vfs.writeFile(
      "packages/auth/src/index.ts",
      `import { betterAuth } from "better-auth/minimal";
export const auth = betterAuth({
  database: {},
});
`,
    );

    processAuthPlugins(
      vfs,
      makeConfig({
        backend: "self",
        runtime: "none",
        frontend: ["tanstack-start"],
        auth: "better-auth",
      }),
    );
    const result = vfs.readFile("packages/auth/src/index.ts") ?? "";
    expect(result).toContain("plugins: [tanstackStartCookies()]");
    expect(result.match(/plugins:/g)).toHaveLength(1);
  });
});

describe("Alchemy writer", () => {
  test("writes indented object blocks and blank lines", () => {
    const writer = createAlchemyWriter();
    writeObject(
      writer,
      "export default {",
      () => {
        writer.writeLine("first: 1,");
        writer.blankLine();
        writer.writeLine("second: 2,");
      },
      "};",
    );
    expect(writer.toString()).toBe("export default {\n  first: 1,\n\n  second: 2,\n};\n");
  });
});
