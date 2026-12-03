#!/usr/bin/env node
// Runs as npm's `preversion` hook, before `npm version` makes the version commit and tag.
// Any failure stops `npm version`: no commit, no tag, nothing pushed. See RELEASING.md.
//
// It checks, in order:
//   1. You are logged in to npm (so a tag never goes out that cannot be published).
//   2. The working tree is clean and on master, and master matches origin/master.
//   3. CHANGELOG.md's first "## " heading is the version being released.
//   4. Every name under that section's "### API additions" appears in README.md.
//   5. dist/ is deleted and rebuilt from scratch (WASM + TypeScript), and the tests pass.
//   6. The package `npm publish` would upload contains exactly the expected files.
import { execSync } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";

const run = (cmd, opts = {}) => execSync(cmd, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], ...opts }).trim();
const loud = cmd => execSync(cmd, { stdio: "inherit" });
const fail = msg => { console.error(`\nrelease-check: ${msg}\nNothing was committed, tagged or pushed.`); process.exit(1); };
const ok = msg => console.log(`release-check: ok  ${msg}`);

// npm sets npm_new_version for version lifecycle scripts.
const next = process.env.npm_new_version;
if (!next) fail("npm_new_version is not set. Run this through `npm version patch|minor|major`, not directly.");

// 1. npm login
let who;
try { who = run("npm whoami"); } catch { fail("not logged in to npm (npm whoami failed). Run `npm login` first; see RELEASING.md."); }
ok(`logged in to npm as ${who}`);

// 2. git state
const branch = run("git rev-parse --abbrev-ref HEAD");
if (branch !== "master") fail(`on branch ${branch}; releases are cut from master.`);
if (run("git status --porcelain")) fail("working tree is not clean. Commit everything first.");
run("git fetch origin master");
const local = run("git rev-parse HEAD"), remote = run("git rev-parse origin/master");
if (local !== remote) fail(`master (${local.slice(0, 7)}) is not origin/master (${remote.slice(0, 7)}). Push or pull first.`);
ok(`clean master at ${local.slice(0, 7)}, same as origin`);

// 3. changelog heading
const changelog = readFileSync("CHANGELOG.md", "utf8");
const heading = (changelog.match(/^## (.+)$/m) || [])[1]?.trim();
if (heading !== next) fail(`CHANGELOG.md's first heading is "## ${heading}", expected "## ${next}".`);
ok(`CHANGELOG.md starts with ## ${next}`);

// 4. API additions documented
const section = changelog.split(/^## /m)[1];
const additions = (section.split(/^### API additions\s*$/m)[1] || "").split(/^### /m)[0];
const readme = readFileSync("README.md", "utf8");
const names = [...additions.matchAll(/`([^`]+)`/g)].map(m => m[1].replace(/\(.*$/, "").replace(/:.*$/, "").trim())
  .flatMap(n => n.split(".").slice(-1)).filter(Boolean);
const missing = [...new Set(names)].filter(n => !readme.includes(n));
if (missing.length) fail(`API additions not mentioned in README.md: ${missing.join(", ")}`);
ok(`README.md mentions every API addition (${names.length})`);

// 5. clean build + tests
rmSync("dist", { recursive: true, force: true });
loud("npm run build");
loud("npm test");
ok("dist/ rebuilt from scratch, tests pass");

// 6. package contents
const expected = [
  "LICENSE", "README.md", "package.json",
  "dist/index.d.ts", "dist/index.js", "dist/issues.d.ts", "dist/issues.js",
  "dist/meshfix-core.js", "dist/meshfix-core.wasm", "dist/package.json",
  "dist/types.d.ts", "dist/types.js",
  "dist/worker-bridge.d.ts", "dist/worker-bridge.js", "dist/worker-client.d.ts", "dist/worker-client.js",
  "dist/worker-types.d.ts", "dist/worker-types.js", "dist/worker.d.ts", "dist/worker.js",
].sort();
const packed = JSON.parse(run("npm pack --dry-run --json --ignore-scripts"))[0].files.map(f => f.path).sort();
const extra = packed.filter(f => !expected.includes(f)), absent = expected.filter(f => !packed.includes(f));
if (extra.length || absent.length) fail(`package contents differ from the expected list.\n  unexpected: ${extra.join(", ") || "none"}\n  missing: ${absent.join(", ") || "none"}\nIf the change is intended, update the list in scripts/release-check.mjs.`);
ok(`package holds exactly the ${expected.length} expected files`);
console.log(`release-check: all checks passed for ${next}`);
