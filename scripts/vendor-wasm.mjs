import { log } from "node:console";
import { access, cp, mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath, URL } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const source = resolve(root, "../bayesplay-wasm");
const vendor = join(root, "vendor");
const destination = join(vendor, "bayesplay-wasm");

try {
  await Promise.all([
    access(join(source, "package.json")),
    access(join(source, "dist/index.js")),
    access(join(source, "dist/index.d.ts")),
  ]);
} catch (error) {
  throw new Error(
    `Expected a built package at ${source}. Run bun run build in that checkout first.`,
    { cause: error },
  );
}

await mkdir(vendor, { recursive: true });
const stage = await mkdtemp(join(vendor, ".bayesplay-wasm-"));
try {
  await cp(join(source, "package.json"), join(stage, "package.json"));
  await cp(join(source, "dist"), join(stage, "dist"), { recursive: true });
  await rm(destination, { recursive: true, force: true });
  await rename(stage, destination);
} finally {
  await rm(stage, { recursive: true, force: true });
}

log("Vendored bayesplay-wasm into vendor/bayesplay-wasm.");
