import { buildPackage, watchPackage } from "../../../scripts/bun-build";

const options = {
  entrypoints: ["./src/index.ts", "./src/fs-writer.ts", "./src/core/template-reader.ts"],
  root: "./src",
  dts: true,
};

if (process.argv.includes("--watch")) {
  await watchPackage(options);
} else {
  await buildPackage(options);
}
