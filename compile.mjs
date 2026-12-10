// The native path selects one concrete entry and extracts its banner. Keep the
// compiler call identical to index.ts so imports, target defaults and output
// formatting continue to follow the installed Bun version.
const [entry, outdir] = process.argv.slice(2);
const result = await Bun.build({
  entrypoints: [entry],
  banner: await Bun.stdin.text(),
  format: "iife",
  ...(outdir === undefined ? {} : { outdir }),
});
if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exitCode = 1;
}
