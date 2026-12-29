import { beforeEach, describe, expect, it } from "bun:test";
import path from "node:path";

import { add, create } from "../src/index";
import type { AddonOptions } from "../src/types";
import { readBtsConfig } from "../src/utils/bts-config";
import fs from "../src/utils/fs";

import { SMOKE_DIR } from "./setup";

describe("Addon options", () => {
  beforeEach(() => {
    process.env.BTS_SKIP_EXTERNAL_COMMANDS = "1";
    process.env.BTS_TEST_MODE = "1";
  });

  it("persists addonOptions during create and keeps reproducible command on normal flags", async () => {
    const projectPath = path.join(SMOKE_DIR, "addon-options-create");
    await fs.remove(projectPath);

    const addonOptions: AddonOptions = {
      opentui: { template: "react" },
      fumadocs: { template: "tanstack-start", devPort: 4000, aiChat: "llmgateway" },
      mcp: {
        scope: "project",
        servers: ["context7"],
        agents: ["grok-build", "windsurf"],
      },
      skills: {
        scope: "project",
        agents: ["universal", "zenflow"],
        selections: [
          {
            source: "vercel-labs/agent-skills",
            skills: ["web-design-guidelines"],
          },
        ],
      },
    };

    const result = await create(projectPath, {
      frontend: ["tanstack-router"],
      backend: "hono",
      runtime: "bun",
      database: "sqlite",
      orm: "drizzle",
      auth: "none",
      payments: "none",
      api: "trpc",
      addons: ["opentui", "fumadocs", "mcp", "skills"],
      examples: ["none"],
      dbSetup: "none",
      webDeploy: "none",
      serverDeploy: "none",
      install: false,
      addonOptions,
    });

    expect(result.isOk()).toBe(true);
    if (result.isErr()) return;

    expect(result.value.projectConfig.addonOptions).toEqual(addonOptions);
    expect(result.value.reproducibleCommand).toContain("--frontend tanstack-router");
    expect(result.value.reproducibleCommand).toContain("--addons opentui fumadocs mcp skills");
    expect(result.value.reproducibleCommand).not.toContain("create-json --input");

    const btsConfig = await readBtsConfig(projectPath);
    expect(btsConfig?.addonOptions).toEqual(addonOptions);
  });

  it("persists addonOptions during add", async () => {
    const projectPath = path.join(SMOKE_DIR, "addon-options-add");
    await fs.remove(projectPath);

    const createResult = await create(projectPath, {
      frontend: ["tanstack-router"],
      backend: "hono",
      runtime: "bun",
      database: "sqlite",
      orm: "drizzle",
      auth: "none",
      payments: "none",
      api: "trpc",
      addons: ["turborepo"],
      examples: ["none"],
      dbSetup: "none",
      webDeploy: "none",
      serverDeploy: "none",
      install: false,
      git: false,
      packageManager: "bun",
      disableAnalytics: true,
    });

    expect(createResult.isOk()).toBe(true);
    if (createResult.isErr()) return;

    const addonOptions: AddonOptions = {
      mcp: {
        scope: "project",
        servers: ["context7"],
        agents: ["cursor"],
      },
    };

    const addResult = await add({
      projectDir: projectPath,
      addons: ["mcp"],
      addonOptions,
      install: false,
      packageManager: "bun",
    });

    expect(addResult?.success).toBe(true);

    const btsConfig = await readBtsConfig(projectPath);
    expect(btsConfig?.addonOptions).toEqual(addonOptions);
    expect(btsConfig?.addons).toEqual(expect.arrayContaining(["turborepo", "mcp"]));
  });

  it("deep merges nested addonOptions during add", async () => {
    const projectPath = path.join(SMOKE_DIR, "addon-options-deep-merge");
    await fs.remove(projectPath);

    const createResult = await create(projectPath, {
      frontend: ["tanstack-router"],
      backend: "hono",
      runtime: "bun",
      database: "sqlite",
      orm: "drizzle",
      auth: "none",
      payments: "none",
      api: "trpc",
      addons: ["turborepo"],
      examples: ["none"],
      dbSetup: "none",
      webDeploy: "none",
      serverDeploy: "none",
      install: false,
      git: false,
      packageManager: "bun",
      disableAnalytics: true,
    });

    expect(createResult.isOk()).toBe(true);
    if (createResult.isErr()) return;

    const firstAddResult = await add({
      projectDir: projectPath,
      addons: ["mcp"],
      addonOptions: {
        mcp: {
          scope: "project",
          servers: ["context7"],
        },
      },
      install: false,
      packageManager: "bun",
    });

    expect(firstAddResult?.success).toBe(true);

    const secondAddResult = await add({
      projectDir: projectPath,
      addons: ["skills"],
      addonOptions: {
        mcp: {
          agents: ["codex"],
        },
        skills: {
          agents: ["cursor"],
        },
      },
      install: false,
      packageManager: "bun",
    });

    expect(secondAddResult?.success).toBe(true);

    const btsConfig = await readBtsConfig(projectPath);
    expect(btsConfig?.addonOptions).toEqual({
      mcp: {
        scope: "project",
        servers: ["context7"],
        agents: ["codex"],
      },
      skills: {
        agents: ["cursor"],
      },
    });
  });
});
