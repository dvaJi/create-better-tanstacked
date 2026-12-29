import type { ProjectConfig } from "@better-t-stack/types";

import type { VirtualFileSystem } from "../core/virtual-fs";
import { getAllowedDependencyScripts } from "../utils/dependency-scripts";
import { isYamlMapping, parseYaml, stringifyYaml, type YamlMapping } from "../utils/yaml";

import { type TemplateData, processSingleTemplate } from "./utils";

export async function processExtrasTemplates(
  vfs: VirtualFileSystem,
  templates: TemplateData,
  config: ProjectConfig,
): Promise<void> {
  processPnpmWorkspaceConfig(vfs, config);

  if (
    config.serverDeploy === "cloudflare" ||
    (config.backend === "self" && config.webDeploy === "cloudflare")
  ) {
    processSingleTemplate(
      vfs,
      templates,
      "extras/env.d.ts",
      config.backend === "self"
        ? "apps/web/cloudflare-env.d.ts"
        : "apps/server/cloudflare-env.d.ts",
      config,
    );
  }
}

export function processPnpmWorkspaceConfig(vfs: VirtualFileSystem, config: ProjectConfig): void {
  if (config.packageManager !== "pnpm") return;
  const parsed = parseYaml(vfs.readFile("pnpm-workspace.yaml") ?? "");
  const workspace: YamlMapping = isYamlMapping(parsed) ? parsed : {};
  workspace.packages ??= ["apps/*", "packages/*"];
  const allowBuilds = getAllowedDependencyScripts(config);
  if (Object.keys(allowBuilds).length) {
    const existingAllowBuilds = isYamlMapping(workspace.allowBuilds) ? workspace.allowBuilds : {};
    workspace.allowBuilds = { ...allowBuilds, ...existingAllowBuilds };
  }
  vfs.writeFile("pnpm-workspace.yaml", stringifyYaml(workspace));
}
