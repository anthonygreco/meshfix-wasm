# Releasing meshfix-wasm to npm

How a new version goes from master to npm. Three scripts guard it: `scripts/release-check.mjs` runs inside `npm version` and stops it before anything is committed or tagged, `scripts/publish-guard.mjs` runs inside `npm publish` and stops it before anything is uploaded, and `scripts/verify-published.mjs` checks what landed. A version on npm can never be replaced, so a mistake that gets past them means publishing a second version to correct it, which is what happened with 0.6.0 → 0.6.1 (a stale file in the package, a worker bug, API additions missing from the README, and CI red on the release commit).

## Before anything: ship only a measured gain with no regression on any file, on any metric

A change to the engine ships only if it is a measured gain with no regression on any file, on any metric. If any file gets worse on any metric, stop: do not merge or publish, and report that file, the metric and the numbers to Anthony for a decision.

The measurement is taken on the exported file, read by position as a slicer reads it (`research/2026-12-03-orientation/`: open edges, edges with 3 or more triangles, wrong-way edges, triangles, volume, parts, holes, zero-area triangles, non-finite coordinates), in STL, OBJ and PLY, on the full corpus (the 898 files in `all.txt` there) and the fixtures, against the live npm version and the one before it. The engine's own analysis numbers are never enough evidence.

Repair time is one of the metrics. `gate.mjs` there compares the time of the five Auto Repair calls on every file against the live version: a file more than 25% and more than 250 ms slower is timed again alone, best of three, and fails if it is still over both; a file that reaches justfixstl.com's 300-second limit fails outright. The gate prints total and mean repair time for both engines.

Every release also runs the native assertion build (`research/2026-12-09-repair-speed/native-build.sh`, `nsweep.sh`) over the corpus and the damaged set (1,620 damaged variants of small corpus files, `make-damaged.mjs` there). It must stop on no file: an assertion means the engine used a vertex or array slot that does not exist.

Why: 0.7.0 stopped turning flipped triangles around, which 0.6.1 did. Its release gate checked that the engine's analysis didn't get worse, and the analysis never saw the problem: `flippedNormalCount` read 0 before and after repair on both versions while the exported file had wrong-way edges. A justfixstl.com user reported the repaired file "still is unprintable".

Why time and the assertion build: 0.7.0 re-indexed the whole mesh after every single fix, so on justfixstl.com 8.8% of repairs failed on 0.7.0 and 5.6% on 0.8.0 (0.4% on 0.6.1), nearly all at the 300-second limit, and no release check measured time. The same two releases read memory out of bounds on damaged files the corpus does not contain; the damaged set found it. Both fixed in 0.8.1.

Run that measurement on the branch and check it before step 2. A release with any file worse on any metric does not start.

## Steps

1. Log in to npm.
2. Write the changelog entry and update the README.
3. Commit and push everything.
4. Run `npm version`.
5. Wait for CI to pass on the release commit.
6. Run `npm publish`.
7. Run `npm run verify-published`.

## 1. Log in to npm

```bash
npm login
npm whoami
```

`npm login` prints a URL and waits. Open it, sign in to npmjs.com as the package owner and approve the login (with two-factor authentication if the account has it). Back in the terminal it says `Logged in on https://registry.npmjs.org/`. `npm whoami` must then print the npm username. In a Claude Code session, type both with a leading `!` (`! npm login`) so they run in the session.

The login is stored in `~/.npmrc`. A login made earlier can stop working (expired or revoked token): `npm whoami` then fails with `401 Unauthorized`, and the fix is `npm login` again. `npm version` refuses to start while `npm whoami` fails, so a version is never tagged that cannot be published.

## 2. Changelog and README

- `CHANGELOG.md`: the new entry goes at the top under a heading that is exactly the version about to be released, e.g. `## 0.7.0`. Not "Unreleased". New API goes under `### API additions` in that entry, one name per backticked item.
- `README.md`: every name listed under `### API additions` must appear in it (method table or pipeline section), and the pipeline text must match what the code does.

The version number follows semver: `patch` (0.6.1 → 0.6.2) for fixes with no API change, `minor` (0.6.1 → 0.7.0) for anything that adds API or changes behaviour a caller can see, `major` for removals.

## 3. Commit and push everything

`git status` must show nothing, on `master`, and `git push` must be done: `npm version` refuses a dirty tree or a master that differs from GitHub's.

## 4. `npm version`

```bash
npm version minor      # or patch / major
```

Never edit the version in `package.json` by hand. What happens:

1. `preversion` runs `scripts/release-check.mjs`, which fails the whole command (nothing committed, tagged or pushed) unless: you are logged in to npm; the tree is clean on master and matches origin; `CHANGELOG.md` starts with `## <new version>`; every API addition is in the README; `dist/` deleted and rebuilt from scratch (WASM and TypeScript) passes `npm test`; and the package holds exactly the expected 20 files (so a stale file like 0.6.0's `meshfix-core.cjs` cannot ship).
2. npm writes the version to `package.json` and `package-lock.json`, commits it as `<version>` and tags it `v<version>`.
3. `postversion` pushes the commit and the tag.

If it fails, fix what it names and run it again. If it fails after the commit (only the push can), run `git push && git push --tags`.

Do not delete or rebuild `dist/` after this step: it is the build that gets published.

## 5. CI

The push starts the CI workflow on the release commit. Wait for it to finish green: https://github.com/anthonygreco/meshfix-wasm/actions. `npm publish` refuses while it is running or if it failed.

## 6. `npm publish`

```bash
npm publish
```

Not `--ignore-scripts`: that would skip the guard. `prepublishOnly` runs `scripts/publish-guard.mjs`, which refuses unless HEAD is the tag `v<version>` with a clean tree, the tag is on GitHub, CI passed on that commit, `dist/` is present, and this version is not already on npm. It does not rebuild.

Run it in a real terminal (VS Code: Terminal → New Terminal, then `cd /home/node/repos/meshfix-wasm && npm publish`), not with `!` in a Claude Code session. The account has two-factor authentication, so npm stops before uploading and prints `Authenticate your account at:` with a link; open it, approve, and the upload goes through. npm only does that in a real terminal: under `!` it stops at once with `EOTP`. On 2026-12-03 codes from the authenticator app (`--otp=`) were rejected twice; the browser link worked.

After approval npm may answer `409 Conflict ... Cannot publish over previously staged version`. That is not a failure: npm accepted the upload and holds the version for a few minutes while it checks it (for 0.7.0, about two minutes), during which `npm view <pkg>@<version>` says 404. Do not publish again and do not bump the version. Wait a few minutes, then run step 7. If it is still missing after ten minutes, `npx npm@latest stage list` shows whether it is waiting for approval (`npx npm@latest stage approve <id>`, or the Staged Packages tab on npmjs.com).

## 7. Check what was published

```bash
npm run verify-published
```

It checks that npm serves the new version as `latest`, that every file in the published `dist/` is byte-identical to the local `dist/`, and that the published engine loads, repairs, exports and reloads a mesh.
