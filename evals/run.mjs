import { runnerImport } from "vite";
import process from "node:process";

// Use the same Markdown ?raw imports as the packaged application.
const { module: cli } = await runnerImport("./evals/cli.ts");
process.exitCode = await cli.main(process.argv.slice(2));
