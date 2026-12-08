// Compare HTTPS bytes with the local production export, including the manifest itself.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const [site, dist = "dist"] = process.argv.slice(2);
const base = new URL(site);
if (base.protocol !== "https:" || !base.pathname.endsWith("/")) throw new Error("Supply an HTTPS site URL ending in /");
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const { contentSecurityPolicy } = JSON.parse(readFileSync(new URL("../tools/hosted-check/observed-host-csp.json", import.meta.url), "utf8"));
const directives = (policy) => policy.split(";").map(d => d.trim()).filter(Boolean).map(d => {
  const [name, ...sources] = d.split(/\s+/);
  return [name, ...sources.sort()].join(" ");
}).sort().join(";");
const manifest = readFileSync(join(dist, "imd-deployment.json"));
const expected = new Map(JSON.parse(manifest).assets.map(({ path, sha256 }) => [path, sha256]));
expected.set("imd-deployment.json", hash(manifest));
let cid;
let failures = 0;
for (const [path, digest] of expected) {
  try {
    if (hash(readFileSync(join(dist, path))) !== digest) throw new Error("local digest mismatch");
    const response = await fetch(new URL(path === "index.html" ? "./" : path, base), { redirect: "error", signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const header = response.headers.get("x-ipfs-cid");
    if (header && cid && header !== cid) throw new Error("inconsistent hosted CID");
    cid ??= header;
    if (path === "index.html" && directives(response.headers.get("content-security-policy") ?? "") !== directives(contentSecurityPolicy)) {
      throw new Error("host CSP differs from the policy exercised in browser verification");
    }
    const served = hash(Buffer.from(await response.arrayBuffer()));
    if (served !== digest) throw new Error(`served SHA-256 ${served}, expected ${digest}`);
    console.log("OK", path);
  } catch (error) {
    failures++;
    console.error("FAIL", path, error.message);
  }
}
console.log(`${expected.size - failures}/${expected.size} matched. Manifest SHA-256 ${hash(manifest)}. Hosted CID ${cid ?? "unreported"}.`);
process.exitCode = failures > 0 ? 1 : 0;
