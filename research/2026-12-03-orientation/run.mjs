// Runs child.mjs (this folder) over a list of files in parallel, one process per file with a timeout.
// usage: node run.mjs <engine dir> <list file> <out.jsonl> [jobs=12] [timeout s=600]
// The list holds one path per line, relative to research/data or absolute.
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync, appendFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.resolve(HERE, "../data");
const [engine, list, outPath, jobs = "12", timeout = "600"] = process.argv.slice(2);
const files = readFileSync(list, "utf8").split("\n").map(s => s.trim()).filter(Boolean);
const done = new Set(existsSync(outPath) ? readFileSync(outPath, "utf8").trim().split("\n").filter(Boolean).map(l => JSON.parse(l).file) : []);
const todo = files.filter(f => !done.has(f));
let next = 0, finished = 0;

function runOne(rel) {
  return new Promise(resolve => {
    const abs = path.isAbsolute(rel) ? rel : path.join(DATA, rel);
    const child = spawn(process.execPath, ["--max-old-space-size=4096", path.join(HERE, "child.mjs"), abs],
      { env: { ...process.env, CORE: path.resolve(engine) } });
    let out = "", err = "";
    child.stdout.on("data", d => out += d);
    child.stderr.on("data", d => err += d);
    const t = setTimeout(() => child.kill("SIGKILL"), Number(timeout) * 1000);
    child.on("close", code => {
      clearTimeout(t);
      let rec;
      try { rec = JSON.parse(out.trim().split("\n").pop()); rec.file = rel; }
      catch { rec = { file: rel, crashed: true, code, err: err.slice(-2000) }; }
      appendFileSync(outPath, JSON.stringify(rec) + "\n");
      if (++finished % 25 === 0) console.error(`${finished}/${todo.length}`);
      resolve();
    });
  });
}
async function worker() { while (next < todo.length) await runOne(todo[next++]); }
await Promise.all(Array.from({ length: Number(jobs) }, worker));
console.error(`done: ${finished} run, ${done.size} already present`);
