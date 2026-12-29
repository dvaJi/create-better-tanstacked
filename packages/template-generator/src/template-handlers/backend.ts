import type { ProjectConfig } from "@better-t-stack/types";

import type { VirtualFileSystem } from "../core/virtual-fs";
import { usesBunServerBundler } from "../utils/bun-server-build";

import { type TemplateData, processTemplatesFromPrefix } from "./utils";

export async function processBackendTemplates(
  vfs: VirtualFileSystem,
  templates: TemplateData,
  config: ProjectConfig,
): Promise<void> {
  if (config.backend === "none" || config.backend === "self") return;

  processTemplatesFromPrefix(vfs, templates, "backend/server/base", "apps/server", config);
  processTemplatesFromPrefix(
    vfs,
    templates,
    `backend/server/${config.backend}`,
    "apps/server",
    config,
  );

  if (usesBunServerBundler(config)) {
    vfs.deleteFile("apps/server/tsdown.config.ts");
  } else {
    vfs.deleteFile("apps/server/build.mjs");
  }
}
