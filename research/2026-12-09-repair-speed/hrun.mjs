// Times the site Auto Repair path and hashes and measures the exported files (hchild.mjs) on every file of a list, one process per file.
// usage: node hrun.mjs <engine dir> <list> <out.jsonl> [jobs=5] [timeout s=300]
// The list holds one path per line, relative to research/data or absolute. A killed run is recorded
// with timeout:true and the step it was in.
import { spawn } from "node:child_process";
import { readFileSync, appendFileSync, existsSync } from "node:fs";
import path from "node:path";
const HERE = path.dirname(new URL(import.meta.url).pathname);
const DATA = path.resolve(HERE, "../data");
const [engine, list, outPath, jobs = "5", timeout = "300"] = process.argv.slice(2);
const files = readFileSync(list, "utf8").split("\n").map(s => s.trim()).filter(Boolean);
const done = new Set(existsSync(outPath) ? readFileSync(outPath, "utf8").trim().split("\n").filter(Boolean).map(l => JSON.parse(l).file) : []);
const todo = files.filter(f => !done.has(f));
let next = 0;
const runOne = rel => new Promise(resolve => {
  const abs = path.isAbsolute(rel) ? rel : path.join(DATA, rel);
  const child = spawn(process.execPath, ["--max-old-space-size=4096", path.join(HERE, "hchild.mjs"), abs], { env: { ...process.env, CORE: path.resolve(engine) } });
  let out = "", err = "", killed = false;
  child.stdout.on("data", d => out += d); child.stderr.on("data", d => err += d);
  const t = setTimeout(() => { killed = true; child.kill("SIGKILL"); }, Number(timeout) * 1000);
  child.on("close", code => {
    clearTimeout(t);
    let rec; try { rec = JSON.parse(out.trim().split("\n").pop()); } catch { rec = {}; }
    rec.file = rel; if (killed) rec.timeout = true; else if (rec.step !== "done") { rec.crashed = true; rec.err = err.slice(-500); }
    appendFileSync(outPath, JSON.stringify(rec) + "\n"); resolve();
  });
});
const worker = async () => { while (next < todo.length) await runOne(todo[next++]); };
await Promise.all(Array.from({ length: Number(jobs) }, worker));
