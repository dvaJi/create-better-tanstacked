/**
 * Add dependencies to a package.json in the virtual filesystem
 */

import type { JsonValue } from "../core/json-types";
import type { VirtualFileSystem } from "../core/virtual-fs";

type PackageJson = {
  name?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  [key: string]: JsonValue | undefined;
};

export const dependencyVersionMap = {
  typescript: "^7.1.2",

  "better-auth": "1.7.32",
  "@better-auth/drizzle-adapter": "1.7.32",

  "@clerk/backend": "^3.41.0",
  "@clerk/react": "^6.22.4",
  "@clerk/tanstack-react-start": "^1.8.1",

  "drizzle-orm": "1.0.0-rc.6",
  "drizzle-kit": "1.0.0-rc.6",
  "@libsql/client": "0.18.0",
  libsql: "0.5.29",

  "@neondatabase/serverless": "^1.2.2",
  pg: "^8.23.1",
  postgres: "^4.4.0",
  "@types/pg": "^8.23.1",
  "@types/ws": "^8.18.2",
  ws: "^8.23.4",

  "vite-plugin-pwa": "^2.0.0",
  "@vite-pwa/assets-generator": "^2.0.0",

  "@tauri-apps/cli": "^2.13.1",

  oxlint: "^1.100.0",
  oxfmt: "^0.85.0",

  lefthook: "^2.3.3",

  tsx: "^4.23.16",
  "@types/node": "^26.6.12",

  "@types/bun": "^1.5.0",

  "@elysiajs/node": "^1.4.5",

  "@elysiajs/cors": "^1.4.3",
  "@elysiajs/trpc": "^1.1.0",
  elysia: "^1.4.30",
  // Peer dep of elysia; Bun isolated linker won't install peers, so Node/tsx fails without it.
  "@sinclair/typebox": "^0.34.52",

  "@hono/node-server": "^2.2.0",
  "@hono/trpc-server": "^0.4.4",
  hono: "^5.0.6",

  turbo: "^2.11.17",
  "vite-plus": "1.12.0",
  rolldown: "1.6.0",

  ai: "^7.1.21",
  "@ai-sdk/google": "^4.0.149",
  "@ai-sdk/react": "^4.0.217",
  "@ai-sdk/devtools": "^1.0.115",
  streamdown: "^2.8.4",
  shiki: "^4.8.2",

  "@orpc/server": "^1.17.4",
  "@orpc/client": "^1.17.4",
  "@orpc/openapi": "^1.17.4",
  "@orpc/zod": "^1.17.4",
  "@orpc/tanstack-query": "^1.17.4",

  "@trpc/tanstack-react-query": "^11.37.2",
  "@trpc/server": "^11.37.2",
  "@trpc/client": "^11.37.2",

  nitro: "3.0.26122300",
  "@tanstack/react-query-devtools": "^5.109.0",
  "@tanstack/react-query": "^5.109.0",
  "@tanstack/react-form": "^1.33.6",
  "@tanstack/react-router-ssr-query": "^1.167.4",
  "@tanstack/router-cli": "^1.168.4",
  "@tanstack/react-table": "^9.3.8",
  "@tanstack/react-virtual": "^3.15.5",
  "@tanstack/charts": "^1.6.1",
  "@tanstack/react-db": "^1.0.0-rc.1.10",
  "@tanstack/query-db-collection": "^1.5.5",
  "@tanstack/ai": "^1.16.0",
  "@tanstack/ai-react": "^1.5.0",
  "@tanstack/ai-openai": "^1.5.0",
  "@sentry/browser": "^11.29.0",
  "@mcp-b/webmcp-polyfill": "^7.1.2",
  "@mcp-b/react-webmcp": "^7.1.2",
  "@cloudflare/workers-types": "^5.20261223.1",
  "@alchemy.run/frontend-frameworks": "2.0.0-beta.88",

  // exact pins: caret ranges on prereleases can resolve to stray npm test tags
  "@vercel/nft": "^1.11.23",
  alchemy: "2.0.0-beta.88",
  effect: "4.2.2",
  "@effect/platform-node": "4.2.2",
  "@effect/platform-bun": "4.2.2",

  varlock: "1.26.0",
  "@varlock/vite-integration": "1.5.7",
  tsdown: "^0.23.13",
  zod: "^4.6.7",

  "@polar-sh/better-auth": "^3.0.3",
  // Peer range required by @polar-sh/better-auth; update together.
  "@polar-sh/sdk": "^1.9.0",
  "@stripe/react-stripe-js": "^8.0.1",
  "@stripe/stripe-js": "^10.5.1",

  evlog: "^2.41.0",
} as const;

export type AvailableDependencies = keyof typeof dependencyVersionMap;

export type AddDepsOptions = {
  vfs: VirtualFileSystem;
  packagePath: string;
  dependencies?: AvailableDependencies[];
  devDependencies?: AvailableDependencies[];
  customDependencies?: Record<string, string>;
  customDevDependencies?: Record<string, string>;
};

/**
 * Add dependencies to a package.json file in the VFS
 */
export function addPackageDependency(options: AddDepsOptions): void {
  const {
    vfs,
    packagePath,
    dependencies = [],
    devDependencies = [],
    customDependencies = {},
    customDevDependencies = {},
  } = options;

  const pkgJson = vfs.readJson<PackageJson>(packagePath);
  if (!pkgJson) return;

  // Initialize if not present
  pkgJson.dependencies = pkgJson.dependencies || {};
  pkgJson.devDependencies = pkgJson.devDependencies || {};

  // Add regular dependencies
  for (const dep of dependencies) {
    if (!pkgJson.dependencies[dep]) {
      const version = dependencyVersionMap[dep as AvailableDependencies];
      if (!version) {
        throw new Error(
          `Missing version for dependency: ${dep}. Add it to dependencyVersionMap in add-deps.ts`,
        );
      }
      pkgJson.dependencies[dep] = version;
      // A package must not appear in both sections; runtime wins
      delete pkgJson.devDependencies[dep];
    }
  }

  // Add dev dependencies
  for (const dep of devDependencies) {
    if (!pkgJson.devDependencies[dep] && !pkgJson.dependencies[dep]) {
      const version = dependencyVersionMap[dep as AvailableDependencies];
      if (!version) {
        throw new Error(
          `Missing version for devDependency: ${dep}. Add it to dependencyVersionMap in add-deps.ts`,
        );
      }
      pkgJson.devDependencies[dep] = version;
    }
  }

  // Add custom dependencies (with specific versions)
  for (const [dep, version] of Object.entries(customDependencies)) {
    pkgJson.dependencies[dep] = version;
  }

  // Add custom dev dependencies (with specific versions)
  for (const [dep, version] of Object.entries(customDevDependencies)) {
    pkgJson.devDependencies[dep] = version;
  }

  vfs.writeJson(packagePath, pkgJson);
}
