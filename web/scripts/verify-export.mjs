// Compare a static export with the committed deployment manifest using Node's built-ins.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const release = fileURLToPath(new URL("../../dist/", import.meta.url));
const target = resolve(process.argv[2] ?? release);
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const manifestName = "imd-deployment.json";
const manifest = readFileSync(join(release, manifestName));
const expected = new Map(JSON.parse(manifest).assets.map(({ path, sha256 }) => [path, sha256]));
expected.set(manifestName, digest(manifest));

function verifyDirectory(prefix) {
  for (const entry of readdirSync(join(target, prefix), { withFileTypes: true })) {
    const path = prefix + entry.name;
    if (entry.isDirectory()) {
      verifyDirectory(path + "/");
      continue;
    }
    if (!entry.isFile() || !expected.has(path)) throw new Error(`Unexpected export entry: ${path}`);
    if (digest(readFileSync(join(target, path))) !== expected.get(path)) throw new Error(`SHA-256 mismatch: ${path}`);
    expected.delete(path);
  }
}

const count = expected.size;
verifyDirectory("");
if (expected.size) throw new Error(`Missing export files: ${[...expected.keys()].join(", ")}`);
console.log(`Verified ${count} files. Manifest SHA-256 ${digest(manifest)}.`);
