import { DEFAULT_CONFIG } from "../constants";
import {
  type Addons,
  ADDONS_VALUES,
  type Auth,
  type Backend,
  type Frontend,
  type PackageManager,
  type ProjectConfig,
  type Runtime,
} from "../types";
import {
  BUN_TOOLS_CONFLICT_ADDONS,
  OBSERVABILITY_ADDONS,
  TASK_RUNNER_ADDONS,
  getCompatibleAddons,
  validateAddonCompatibility,
} from "../utils/compatibility-rules";
import { UserCancelledError } from "../utils/errors";

import { isCancel, navigableGroupMultiselect } from "./navigable";

type AddonOption = {
  value: Addons;
  label: string;
  hint: string;
};

interface AddonDisplay {
  label: string;
  hint: string;
}

type AddonProjectConfig = Pick<
  ProjectConfig,
  "frontend" | "addons" | "auth" | "backend" | "runtime" | "packageManager"
>;

function getAddonDisplay(addon: Addons): AddonDisplay {
  let label: string;
  let hint: string;

  switch (addon) {
    case "turborepo":
      label = "Turborepo";
      hint = "High-performance build system";
      break;
    case "vite-plus":
      label = "Vite+";
      hint = "Unified Vite toolchain and workspace task runner";
      break;
    case "pwa":
      label = "PWA";
      hint = "Make your app installable and work offline";
      break;
    case "tauri":
      label = "Tauri";
      hint = "Build native desktop apps from your web frontend";
      break;
    case "electrobun":
      label = "Electrobun";
      hint = "Wrap web frontends in a lightweight desktop shell";
      break;
    case "oxlint":
      label = "Oxlint";
      hint = "Oxlint + Oxfmt (linting & formatting)";
      break;
    case "bun-tools":
      label = "Bun Tools";
      hint = "Built-in bun check, lint, and format (no extra packages)";
      break;
    case "lefthook":
      label = "Lefthook";
      hint = "Fast and powerful Git hooks manager";
      break;
    case "fumadocs":
      label = "Fumadocs";
      hint = "Build excellent documentation site";
      break;
    case "opentui":
      label = "OpenTUI";
      hint = "Build terminal user interfaces";
      break;
    case "skills":
      label = "Skills";
      hint = "AI coding agent skills for your stack";
      break;
    case "mcp":
      label = "MCP";
      hint = "Install docs, UI registry, and provider MCP servers via add-mcp";
      break;
    case "evlog":
      label = "evlog";
      hint = "Request logging with Better Auth context and AI SDK telemetry";
      break;
    case "axiom":
      label = "Axiom";
      hint = "Managed production observability through evlog and Alchemy";
      break;
    case "tanstack-table":
      label = "TanStack Table";
      hint = "Headless tables and data grids with virtualization";
      break;
    case "tanstack-charts":
      label = "TanStack Charts";
      hint = "Responsive, accessible, SSR-friendly charts";
      break;
    case "tanstack-db":
      label = "TanStack DB";
      hint = "Reactive client store with live queries (beta)";
      break;
    case "tanstack-ai":
      label = "TanStack AI";
      hint = "Streaming chat with provider adapters (alpha)";
      break;
    case "errordx":
      label = "ErrorDX";
      hint = "Error monitoring with the Sentry browser SDK and MCP setup";
      break;
    case "shipboard":
      label = "Shipboard";
      hint = "Embedded feedback, roadmap, and changelog widget with MCP setup";
      break;
    case "webmcp":
      label = "WebMCP";
      hint = "Expose typed browser tools to AI agents (experimental)";
      break;
    default:
      label = addon;
      hint = `Add ${addon}`;
  }

  return { label, hint };
}

const ADDON_GROUPS = {
  "Monorepo & Tasks": ["turborepo", "vite-plus"],
  "Code Quality": ["oxlint", "bun-tools", "lefthook"],
  Documentation: ["fumadocs"],
  TanStack: ["tanstack-table", "tanstack-charts", "tanstack-db", "tanstack-ai"],
  "Platform Extensions": ["pwa", "tauri", "electrobun", "opentui"],
  Observability: ["evlog", "axiom"],
  "Product Tools": ["errordx", "shipboard"],
  "AI & Agent Tools": ["skills", "mcp", "webmcp"],
};

function createGroupedOptions(): Record<string, AddonOption[]> {
  return Object.fromEntries(Object.keys(ADDON_GROUPS).map((group) => [group, [] as AddonOption[]]));
}

function addOptionToGroup(groupedOptions: Record<string, AddonOption[]>, option: AddonOption) {
  for (const [group, addons] of Object.entries(ADDON_GROUPS)) {
    if (addons.includes(option.value)) {
      groupedOptions[group]?.push(option);
      return;
    }
  }
}

