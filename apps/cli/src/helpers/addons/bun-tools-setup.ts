import path from "node:path";

import { Result } from "better-result";

import { dependencyVersionMap } from "../../constants";
import { AddonSetupError } from "../../utils/errors";
import fs from "../../utils/fs";
import { updateJsonc } from "../../utils/jsonc";
import { OXFMT_CONFIG, OXLINT_CONFIG } from "../../utils/ox-config-defaults";
import { createSpinner } from "../../utils/terminal-output";

async function writeConfigIfMissing(filePath: string, content: string): Promise<void> {
  if (await fs.pathExists(filePath)) return;
  await fs.writeFile(filePath, content, "utf8");
}

async function findTsconfigFiles(projectDir: string): Promise<string[]> {
  const results: string[] = [];

  async function walk(directory: string, relativeDir: string): Promise<void> {
    const entries = await fs.readdir(directory, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name === "node_modules" || entry.name === "dist") continue;
      const relativePath = `${relativeDir}/${entry.name}`;
      const fullPath = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath, relativePath);
      } else if (entry.isFile() && entry.name === "tsconfig.json") {
        results.push(relativePath);
      }
    }
  }

  for (const root of ["apps", "packages"]) {
    const rootDir = path.join(projectDir, root);
    if (await fs.pathExists(rootDir)) await walk(rootDir, root);
  }
  return results;
}

async function updateRootTsconfigReferences(projectDir: string): Promise<void> {
  const tsconfigFiles = await findTsconfigFiles(projectDir);
  const references = Array.from(
    new Set(tsconfigFiles.map((file) => path.posix.dirname(file.replaceAll("\\", "/")))),
  )
    .sort()
    .map((dir) => ({ path: `./${dir}` }));

  const tsconfigPath = path.join(projectDir, "tsconfig.json");
  const existingContent = (await fs.pathExists(tsconfigPath))
    ? await fs.readFile(tsconfigPath, "utf8")
    : "{}\n";
  let content = updateJsonc(existingContent, { files: [], references });
  if (!content.endsWith("\n")) content += "\n";
  await fs.writeFile(tsconfigPath, content, "utf8");
}

export async function setupBunTools(projectDir: string): Promise<Result<void, AddonSetupError>> {
  return Result.tryPromise({
    try: async () => {
      const packageJsonPath = path.join(projectDir, "package.json");
      if (await fs.pathExists(packageJsonPath)) {
        const packageJson = await fs.readJson(packageJsonPath);
        packageJson.scripts = {
          ...packageJson.scripts,
          check: "bun check --no-script && bun lint --no-script && bun fmt --check",
          lint: "bun lint --no-script",
          format: "bun fmt",
        };

        const webPackageJsonPath = path.join(projectDir, "apps/web/package.json");
        if (await fs.pathExists(webPackageJsonPath)) {
          const webPackageJson = await fs.readJson(webPackageJsonPath);
          webPackageJson.scripts = {
            ...webPackageJson.scripts,
            "generate-routes": webPackageJson.scripts?.["generate-routes"] ?? "tsr generate",
          };
          webPackageJson.devDependencies = {
            "@tanstack/router-cli":
              webPackageJson.devDependencies?.["@tanstack/router-cli"] ??
              dependencyVersionMap["@tanstack/router-cli"],
            ...webPackageJson.devDependencies,
          };
          await fs.writeJson(webPackageJsonPath, webPackageJson, { spaces: 2 });
          packageJson.scripts.precheck = "bun run --filter web generate-routes";
        }

        await fs.writeJson(packageJsonPath, packageJson, { spaces: 2 });
      }

      const s = createSpinner();
      try {
        s.start("Configuring Bun built-in check, lint, and format...");

        await writeConfigIfMissing(
          path.join(projectDir, ".oxlintrc.json"),
          `${JSON.stringify({ ignorePatterns: OXLINT_CONFIG.ignorePatterns }, null, 2)}\n`,
        );
        await writeConfigIfMissing(
          path.join(projectDir, ".oxfmtrc.json"),
          `${JSON.stringify(
            {
              printWidth: OXFMT_CONFIG.printWidth,
              ignorePatterns: OXFMT_CONFIG.ignorePatterns,
              sortImports: OXFMT_CONFIG.sortImports,
            },
            null,
            2,
          )}\n`,
        );
        await updateRootTsconfigReferences(projectDir);

        s.stop("Bun tools configured");
      } catch (error) {
        s.stop("Failed to configure Bun tools");
        throw error;
      }
    },
    catch: (error) =>
      new AddonSetupError({
        addon: "bun-tools",
        message: `Failed to set up Bun tools: ${error instanceof Error ? error.message : String(error)}`,
        cause: error,
      }),
  });
}
