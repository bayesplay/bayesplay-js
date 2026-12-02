#!/usr/bin/env bun
import { spawnSync } from "bun";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { execPath } from "node:process";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const source = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
const stage = await mkdtemp(join(tmpdir(), "bayesplay-package-"));

function run(args, cwd = root) {
  const result = spawnSync(args, {
    cwd,
    stdout: "inherit",
    stderr: "inherit",
  });
  if (result.exitCode !== 0) {
    throw new Error(`${args[0]} failed with exit code ${result.exitCode}`);
  }
}

try {
  run([
    execPath, "build", "./src/index.ts",
    "--target=browser", "--format=esm",
    "--outfile", join(stage, "dist/index.js"),
    "--minify-whitespace", "--minify-syntax", "--keep-names",
  ]);

  // Compile only the library sources, using the installed TypeScript compiler.
  run([
    execPath, join(root, "node_modules/typescript/bin/tsc"),
    join(root, "src/index.ts"),
    "--declaration", "--emitDeclarationOnly",
    "--outDir", join(stage, "dist"), "--rootDir", join(root, "src"),
    "--target", "ESNext", "--module", "ESNext",
    "--moduleResolution", "bundler", "--strict", "--skipLibCheck",
    "--noUncheckedIndexedAccess",
  ]);

  // Explicit extensions also let consumers resolve types in NodeNext mode.
  for (const name of await readdir(join(stage, "dist"))) {
    if (!name.endsWith(".d.ts")) continue;
    const path = join(stage, "dist", name);
    const declaration = await readFile(path, "utf8");
    await writeFile(path, declaration.replace(
      /(from\s+["'])(\.\.?\/[^"']+)(["'])/g,
      (match, prefix, specifier, quote) =>
        /\.[a-z]+$/i.test(specifier) ? match : `${prefix}${specifier}.js${quote}`,
    ));
  }

  const manifest = {
    name: source.name,
    version: source.version,
    type: "module",
    main: "./dist/index.js",
    module: "./dist/index.js",
    types: "./dist/index.d.ts",
    exports: {
      ".": { types: "./dist/index.d.ts", import: "./dist/index.js" },
    },
    files: ["dist"],
  };
  for (const key of ["description", "license", "author", "repository", "homepage", "keywords"]) {
    if (source[key] !== undefined) manifest[key] = source[key];
  }
  await writeFile(join(stage, "package.json"), JSON.stringify(manifest, null, 2) + "\n");
  for (const name of await readdir(root)) {
    if (/^(readme|licen[cs]e|copying)(\..*)?$/i.test(name)) {
      await writeFile(join(stage, name), await readFile(join(root, name)));
    }
  }
  run([
    execPath, "pm", "pack", "--ignore-scripts", "--destination", root,
  ], stage);
} finally {
  await rm(stage, { recursive: true, force: true });
}
