import type { ProjectConfig } from "@better-t-stack/types";

import type { VirtualFileSystem } from "../core/virtual-fs";
import {
  appendArrayElement,
  ensureNamedImport,
  findMatchingDelimiter,
  findObjectProperty,
  insertObjectProperty,
  skipWhitespaceAndComments,
} from "../utils/source-edit";

export function processAuthPlugins(vfs: VirtualFileSystem, config: ProjectConfig): void {
  const authIndexPath = "packages/auth/src/index.ts";
  if (!vfs.exists(authIndexPath)) return;

  const originalSource = vfs.readFile(authIndexPath);
  if (!originalSource) return;

  const pluginsToAdd: string[] = [];
  const importsToAdd: { named: string; module: string }[] = [];

  // TanStack Start Cookies
  if (config.backend === "self" && config.frontend.includes("tanstack-start")) {
    pluginsToAdd.push("tanstackStartCookies()");
    importsToAdd.push({
      named: "tanstackStartCookies",
      module: "better-auth/tanstack-start",
    });
  }

  if (pluginsToAdd.length === 0) return;

  let source = originalSource;

  // Add imports
  for (const { named, module } of importsToAdd) {
    source = ensureNamedImport(source, module, named);
  }

  // Add plugins to the generated betterAuth config, regardless of whether the
  // file exports a singleton `auth` or wraps the config in `createAuth()`.
  const betterAuthMatch = /\bbetterAuth\s*\(/.exec(source);
  if (!betterAuthMatch) {
    vfs.writeFile(authIndexPath, source);
    return;
  }

  const callOpen = betterAuthMatch.index + betterAuthMatch[0].lastIndexOf("(");
  const callClose = findMatchingDelimiter(source, callOpen);
  if (callClose === -1) {
    vfs.writeFile(authIndexPath, source);
    return;
  }

  const configOpen = skipWhitespaceAndComments(source, callOpen + 1, callClose);
  if (source[configOpen] !== "{") {
    vfs.writeFile(authIndexPath, source);
    return;
  }

  const pluginsProp = findObjectProperty(source, configOpen, "plugins");

  if (pluginsProp?.kind === "property" && source[pluginsProp.valueStart] === "[") {
    const arrayOpen = pluginsProp.valueStart;
    for (const plugin of pluginsToAdd) {
      const arrayClose = findMatchingDelimiter(source, arrayOpen);
      if (arrayClose === -1) break;
      const normalizedArray = source.slice(arrayOpen + 1, arrayClose).replace(/\s+/g, "");
      if (!normalizedArray.includes(plugin.replace(/\s/g, ""))) {
        source = appendArrayElement(source, arrayOpen, plugin);
      }
    }
  } else if (pluginsProp?.kind === "shorthand") {
    const replacement = `plugins: [${pluginsProp.keyName}, ${pluginsToAdd.join(", ")}]`;
    source = source.slice(0, pluginsProp.keyStart) + replacement + source.slice(pluginsProp.keyEnd);
  } else if (!pluginsProp) {
    source = insertObjectProperty(source, configOpen, `plugins: [${pluginsToAdd.join(", ")}]`);
  }

  vfs.writeFile(authIndexPath, source);
}
