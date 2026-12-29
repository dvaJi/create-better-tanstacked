import type { ProjectConfig } from "@better-t-stack/types";

import type { VirtualFileSystem } from "../core/virtual-fs";
import {
  appendArrayElement,
  collectConfigObjectSpans,
  ensureNamedImport,
  findMatchingDelimiter,
  findObjectProperty,
  hasModuleImport,
  insertObjectProperty,
  skipWhitespaceAndComments,
} from "../utils/source-edit";

function injectPwaPlugin(source: string, objectOpen: number, pwaConfig: string): string {
  const pluginsProperty = findObjectProperty(source, objectOpen, "plugins");

  if (pluginsProperty === null) {
    return insertObjectProperty(source, objectOpen, `plugins: [${pwaConfig}]`);
  }

  if (pluginsProperty.kind === "shorthand") {
    const replacement = `plugins: [${pluginsProperty.keyName}, ${pwaConfig}]`;
    return (
      source.slice(0, pluginsProperty.keyStart) + replacement + source.slice(pluginsProperty.keyEnd)
    );
  }

  const pluginExpression = source.slice(pluginsProperty.valueStart, pluginsProperty.valueEnd);
  if (source[pluginsProperty.valueStart] !== "[") {
    // Vite accepts nested plugin arrays, promises and falsy plugin options.
    // Keep the existing expression intact without assuming it is iterable.
    return (
      source.slice(0, pluginsProperty.valueStart) +
      `[${pluginExpression}, ${pwaConfig}]` +
      source.slice(pluginsProperty.valueEnd)
    );
  }

  const arrayOpen = pluginsProperty.valueStart;
  const arrayClose = findMatchingDelimiter(source, arrayOpen);
  if (arrayClose === -1) return source;

  const arrayContent = source.slice(arrayOpen + 1, arrayClose);
  if (/\bVitePWA\s*\(/.test(arrayContent)) return source;
  return appendArrayElement(source, arrayOpen, pwaConfig);
}

export function processPwaPlugins(vfs: VirtualFileSystem, config: ProjectConfig): void {
  const { addons, projectName } = config;

  if (!addons.includes("pwa")) return;

  const viteConfigPath = "apps/web/vite.config.ts";
  if (!vfs.exists(viteConfigPath)) return;

  const originalSource = vfs.readFile(viteConfigPath);
  if (!originalSource) return;

  let source = originalSource;

  if (!hasModuleImport(source, "vite-plugin-pwa")) {
    source = ensureNamedImport(source, "vite-plugin-pwa", "VitePWA");
  }

  const defineConfigMatch = /export\s+default\s+defineConfig\s*\(/.exec(source);
  if (!defineConfigMatch) return;

  const callOpen = defineConfigMatch.index + defineConfigMatch[0].lastIndexOf("(");
  const callClose = findMatchingDelimiter(source, callOpen);
  if (callClose === -1) return;

  const pwaConfig = `VitePWA({
  registerType: "autoUpdate",
  workbox: { globPatterns: ["**/*.{js,css,html,png,svg,ico}"] },
  manifest: {
    name: ${JSON.stringify(projectName)},
    short_name: ${JSON.stringify(projectName)},
    description: ${JSON.stringify(`${projectName} - PWA Application`)},
    theme_color: "#0c0c0c",
  },
  pwaAssets: { disabled: false, config: true },
  devOptions: { enabled: true },
})`;

  const argumentStart = skipWhitespaceAndComments(source, callOpen + 1, callClose);
  if (argumentStart >= callClose) {
    source =
      source.slice(0, callOpen + 1) + `{ plugins: [${pwaConfig}] }` + source.slice(callClose);
  } else {
    const configObjects = collectConfigObjectSpans(source, argumentStart, callClose);
    for (const configObject of [...configObjects].sort((a, b) => b.open - a.open)) {
      source = injectPwaPlugin(source, configObject.open, pwaConfig);
    }
  }

  vfs.writeFile(viteConfigPath, source);
}
