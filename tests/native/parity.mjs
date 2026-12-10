import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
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
  const childEnv = { ...env };
  if (process.platform === "win32" && overrides.PATH !== undefined) {
    for (const key of Object.keys(childEnv)) {
      if (key.toUpperCase() === "PATH") delete childEnv[key];
    }
  }
  const result = spawnSync(command, args, {
    cwd: tmp,
    env: { ...childEnv, ...overrides },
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
  // yargs' default package lookup can escape an installed dependency and
  // report the consumer's version. Exercise both runtimes from that layout.
  writeFileSync(join(tmp, "package.json"), JSON.stringify({ name: "fixture", version: "9.8.7" }));
  const installed = join(tmp, "node_modules", "userbuild");
  mkdirSync(installed, { recursive: true });
  cpSync(join(root, "dist"), join(installed, "dist"), { recursive: true });
  const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  writeFileSync(join(installed, "package.json"), JSON.stringify({ ...manifest, version: "7.6.5" }));
  symlinkSync(join(root, "node_modules"), join(installed, "node_modules"), "junction");
  for (const runtime of [process.execPath, "bun"]) {
    const version = spawnSync(runtime, [join(installed, "dist/cli.mjs"), "--version"], {
      cwd: tmp, env, encoding: "utf8",
    });
    assert.equal(version.status, 0, version.stderr);
    assert.equal(version.stdout.trim(), "7.6.5");
  }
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
  if (process.platform === "win32") {
    const bun = spawnSync("bun", ["-e", "process.stdout.write(process.execPath)"], {
      encoding: "utf8",
    });
    assert.equal(bun.status, 0, bun.stderr);
    const shim = join(tmp, "shim");
    mkdirSync(shim);
    writeFileSync(
      join(shim, "bun.cmd"),
      `@echo off\r\necho used>"%~dp0called.txt"\r\n"${bun.stdout}" %*\r\n`,
    );
    const args = [src, "--outdir=result", "--meta"];
    const reference = invoke("bun", [join(root, "cli.ts"), ...args]);
    assert.equal(reference.status, 0, reference.stderr);
    assert.deepEqual(
      invoke(binary, args, { PATH: shim, PATHEXT: ".CMD" }),
      reference,
    );
    assert.equal(readFileSync(join(shim, "called.txt"), "utf8").trim(), "used");
    const invalidArg = invoke(binary, [src, "--outdir=line\nbreak", "--meta"], {
      PATH: shim,
      PATHEXT: ".CMD",
    });
    assert.equal(invalidArg.status, 127);
    assert.match(invalidArg.stderr, /batch shim cannot pass this argument unchanged/);
    const missing = invoke(binary, args, { PATH: join(tmp, "empty-path") });
    assert.equal(missing.status, 127);
    assert.match(missing.stderr, /requires Bun to compile/);
    console.log("PASS Windows bun.cmd lookup, invalid shim arguments and missing compiler");
  }
  for (const invalid of ["const value: number = ;", 'import "./unavailable-file.ts";']) {
    const header = "// ==UserScript==\n// @name invalid\n// ==/UserScript==\n";
    writeFileSync(join(tmp, src), header + invalid + "\n");
    const args = [src, "--outdir=result", "--meta"];
    const reference = invoke("bun", [join(root, "cli.ts"), ...args]);
    assert.equal(reference.status, 1);
    assert.match(reference.stderr, /userbuild <files\.\.>/);
    assert.match(reference.stderr, /error:/i);
    assert.deepEqual(invoke(binary, args), reference);
  }
  writeFileSync(join(tmp, src), "console.log(1);\n");
  const args = [src, "--meta-only", "--outdir", "result"];
  assert.deepEqual(invoke(binary, args), invoke(js[0], [js[1], ...args]));
  console.log(
    "PASS LF/CRLF metadata, compiler bytes, imports, build diagnostics, Node fallback, no-runtime metadata and missing header",
  );
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
