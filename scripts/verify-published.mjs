#!/usr/bin/env node
// After `npm publish`: checks that the registry serves the version just published, as `latest`,
// with exactly the bytes in the local dist/ (built by `npm version` from the tagged commit),
// and that the published package loads, repairs and exports a mesh in Node.
// usage: node scripts/verify-published.mjs            (version from package.json)
import { execSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";

const run = (cmd, cwd) => execSync(cmd, { encoding: "utf8", cwd, stdio: ["ignore", "pipe", "pipe"] }).trim();
const fail = msg => { console.error(`verify-published: FAILED  ${msg}`); process.exit(1); };
const ok = msg => console.log(`verify-published: ok  ${msg}`);
const { name, version } = JSON.parse(readFileSync("package.json", "utf8"));

const latest = run(`npm view ${name} dist-tags.latest`);
if (latest !== version) fail(`dist-tags.latest is ${latest}, expected ${version}`);
ok(`${name}@${version} is published and is latest`);

const tmp = mkdtempSync(path.join(os.tmpdir(), "meshfix-verify-"));
run(`npm pack ${name}@${version} --silent`, tmp);
run(`tar xzf ${name}-${version}.tgz`, tmp);
const pub = path.join(tmp, "package");
const hash = f => createHash("sha256").update(readFileSync(f)).digest("hex");
const walk = d => readdirSync(d).flatMap(n => statSync(path.join(d, n)).isDirectory() ? walk(path.join(d, n)).map(x => path.join(n, x)) : [n]);
const files = walk(path.join(pub, "dist"));
for (const f of files) {
  if (hash(path.join(pub, "dist", f)) !== hash(path.join("dist", f))) fail(`dist/${f} on the registry differs from local dist/${f}`);
}
ok(`all ${files.length} published dist/ files match local dist/ byte for byte`);

// Smoke test: the published engine loads a box, repairs it and writes an STL.
const require = createRequire(path.join(pub, "dist", "x.js"));
const core = await require(path.join(pub, "dist", "meshfix-core.js"))({ locateFile: p => path.join(pub, "dist", p) });
const a = new core.MeshAnalyzer();
if (!a.loadTestShape("icosphere")) fail("published engine could not build a test shape");
a.repair(1e-6, 1e-10, 100);
if (!a.exportMesh("/tmp/verify.stl")) fail("published engine could not export STL");
const b = new core.MeshAnalyzer();
core.FS.writeFile("/tmp/verify2.stl", core.FS.readFile("/tmp/verify.stl"));
if (!b.loadFromFile("/tmp/verify2.stl") || !b.getAnalysis().isWatertight) fail("published engine's exported STL did not load back watertight");
ok("published engine loads, repairs, exports and reloads a mesh");
console.log(`verify-published: ${name}@${version} is good`);
