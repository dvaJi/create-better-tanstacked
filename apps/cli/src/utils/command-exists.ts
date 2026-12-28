import { Result } from "better-result";

import { $ } from "./run-command";

export async function commandExists(command: string): Promise<boolean> {
  if (process.versions.bun) {
    return Bun.which(command) !== null;
  }

  const result = await Result.tryPromise({
    try: async () => {
      const lookup = process.platform === "win32" ? "where" : "which";
      const execResult = await $({ reject: false })`${[lookup, command]}`;
      return execResult.exitCode === 0;
    },
    catch: () => false,
  });

  return result.isOk() ? result.value : false;
}
