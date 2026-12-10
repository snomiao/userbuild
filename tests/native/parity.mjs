import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const binary = join(
  process.env.RUSTIFY_BIN_DIR ?? join(root, "rs/target/debug"),
  process.platform === "win32" ? "userbuild.exe" : "userbuild",
);
const tmp = mkdtempSync(join(tmpdir(), "userbuild-parity-"));
const env = {
  ...process.env,
  HOME: tmp,
  USERPROFILE: tmp,
  USERBUILD_PACKAGE_ROOT: root,
  RUSTIFY_HANDBACK_TRACE: "1",
  NO_COLOR: "1",
};
const src = "demo ä.user.ts";
const out = join(tmp, "result");
function invoke(command, args, overrides = {}) {
  rmSync(out, { recursive: true, force: true });
  const result = spawnSync(command, args, {
    cwd: tmp,
    env: { ...env, ...overrides },
    encoding: "utf8",
    timeout: 15000,
  });
  assert.ifError(result.error);
  const files = {};
  if (result.status === 0)
    for (const name of readdirSync(out))
      files[name] = readFileSync(join(out, name));
  return {
    status: result.status,
    stdout: result.stdout,
    stderr: result.stderr,
    files,
  };
}
try {
  writeFileSync(join(tmp, "lib.ts"), "export const value: number = 7;\n");
  const js = [process.execPath, join(root, "dist/cli.mjs")];
  for (const nl of ["\n", "\r\n"]) {
    const banner = [
      "// ==UserScript==",
      "// @name demo",
      "// ==/UserScript==",
      "",
    ].join(nl);
    writeFileSync(
      join(tmp, src),
      banner + `import { value } from './lib.ts';\nconsole.log(value);\n`,
    );
    const args = [src, "--outdir=result"];
    const reference = invoke("bun", [join(root, "cli.ts"), ...args, "--meta"]);
    assert.equal(reference.status, 0, reference.stderr);
    assert.deepEqual(Object.keys(reference.files).sort(), [
      "demo ä.meta.js",
      "demo ä.user.js",
    ]);
    assert.deepEqual(invoke(binary, [...args, "--meta"]), reference);
    const only = invoke(js[0], [js[1], ...args, "--meta-only"]);
    assert.equal(only.status, 0, only.stderr);
    assert.deepEqual(only.files, {
      "demo ä.meta.js": reference.files["demo ä.meta.js"],
    });
    // The native metadata-only operation works with neither JS runtime on PATH.
    const empty = join(tmp, "empty-path");
    mkdirSync(empty, { recursive: true });
    assert.deepEqual(
      invoke(binary, [...args, "--meta-only"], { PATH: empty }),
      only,
    );
  }
  writeFileSync(join(tmp, src), "console.log(1);\n");
  const args = [src, "--meta-only", "--outdir", "result"];
  assert.deepEqual(invoke(binary, args), invoke(js[0], [js[1], ...args]));
  console.log(
    "PASS LF/CRLF metadata, compiler bytes, imports, Node fallback, no-runtime metadata and missing header",
  );
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
