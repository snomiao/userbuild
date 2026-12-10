import { readFileSync } from "node:fs";
import yargs from "yargs";
import { writeMetadataOnly } from "./meta.mjs";

// Both compiler paths use yargs so validation and build failures have the
// same exit status, usage text and Bun diagnostic.
export function runBuildCli(
  compileWithHeader?: (entries: string[], outdir?: string) => Promise<void>,
) {
  // Resolve this package's exported dist/index.js. A package manager may put
  // the CLI under a project with a different package.json and version.
  const manifest = new URL("../package.json", import.meta.resolve("userbuild"));
  const { version } = JSON.parse(readFileSync(manifest, "utf8"));
  return yargs(process.argv.slice(2))
    .scriptName("userbuild")
    .example(
      "$0 tests/example.user.ts --outdir=tests",
      "build tests/example.user.ts into tests/example.user.js"
    )
    .example(
      '$0 "src/**/*.user.ts" --outdir=dist',
      "build all .user.ts files matching glob"
    )
    .command(
      "$0 <files..>",
      "build .user.ts file(s) into .user.js (supports globs)",
      (yargs) =>
        yargs
          .positional("files", {
            type: "string",
            array: true,
            describe: "the .user.ts file(s) or glob pattern(s) to build",
          })
          .demandOption("files")
          .option("outdir", {
            type: "string",
            describe: "output directory",
          })
          .option("target", {
            type: "string",
            choices: ["browser", "bun", "node"] as const,
            describe: "target environment",
          })
          .option("minify", {
            type: "boolean",
            describe: "minify the output",
          })
          .option("sourcemap", {
            type: "string",
            choices: ["none", "linked", "external", "inline"] as const,
            describe: "sourcemap generation mode",
          })
          .option("format", {
            type: "string",
            choices: ["esm", "cjs", "iife"] as const,
            default: "iife" as const,
            describe: "output module format (iife recommended for userscripts)",
          })
          .option("external", {
            type: "array",
            string: true,
            describe: "packages to exclude from bundle",
          })
          .boolean("meta-only")
          .describe("meta-only", "write only the .meta.js update stub, without compiling the userscript")
          .boolean("meta")
          .describe("meta", "also write a .meta.js metadata-only stub for update checks"),
      async (argv) => {
        if (compileWithHeader) return compileWithHeader(argv.files, argv.outdir);
        if (argv["meta-only"]) {
          try {
            await writeMetadataOnly(argv.files, argv.outdir);
          } catch (error) {
            console.error(error instanceof Error ? error.message : String(error));
            process.exitCode = 1;
          }
          return;
        }
        if (typeof Bun === "undefined") {
          console.error("userbuild requires Bun to compile a userscript; --meta-only runs on Node.");
          process.exitCode = 127;
          return;
        }
        const { default: userBuild } = await import("userbuild");
        await userBuild(argv.files, {
          outdir: argv.outdir,
          target: argv.target,
          minify: argv.minify,
          sourcemap: argv.sourcemap,
          format: argv.format,
          external: argv.external,
          meta: argv.meta,
        });
      }
    )
    .help()
    .version(version)
    .parseAsync();
}
