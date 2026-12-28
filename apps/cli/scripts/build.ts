import { buildPackage, watchPackage } from "../../../scripts/bun-build";

const options = {
  entrypoints: ["./src/index.ts", "./src/cli.ts", "./src/virtual.ts"],
  root: "./src",
  dts: true,
  banner: "#!/usr/bin/env node",
  executable: ["cli.mjs"],
  assets: [
    {
      from: "../../packages/template-generator/templates-binary",
      to: "templates-binary",
    },
  ],
  define: {
    "process.env.BTS_TELEMETRY": JSON.stringify(process.env.BTS_TELEMETRY || "0"),
    "process.env.CONVEX_INGEST_URL": JSON.stringify(process.env.CONVEX_INGEST_URL || ""),
    "process.env.UMAMI_HOST_URL": JSON.stringify(
      process.env.UMAMI_HOST_URL || "https://umami.amanv.cloud",
    ),
    "process.env.UMAMI_CLI_WEBSITE_ID": JSON.stringify(process.env.UMAMI_CLI_WEBSITE_ID || ""),
  },
};

if (process.argv.includes("--watch")) {
  await watchPackage(options);
} else {
  await buildPackage(options);
}
