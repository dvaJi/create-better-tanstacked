import { Result } from "better-result";

import { navigableMultiselect, navigableSelect } from "../../prompts/navigable";
import { navigableGroup } from "../../prompts/navigable-group";
import type { AddonOptions, ProjectConfig } from "../../types";
import pc from "../../utils/colors";
import { isNonInteractive } from "../../utils/context";
import { AddonSetupError, UserCancelledError } from "../../utils/errors";
import { shouldSkipExternalCommands } from "../../utils/external-commands";
import { getPackageRunnerPrefix } from "../../utils/package-runner";
import { $ } from "../../utils/run-command";
import { cliLog, createSpinner } from "../../utils/terminal-output";

type McpTransport = "http" | "sse";

type McpOptions = NonNullable<AddonOptions["mcp"]>;
type McpServerKey = NonNullable<McpOptions["servers"]>[number];
type McpAgent = NonNullable<McpOptions["agents"]>[number];
type InstallScope = NonNullable<McpOptions["scope"]>;

export type McpServerDef = {
  key: McpServerKey;
  label: string;
  name: string;
  target: string;
  hint?: string;
  transport?: McpTransport;
  headers?: string[];
};

type AgentScope = "project" | "global" | "both";

type AgentOption = {
  value: McpAgent;
  label: string;
  scope: AgentScope;
};

const MCP_AGENTS: AgentOption[] = [
  { value: "antigravity", label: "Antigravity", scope: "global" },
  { value: "cline", label: "Cline VSCode Extension", scope: "global" },
  { value: "cline-cli", label: "Cline CLI", scope: "global" },
  { value: "cursor", label: "Cursor", scope: "both" },
  { value: "claude-code", label: "Claude Code", scope: "both" },
  { value: "codex", label: "Codex", scope: "both" },
  { value: "opencode", label: "OpenCode", scope: "both" },
  { value: "gemini-cli", label: "Gemini CLI", scope: "both" },
  { value: "github-copilot-cli", label: "GitHub Copilot CLI", scope: "both" },
  { value: "grok-build", label: "Grok Build", scope: "both" },
  { value: "mcporter", label: "MCPorter", scope: "both" },
  { value: "vscode", label: "VS Code (GitHub Copilot)", scope: "both" },
  { value: "windsurf", label: "Windsurf", scope: "global" },
  { value: "zed", label: "Zed", scope: "both" },
  { value: "claude-desktop", label: "Claude Desktop", scope: "global" },
  { value: "goose", label: "Goose", scope: "global" },
  { value: "fx", label: "fx", scope: "global" },
  { value: "kilo-code", label: "Kilo Code", scope: "both" },
  { value: "kimi-code", label: "Kimi Code", scope: "both" },
  { value: "kiro-cli", label: "Kiro CLI", scope: "both" },
];

const DEFAULT_SCOPE: InstallScope = "project";
const DEFAULT_AGENTS: McpAgent[] = ["codex", "claude-code", "opencode"];

function uniqueValues<T>(values: T[]): T[] {
  return Array.from(new Set(values));
}

function hasReactBasedFrontend(frontend: ProjectConfig["frontend"]): boolean {
  return frontend.includes("tanstack-router") || frontend.includes("tanstack-start");
}

function getAllMcpServers(): McpServerDef[] {
  return [
    {
      key: "context7",
      label: "Context7",
      name: "context7",
      target: "@upstash/context7-mcp",
    },
    {
      key: "cloudflare-docs",
      label: "Cloudflare Docs",
      name: "cloudflare-docs",
      target: "https://docs.mcp.cloudflare.com/mcp",
    },
    {
      key: "cloudflare-api",
      label: "Cloudflare API",
      name: "cloudflare-api",
      target: "https://mcp.cloudflare.com/mcp",
    },
    {
      key: "deepwiki",
      label: "DeepWiki (public repositories)",
      name: "deepwiki",
      target: "https://mcp.deepwiki.com/mcp",
    },
    {
      key: "coolify",
      label: "Coolify (user API token required)",
      name: "coolify",
      target: "https://app.coolify.io/mcp",
      hint: "Requires a team-scoped Coolify API token; use your own instance URL when self-hosted",
    },
    {
      key: "shadcn",
      label: "shadcn/ui",
      name: "shadcn",
      target: "npx -y shadcn@latest mcp",
    },
    {
      key: "planetscale",
      label: "PlanetScale",
      name: "planetscale",
      target: "https://mcp.pscale.dev/mcp/planetscale",
    },
    {
      key: "neon",
      label: "Neon",
      name: "neon",
      target: "https://mcp.neon.tech/mcp",
    },
    {
      key: "supabase",
      label: "Supabase",
      name: "supabase",
      target: "https://mcp.supabase.com/mcp",
    },
    {
      key: "better-auth",
      label: "Better Auth",
      name: "better-auth",
      target: "https://mcp.better-auth.com/mcp",
    },
    {
      key: "clerk",
      label: "Clerk",
      name: "clerk",
      target: "https://mcp.clerk.com/mcp",
    },
    {
      key: "polar",
      label: "Polar",
      name: "polar",
      target: "https://mcp.polar.sh/mcp/polar-mcp",
    },
    {
      key: "errordx",
      label: "ErrorDX (agent key required)",
      name: "errordx",
      target: "https://api.errordx.com/mcp",
      transport: "http",
      headers: ["Authorization: Bearer ${ERRORDX_API_KEY}"],
      hint: "Create an agent key in ErrorDX under Settings → Members → Agent keys",
    },
    {
      key: "shipboard",
      label: "Shipboard (API token required)",
      name: "shipboard",
      target: "https://api.tryshipboard.com/mcp",
      transport: "http",
      headers: ["Authorization: Bearer ${SHIPBOARD_API_KEY}"],
      hint: "Create a Shipboard API token and expose it as SHIPBOARD_API_KEY",
    },
  ];
}

