import type { ProjectConfig } from "@better-t-stack/types";

export function usesBunServerBundler(
  config: Pick<ProjectConfig, "packageManager" | "runtime">,
): boolean {
  return (
    config.packageManager === "bun" &&
    (config.runtime === "bun" || config.runtime === "node" || config.runtime === "workers")
  );
}
