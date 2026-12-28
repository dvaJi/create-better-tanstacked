import type { ProjectConfig } from "../types";

import pc from "./colors";

export type ConfigDisplayRow = {
  label: string;
  value: string;
};

export type ConfigDisplaySection = {
  title: string;
  rows: ConfigDisplayRow[];
};

type ConfigDisplayValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | readonly ConfigDisplayValue[];

const VALUE_LABELS = {
  none: "None",
  "tanstack-router": "TanStack Router",
  "tanstack-start": "TanStack Start",
  hono: "Hono",
  elysia: "Elysia",
  self: "Fullstack framework",
  bun: "Bun",
  node: "Node.js",
  workers: "Cloudflare Workers",
  trpc: "tRPC",
  orpc: "oRPC",
  sqlite: "SQLite",
  postgres: "PostgreSQL",
  drizzle: "Drizzle",
  "better-auth": "Better Auth",
  clerk: "Clerk",
  polar: "Polar",
  pwa: "PWA",
  tauri: "Tauri",
  electrobun: "Electrobun",
  oxlint: "Oxlint + Oxfmt",
  "bun-tools": "Bun check, lint & fmt",
  lefthook: "Lefthook",
  turborepo: "Turborepo",
  "vite-plus": "Vite+",
  fumadocs: "Fumadocs",
  opentui: "OpenTUI",
  skills: "Agent skills",
  mcp: "MCP servers",
  evlog: "evlog",
  axiom: "Axiom",
  "tanstack-table": "TanStack Table",
  "tanstack-charts": "TanStack Charts",
  "tanstack-db": "TanStack DB",
  "tanstack-ai": "TanStack AI",
  errordx: "ErrorDX",
  shipboard: "Shipboard",
  webmcp: "WebMCP",
  todo: "Todo app",
  ai: "AI chat",
  turso: "Turso",
  neon: "Neon",
  planetscale: "PlanetScale",
  supabase: "Supabase",
  "prisma-postgres": "Prisma Postgres",
  d1: "Cloudflare D1",
  docker: "Docker",
  cloudflare: "Cloudflare",
  vercel: "Vercel",
  alchemy: "Alchemy",
  auto: "Automatic",
  manual: "Manual",
  npm: "npm",
  pnpm: "pnpm",
} satisfies Record<string, string>;

function isKnownValueLabel(value: string): value is keyof typeof VALUE_LABELS {
  return Object.hasOwn(VALUE_LABELS, value);
}

export function formatConfigValue(value: ConfigDisplayValue): string {
  if (value === true) return "Yes";
  if (value === false) return "No";
  if (Array.isArray(value)) {
    return value.length > 0 ? value.map(formatConfigValue).join(", ") : "None";
  }

  const text = String(value);
  if (isKnownValueLabel(text)) return VALUE_LABELS[text];
  return text
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function section(
  title: string,
  entries: Array<[label: string, value: ConfigDisplayValue, format?: "raw"]>,
): ConfigDisplaySection | undefined {
  const rows = entries
    .filter(([, value]) => value !== undefined)
    .map(([label, value, format]) => ({
      label,
      value: format === "raw" ? String(value) : formatConfigValue(value),
    }));

  return rows.length > 0 ? { title, rows } : undefined;
}

export function getConfigSections(config: Partial<ProjectConfig>): ConfigDisplaySection[] {
  return [
    section("Project", [
      ["Name", config.projectName, "raw"],
      ["Directory", config.relativePath, "raw"],
    ]),
    section("Application", [
      ["Frontend", config.frontend],
      ["Backend", config.backend],
      ["Runtime", config.runtime],
      ["API", config.api],
    ]),
    section("Data", [
      ["Database", config.database],
      ["ORM", config.orm],
      ["Setup", config.dbSetup],
      ["Provisioning", config.dbSetupOptions?.mode],
    ]),
    section("Product", [
      ["Auth", config.auth],
      ["Payments", config.payments],
      ["Addons", config.addons],
      ["Examples", config.examples],
    ]),
    section("Delivery", [
      ["Web deploy", config.webDeploy],
      ["Server deploy", config.serverDeploy],
      ["Package manager", config.packageManager],
      ["Git", config.git],
      ["Install deps", config.install],
    ]),
  ].filter((value): value is ConfigDisplaySection => value !== undefined);
}

export function displayConfig(config: Partial<ProjectConfig>): string {
  const sections = getConfigSections(config);
  if (sections.length === 0) {
    return pc.yellow("No configuration selected.");
  }

  return sections
    .map(({ title, rows }) => {
      const labelWidth = Math.max(...rows.map(({ label }) => label.length));
      const renderedRows = rows
        .map(({ label, value }) => `  ${pc.dim(label.padEnd(labelWidth))}  ${value}`)
        .join("\n");
      return `${pc.magenta(pc.bold(title))}\n${renderedRows}`;
    })
    .join("\n\n");
}