export function getRecommendedMcpServers(
  config: ProjectConfig,
  _scope: InstallScope,
): McpServerDef[] {
  const serversByKey = new Map(getAllMcpServers().map((server) => [server.key, server]));
  const recommendedServerKeys: McpServerKey[] = [];

  if (config.addons.includes("errordx")) {
    recommendedServerKeys.push("errordx");
  }

  if (config.addons.includes("shipboard")) {
    recommendedServerKeys.push("shipboard");
  }

  recommendedServerKeys.push("context7", "deepwiki");

  if (
    config.runtime === "workers" ||
    config.webDeploy === "cloudflare" ||
    config.serverDeploy === "cloudflare"
  ) {
    recommendedServerKeys.push("cloudflare-docs", "cloudflare-api");
  }

  if (config.serverDeploy === "docker") {
    recommendedServerKeys.push("coolify");
  }

  if (hasReactBasedFrontend(config.frontend)) {
    recommendedServerKeys.push("shadcn");
  }

  if (config.dbSetup === "planetscale") {
    recommendedServerKeys.push("planetscale");
  }

  if (config.dbSetup === "neon") {
    recommendedServerKeys.push("neon");
  }

  if (config.dbSetup === "supabase") {
    recommendedServerKeys.push("supabase");
  }

  if (config.auth === "better-auth") {
    recommendedServerKeys.push("better-auth");
  }

  if (config.auth === "clerk") {
    recommendedServerKeys.push("clerk");
  }

  if (config.payments === "polar") {
    recommendedServerKeys.push("polar");
  }

  return uniqueValues(recommendedServerKeys)
    .map((serverKey) => serversByKey.get(serverKey))
    .filter((server): server is McpServerDef => server !== undefined);
}

function filterAgentsForScope(scope: InstallScope): AgentOption[] {
  return MCP_AGENTS.filter((a) => a.scope === "both" || a.scope === scope);
}

