import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { glob } from "glob";

export async function writeMetadataOnly(patterns, outdir = ".") {
  const files = (
    await Promise.all(
      patterns.map((pattern) =>
        pattern.includes("*") ? glob(pattern) : [pattern],
      ),
    )
  ).flat();
  if (!files.length) throw new Error(`no files matched: ${patterns}`);
  for (const path of files) {
    if (!path.endsWith(".user.ts"))
      throw new Error(`expected a .user.ts file: ${path}`);
    let source;
    try {
      source = await readFile(path, "utf8");
    } catch {
      throw new Error(`cannot read userscript: ${path}`);
    }
    const banner = source.match(
      /(\/\/ ==UserScript==[\s\S]*?\/\/ ==\/UserScript==\n?)/,
    )?.[1];
    if (!banner) throw new Error(`no userscript meta found in ${path}`);
    await mkdir(outdir, { recursive: true });
    const target = join(
      outdir,
      basename(path).replace(/\.user\.ts$/, ".meta.js"),
    );
    await writeFile(
      target,
      `${banner}\n// Metadata-only file for Tampermonkey/Violentmonkey update checks.\nvoid 0;\n`,
    );
  }
}
