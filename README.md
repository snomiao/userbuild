# UserScript Builder CLI

A command-line tool designed to transform `*.user.ts` files into bundled `*.user.js` files in a human-readable format. This utility is especially useful for developers working with UserScripts, ensuring that their scripts are properly compiled and include the necessary metadata headers for UserScript managers like Tampermonkey or Greasemonkey.

## Features

- **Compiles TypeScript UserScripts**: Convert TypeScript (`*.user.ts`) into a bundled JavaScript file (`*.user.js`).
- **Preserves UserScript Metadata**: Extracts and retains the UserScript metadata headers to ensure compatibility with UserScript managers.
- **Human-Readable Output**: Generates JavaScript output that is easy to read and debug.

## Usage

To use the UserScript Builder CLI, you can execute it with the desired entry point file and optional Bun build arguments. The entry point should be a `*.user.ts` TypeScript file that includes UserScript metadata.

```bash
bunx userbuild <entrypoint> -- [bunArgs..]
```

- `<entrypoint>`: The path to your TypeScript UserScript file.
- `[bunArgs]`: Optional additional arguments to pass to the Bun build process.

### Example

```bash
bunx userbuild src/demo.user.ts -- --minify
```

This command will compile `src/demo.user.ts` into a bundled `src/demo.user.js`, maintaining the UserScript metadata and applying any specified Bun build options.

## Native metadata and npm installs

`userbuild demo.user.ts --meta-only --outdir dist` writes `dist/demo.meta.js` without compiling or executing the script. A single concrete `.user.ts` file uses Rust to extract its header and write the update stub. The existing `--meta` also emits the compiled `.user.js`; Rust handles the header and calls the installed Bun compiler for the bundle. Globs and other build options use the original implementation. Compiling TypeScript still requires Bun. Metadata-only work can run on a Node-only installation.

`userbuild --version` prints the installed userbuild package version, including when run inside another project.

The npm build produces native versions for x64 and arm64 on Linux, macOS and Windows. Install with `bun i -g userbuild`, `npm i -g userbuild` or `pnpm add -g userbuild`. The launcher prefers Bun and its install script selects Node when needed; pnpm can require `pnpm approve-builds -g` for a global install. If the optional binary package is absent, the JavaScript CLI remains available.

For a project install with pnpm 11 or later, `pnpm add userbuild` can exit with `ERR_PNPM_IGNORED_BUILDS` even when Bun is installed. Run `pnpm approve-builds` in the project, select `userbuild`, and run `pnpm install` again. This approves its launcher install script for that project. To allow it during installation, use `pnpm add userbuild --allow-build=userbuild`.

Release versions are still selected by semantic-release on main. The release workflow builds and install-tests the native packages before tagging the tested revision and publishing through the existing npm trusted publisher in `release.yml`. `bun run release` dispatches that same workflow for main. The PR workflow only builds and tests.

## Developer

- **Author**: Snomiao ([snomiao@gmail.com](mailto:snomiao@gmail.com))

## Note

Ensure that your TypeScript UserScript files contain valid UserScript metadata headers, following the format recognized by UserScript managers, such as:

```ts
// ==UserScript==
// @name        Example Script
// @namespace   http://example.com/
// @version     1.0
// @description An example UserScript
// @match       http://example.com/*
// ==/UserScript==
```

These headers are crucial for the correct functioning of the bundled JavaScript file within UserScript managers.

## License

This project is licensed under the MIT License. See the [LICENSE](./LICENSE) file for details.