export async function setupMcp(
  config: ProjectConfig,
): Promise<Result<void, AddonSetupError | UserCancelledError>> {
  if (shouldSkipExternalCommands()) {
    return Result.ok(undefined);
  }

  const { packageManager, projectDir } = config;

  cliLog.info("Setting up MCP servers...");

  const configuredScope = config.addonOptions?.mcp?.scope;
  const configuredServerKeys = config.addonOptions?.mcp?.servers;
  const configuredAgents = config.addonOptions?.mcp?.agents;

  const allServersByKey = new Map(getAllMcpServers().map((server) => [server.key, server]));
  const availableServerKeys = new Set(allServersByKey.keys());

  let scope: InstallScope;
  let selectedServerKeys: McpServerKey[];
  let selectedAgents: McpAgent[];

  if (isNonInteractive()) {
    scope = configuredScope ?? DEFAULT_SCOPE;
    const recommendedServers = getRecommendedMcpServers(config, scope);
    if (recommendedServers.length === 0) return Result.ok(undefined);
    const serverOptions = recommendedServers.map((s) => s.key);
    selectedServerKeys =
      configuredServerKeys?.filter((k) => availableServerKeys.has(k)) ?? serverOptions;
    if (selectedServerKeys.length === 0) return Result.ok(undefined);
    const agentOptions = filterAgentsForScope(scope);
    const defaultAgents = uniqueValues(
      DEFAULT_AGENTS.filter((a) => agentOptions.some((o) => o.value === a)),
    );
    selectedAgents =
      configuredAgents?.filter((a) => agentOptions.some((o) => o.value === a)) ?? defaultAgents;
    if (selectedAgents.length === 0) return Result.ok(undefined);
  } else {
    const results = await navigableGroup<{
      scope: InstallScope;
      servers: McpServerKey[];
      agents: McpAgent[];
    }>({
      scope: async () => {
        if (configuredScope !== undefined) return configuredScope;
        return navigableSelect<InstallScope>({
          message: "Where should MCP servers be installed?",
          options: [
            {
              value: "project",
              label: "Project",
              hint: "Writes to project config files (recommended for teams)",
            },
            {
              value: "global",
              label: "Global",
              hint: "Writes to user-level config files (personal machine)",
            },
          ],
          initialValue: DEFAULT_SCOPE,
        });
      },
      servers: async ({ results: r }) => {
        const currentScope = (r.scope ?? configuredScope ?? DEFAULT_SCOPE) as InstallScope;
        const recommended = getRecommendedMcpServers(config, currentScope);
        if (recommended.length === 0) return [];
        const recommendedKeys = new Set(recommended.map((server) => server.key));
        const options = [...allServersByKey.values()].map((s) => ({
          value: s.key,
          label: recommendedKeys.has(s.key) ? `${s.label} (recommended)` : s.label,
          hint: s.hint ?? s.target,
        }));
        if (configuredServerKeys !== undefined) {
          return configuredServerKeys.filter((k) => availableServerKeys.has(k));
        }
        return navigableMultiselect<McpServerKey>({
          message: "Select MCP servers to install (recommended servers are preselected)",
          options,
          required: false,
          initialValues: recommended.map((server) => server.key),
        });
      },
      agents: async ({ results: r }) => {
        const currentScope = (r.scope ?? configuredScope ?? DEFAULT_SCOPE) as InstallScope;
        const currentServers = r.servers as McpServerKey[] | undefined;
        if (currentServers !== undefined && currentServers.length === 0) return [];
        const agentOpts = filterAgentsForScope(currentScope);
        if (agentOpts.length === 0) return [];
        const defaults = uniqueValues(
          DEFAULT_AGENTS.filter((a) => agentOpts.some((o) => o.value === a)),
        );
        if (configuredAgents !== undefined) {
          return configuredAgents.filter((a) => agentOpts.some((o) => o.value === a));
        }
        return navigableMultiselect<McpAgent>({
          message: "Select agents to install MCP servers to",
          options: agentOpts.map((a) => ({ value: a.value, label: a.label })),
          required: false,
          initialValues: defaults,
        });
      },
    });

    if (
      results.scope === undefined ||
      results.servers === undefined ||
      results.agents === undefined
    ) {
      return Result.err(new UserCancelledError({ message: "Operation cancelled" }));
    }

    scope = results.scope;
    selectedServerKeys = results.servers as McpServerKey[];
    selectedAgents = results.agents as McpAgent[];

    if (selectedServerKeys.length === 0 || selectedAgents.length === 0) {
      return Result.ok(undefined);
    }
  }

  const selectedServers: McpServerDef[] = [];
  for (const key of selectedServerKeys) {
    const server = allServersByKey.get(key);
    if (server) selectedServers.push(server);
  }

  if (selectedServers.length === 0) {
    return Result.ok(undefined);
  }

  const installSpinner = createSpinner();
  installSpinner.start("Installing MCP servers...");

  const runner = getPackageRunnerPrefix(packageManager);
  const globalFlags = scope === "global" ? ["-g"] : [];
  let successfulInstalls = 0;

  for (const server of selectedServers) {
    const transportFlags = server.transport ? ["-t", server.transport] : [];
    const headerFlags = (server.headers ?? []).flatMap((h) => ["--header", h]);
    const agentFlags = selectedAgents.flatMap((agent) => ["-a", agent]);

    const args = [
      ...runner,
      "add-mcp@latest",
      server.target,
      "--name",
      server.name,
      ...transportFlags,
      ...headerFlags,
      ...agentFlags,
      ...globalFlags,
      "-y",
    ];

    const installResult = await Result.tryPromise({
      try: async () => {
        await $({ cwd: projectDir, env: { CI: "true" } })`${args}`;
      },
      catch: (e) =>
        new AddonSetupError({
          addon: "mcp",
          message: `Failed to install MCP server '${server.name}': ${e instanceof Error ? e.message : String(e)}`,
          cause: e,
        }),
    });

    if (installResult.isErr()) {
      cliLog.warn(pc.yellow(`Warning: Could not install MCP server '${server.name}'`));
      continue;
    }

    successfulInstalls += 1;
  }

  if (successfulInstalls === 0) {
    installSpinner.stop(pc.red("Failed to install MCP servers"));
    return Result.err(
      new AddonSetupError({
        addon: "mcp",
        message: `Failed to install all requested MCP servers: ${selectedServers.map((server) => server.name).join(", ")}`,
      }),
    );
  }

  installSpinner.stop(
    successfulInstalls === selectedServers.length
      ? "MCP servers installed"
      : "MCP servers installed with warnings",
  );

  if (selectedServers.some((server) => server.key === "coolify")) {
    cliLog.info(
      pc.cyan(
        "Finish Coolify MCP authentication in your private agent settings with a team-scoped API token: https://coolify.io/docs/mcp/setup",
      ),
    );
  }

  return Result.ok(undefined);
}
