import * as fs from "node:fs/promises";
import path from "node:path";

import { BetterTStackConfigSchema, type BetterTStackConfig } from "@better-t-stack/types";
import { Result } from "better-result";

import { CLIError } from "./errors";
import { parseJsonc, updateJsonc, type JsonValue } from "./jsonc";

const BTS_CONFIG_FILE = "bts.jsonc";

function parseBtsConfig(content: string): BetterTStackConfig {
  const value = parseJsonc(content) as {
    addonOptions?: { skills?: { selections?: Array<{ source?: string }> } };
  } | null;
  if (!value) throw new Error("Invalid JSONC in bts.jsonc");
  const selections = value.addonOptions?.skills?.selections;
  if (Array.isArray(selections)) {
    for (const selection of selections) {
      if (selection?.source === "yusukebe/hono-skill") {
        selection.source = "honojs/skills";
      }
    }
  }
  return BetterTStackConfigSchema.parse(value);
}

export async function readBtsConfig(projectDir: string): Promise<BetterTStackConfig | null> {
  const result = await Result.tryPromise({
    try: async () =>
      parseBtsConfig(await fs.readFile(path.join(projectDir, BTS_CONFIG_FILE), "utf8")),
    catch: () => null,
  });
  return result.isOk() ? result.value : null;
}

export async function updateBtsConfig(
  projectDir: string,
  updates: Partial<
    Pick<
      BetterTStackConfig,
      "addons" | "addonOptions" | "dbSetupOptions" | "webDeploy" | "serverDeploy"
    >
  >,
): Promise<Result<void, CLIError>> {
  return Result.tryPromise({
    try: async () => {
      const configPath = path.join(projectDir, BTS_CONFIG_FILE);
      let content = await fs.readFile(configPath, "utf8");
      BetterTStackConfigSchema.parse({ ...parseBtsConfig(content), ...updates });
      const patch: Record<string, JsonValue> = {};
      for (const [key, value] of Object.entries(updates)) {
        if (value !== undefined) patch[key] = value as JsonValue;
      }
      content = updateJsonc(content, patch);
      await fs.writeFile(configPath, content, "utf8");
    },
    catch: (cause) =>
      new CLIError({
        message: `Failed to update bts.jsonc: ${cause instanceof Error ? cause.message : String(cause)}`,
        cause,
      }),
  });
}
