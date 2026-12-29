/**
 * Database setup - CLI-only operations
 * Calls external database provider CLIs (turso, neon, prisma-postgres, etc.)
 * Dependencies are handled by the generator's db-deps processor
 */

import path from "node:path";

import { usesAlchemyManagedDatabase } from "@better-t-stack/types";
import { Result } from "better-result";

import type { ProjectConfig } from "../../types";
import { DatabaseSetupError, UserCancelledError } from "../../utils/errors";
import fs from "../../utils/fs";
import { runOptionalStep } from "../../utils/optional-step";
import { setupDockerCompose } from "../database-providers/docker-compose-setup";
import { setupNeonPostgres } from "../database-providers/neon-setup";
import { setupPlanetScale } from "../database-providers/planetscale-setup";
import { setupPrismaPostgres } from "../database-providers/prisma-postgres-setup";
import { setupSupabase } from "../database-providers/supabase-setup";
import { setupTurso } from "../database-providers/turso-setup";

import { type DatabaseSetupCliOptions, mergeResolvedDbSetupOptions } from "./db-setup-options";

export async function setupDatabase(
  config: ProjectConfig,
  cliInput?: DatabaseSetupCliOptions,
): Promise<void> {
  const { database, dbSetup, projectDir } = config;

  if (database === "none") {
    const serverDbDir = path.join(projectDir, "apps/server/src/db");
    if (await fs.pathExists(serverDbDir)) {
      await fs.remove(serverDbDir);
    }
    return;
  }

  const dbPackageDir = path.join(projectDir, "packages/db");
  if (!(await fs.pathExists(dbPackageDir))) {
    return;
  }

  // Alchemy owns provisioning and runtime credentials when the database
  // consumer itself deploys through an Alchemy provider.
  if (usesAlchemyManagedDatabase(config)) {
    return;
  }

  const runSetup = <T>(
    setupFn: () => Promise<Result<T, DatabaseSetupError | UserCancelledError>>,
  ) => runOptionalStep(setupFn, "Database setup cancelled. Configure the connection manually.");

  const resolvedCliInput: DatabaseSetupCliOptions = {
    ...cliInput,
    dbSetupOptions: mergeResolvedDbSetupOptions(dbSetup, config.dbSetupOptions, cliInput),
  };

  // Call external database provider CLIs
  if (dbSetup === "docker") {
    await runSetup(() => setupDockerCompose(config));
  } else if (database === "sqlite" && dbSetup === "turso") {
    await runSetup(() => setupTurso(config, resolvedCliInput));
  } else if (database === "postgres") {
    if (dbSetup === "prisma-postgres") {
      await runSetup(() => setupPrismaPostgres(config, resolvedCliInput));
    } else if (dbSetup === "neon") {
      await runSetup(() => setupNeonPostgres(config, resolvedCliInput));
    } else if (dbSetup === "planetscale") {
      await runSetup(() => setupPlanetScale(config));
    } else if (dbSetup === "supabase") {
      await runSetup(() => setupSupabase(config, resolvedCliInput));
    }
  }
}
