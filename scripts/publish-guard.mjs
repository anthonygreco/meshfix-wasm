#!/usr/bin/env node
// Runs as npm's `prepublishOnly` hook, so `npm publish` refuses unless what it is about to
// upload is the release `npm version` just made. It does not rebuild: dist/ is the build
// release-check.mjs made from the tagged commit. See RELEASING.md.
//   1. HEAD is the tag v<version> and the working tree is clean.
//   2. That tag is on GitHub.
//   3. CI passed on that commit.
//   4. dist/ holds the engine and the worker.
//   5. This version is not on npm yet.
import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const run = cmd => execSync(cmd, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const fail = msg => { console.error(`\npublish-guard: ${msg}\nNothing was published.`); process.exit(1); };
const ok = msg => console.log(`publish-guard: ok  ${msg}`);
const { name, version } = JSON.parse(readFileSync("package.json", "utf8"));
const tag = `v${version}`;

const head = run("git rev-parse HEAD");
let tagged;
try { tagged = run(`git rev-parse ${tag}^{commit}`); } catch { fail(`there is no tag ${tag}. Release with \`npm version\`, which makes it.`); }
if (tagged !== head) fail(`HEAD (${head.slice(0, 7)}) is not ${tag} (${tagged.slice(0, 7)}).`);
if (run("git status --porcelain")) fail("working tree is not clean.");
ok(`HEAD is ${tag}, tree clean`);

const remoteTag = run(`git ls-remote origin refs/tags/${tag}`);
if (!remoteTag) fail(`${tag} is not on GitHub. \`npm version\` pushes it; run \`git push && git push --tags\`.`);
ok(`${tag} is on GitHub`);

const res = await fetch(`https://api.github.com/repos/anthonygreco/meshfix-wasm/actions/runs?head_sha=${head}&per_page=20`,
  { headers: { "User-Agent": "meshfix-wasm-publish-guard", Accept: "application/vnd.github+json" } });
if (!res.ok) fail(`could not read CI status from GitHub (HTTP ${res.status}).`);
const runs = (await res.json()).workflow_runs.filter(r => r.name === "CI" && r.event === "push");
if (!runs.length) fail(`no CI run for ${head.slice(0, 7)} yet. Wait for it to start and finish.`);
const latest = runs.sort((a, b) => b.run_number - a.run_number)[0];
if (latest.status !== "completed") fail(`CI on ${head.slice(0, 7)} is still ${latest.status}: ${latest.html_url}`);
if (latest.conclusion !== "success") fail(`CI on ${head.slice(0, 7)} ended ${latest.conclusion}: ${latest.html_url}`);
ok(`CI passed on ${head.slice(0, 7)}`);

for (const f of ["dist/meshfix-core.js", "dist/meshfix-core.wasm", "dist/index.js", "dist/worker.js"])
  if (!existsSync(f)) fail(`${f} is missing. dist/ is built by \`npm version\`; do not delete it before publishing.`);
ok("dist/ is present");

let published = "";
try { published = run(`npm view ${name}@${version} version`); } catch {}
if (published === version) fail(`${name}@${version} is already on npm. A published version cannot be replaced.`);
ok(`${version} is not on npm yet`);
