import { buildPackage, watchPackage } from "../../../scripts/bun-build";

const options = {
  entrypoints: ["./src/index.ts", "./src/schemas.ts", "./src/json-schema.ts"],
  root: "./src",
  dts: true,
};

if (process.argv.includes("--watch")) {
  await watchPackage(options);
} else {
  await buildPackage(options);
}