function sortAndPruneGroupedOptions(groupedOptions: Record<string, AddonOption[]>) {
  Object.keys(groupedOptions).forEach((group) => {
    if (groupedOptions[group].length === 0) {
      delete groupedOptions[group];
      return;
    }

    const groupOrder = ADDON_GROUPS[group as keyof typeof ADDON_GROUPS] || [];
    groupedOptions[group].sort((a, b) => {
      const indexA = groupOrder.indexOf(a.value);
      const indexB = groupOrder.indexOf(b.value);
      return indexA - indexB;
    });
  });
}

function validateAddonSelection(selected: Addons[] | undefined, packageManager?: PackageManager) {
  const selectedTaskRunners = selected?.filter((addon) => TASK_RUNNER_ADDONS.includes(addon)) ?? [];
  if (selectedTaskRunners.length > 1) {
    return "Choose Turborepo or Vite+ as your task runner, not more than one.";
  }

  const selectedObservabilityAddons =
    selected?.filter((addon) => OBSERVABILITY_ADDONS.includes(addon)) ?? [];
  if (selectedObservabilityAddons.length > 1) {
    return "Choose evlog or Axiom, not both. Axiom already includes evlog.";
  }

  if (selected?.includes("bun-tools")) {
    const conflictingAddons = selected.filter((addon) =>
      (BUN_TOOLS_CONFLICT_ADDONS as readonly Addons[]).includes(addon),
    );
    if (conflictingAddons.length > 0) {
      return "Choose Bun Tools or Oxlint/Vite+ for linting and formatting, not both.";
    }
  }

  if (packageManager !== undefined && packageManager !== "bun" && selected?.includes("bun-tools")) {
    return "Bun Tools requires the Bun package manager.";
  }
}

export async function getAddonsChoice(
  addons?: Addons[],
  frontends?: Frontend[],
  auth?: Auth,
  backend?: Backend,
  runtime?: Runtime,
  previousValue?: Addons[],
  packageManager?: PackageManager,
) {
  if (addons !== undefined) return addons;

  const allAddons = ADDONS_VALUES.filter((addon) => addon !== "none");
  const groupedOptions = createGroupedOptions();

  const frontendsArray = frontends || [];

  for (const addon of allAddons) {
    const { isCompatible } = validateAddonCompatibility(
      addon,
      frontendsArray,
      auth,
      backend,
      runtime,
      packageManager,
    );
    if (!isCompatible) continue;

    const { label, hint } = getAddonDisplay(addon);
    const option = { value: addon, label, hint };
    addOptionToGroup(groupedOptions, option);
  }

  sortAndPruneGroupedOptions(groupedOptions);

  const initialValues = (previousValue ?? DEFAULT_CONFIG.addons).filter((addonValue) =>
    Object.values(groupedOptions).some((options) =>
      options.some((opt) => opt.value === addonValue),
    ),
  );

  const response = await navigableGroupMultiselect<Addons>({
    message: "Pick addons",
    options: groupedOptions,
    initialValues: initialValues,
    required: false,
    exclusive: [TASK_RUNNER_ADDONS, OBSERVABILITY_ADDONS],
    validate: (selected) => validateAddonSelection(selected, packageManager),
  });

  if (isCancel(response)) throw new UserCancelledError({ message: "Operation cancelled" });

  return response;
}

export async function getAddonsToAdd(config: AddonProjectConfig) {
  const groupedOptions = createGroupedOptions();

  const frontendArray = config.frontend || [];

  const compatibleAddons = getCompatibleAddons(
    ADDONS_VALUES.filter((addon) => addon !== "none" && addon !== "axiom"),
    frontendArray,
    config.addons,
    config.auth,
    config.backend,
    config.runtime,
    config.packageManager,
  );

  for (const addon of compatibleAddons) {
    const { label, hint } = getAddonDisplay(addon);
    const option = { value: addon, label, hint };
    addOptionToGroup(groupedOptions, option);
  }

  sortAndPruneGroupedOptions(groupedOptions);

  if (Object.keys(groupedOptions).length === 0) {
    return [];
  }

  const response = await navigableGroupMultiselect<Addons>({
    message: "Select addons to add",
    options: groupedOptions,
    required: false,
    exclusive: [TASK_RUNNER_ADDONS, OBSERVABILITY_ADDONS],
    validate: (selected) => validateAddonSelection(selected, config.packageManager),
  });

  if (!Array.isArray(response)) throw new UserCancelledError({ message: "Operation cancelled" });

  return response;
}
