import os from "node:os";

import { Result } from "better-result";

import type { Database } from "../types";

import pc from "./colors";
import { commandExists } from "./command-exists";
import { $ } from "./run-command";

export async function isDockerInstalled() {
  return commandExists("docker");
}

export async function isDockerRunning(): Promise<boolean> {
  const result = await Result.tryPromise({
    try: async () => {
      await $`docker info`;
      return true;
    },
    catch: () => false,
  });

  return result.isOk() ? result.value : false;
}

export function getDockerInstallInstructions(platform: string) {
  const isMac = platform === "darwin";
  const isWindows = platform === "win32";
  const isLinux = platform === "linux";

  let installUrl = "";
  let platformName = "";

  if (isMac) {
    installUrl = "https://docs.docker.com/desktop/setup/install/mac-install/";
    platformName = "macOS";
  } else if (isWindows) {
    installUrl = "https://docs.docker.com/desktop/setup/install/windows-install/";
    platformName = "Windows";
  } else if (isLinux) {
    installUrl = "https://docs.docker.com/desktop/setup/install/linux/";
    platformName = "Linux";
  }

  const databaseName = "PostgreSQL";

  return `${pc.yellow("IMPORTANT:")} Docker required for ${databaseName}. Install for ${platformName}:\n${pc.blue(installUrl)}`;
}

export async function getDockerStatus(_database: Database) {
  const platform = os.platform();
  const installed = await isDockerInstalled();

  if (!installed) {
    return {
      installed: false,
      running: false,
      message: getDockerInstallInstructions(platform),
    };
  }

  const running = await isDockerRunning();
  if (!running) {
    return {
      installed: true,
      running: false,
      message: `${pc.yellow("IMPORTANT:")} Docker is installed but not running.`,
    };
  }

  return {
    installed: true,
    running: true,
  };
}
