import { runBuildCli } from "./command.ts";

// Rust extracts the banner and writes the update stub. Bun remains the compiler.
await runBuildCli(async (entrypoints, outdir) => {
  const result = await Bun.build({
    entrypoints,
    banner: await Bun.stdin.text(),
    format: "iife",
    ...(outdir === undefined ? {} : { outdir }),
  });
  if (!result.success) {
    for (const log of result.logs) console.error(log);
    process.exitCode = 1;
  }
});
