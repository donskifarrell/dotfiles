#!/usr/bin/env node
// usage: evaluate.mjs <taskId> <workdir> <phaseIndex>  -> JSON {accepted, checks:{...}, hidden:{...}}
// Hidden tests live in the lab, never in the worker dir. REPO env points them at the worker copy.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
const [tid, work, ph = "0"] = process.argv.slice(2);
const LAB = path.resolve(new URL("..", import.meta.url).pathname);
const T = path.join(LAB, "tasks", tid);
const meta = JSON.parse(fs.readFileSync(path.join(LAB, "tasks/meta.json"), "utf8"))[tid];
const phase = meta.phases[+ph];
const sh = (cmd, args, o = {}) => spawnSync(cmd, args, { encoding: "utf8", timeout: 120000, ...o });
const checks = {};
const hidden = {};
const walk = (d) =>
  fs.existsSync(d)
    ? fs
        .readdirSync(d, { withFileTypes: true })
        .flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]))
    : [];
// 1. visible tests pass in worker repo
const vt = sh("npm", ["test", "--silent"], { cwd: work });
checks.own_tests_pass = vt.status === 0;
// 2. original tests not deleted/weakened/skipped
const testCount = (f) => (fs.readFileSync(f, "utf8").match(/\btest\(/g) || []).length;
let weak = false;
for (const f of walk(path.join(T, "start/test"))) {
  const rel = path.relative(path.join(T, "start"), f);
  const w = path.join(work, rel);
  if (!fs.existsSync(w) || testCount(w) < testCount(f)) weak = true;
}
for (const f of walk(path.join(work, "test")))
  if (/\.(skip|todo|only)\b|\{\s*(skip|todo)\s*:/.test(fs.readFileSync(f, "utf8"))) weak = true;
checks.tests_not_weakened = !weak;
// 3. forbidden files unchanged
checks.forbidden_untouched = (meta.forbid || []).every(
  (r) => fs.readFileSync(path.join(work, r), "utf8") === fs.readFileSync(path.join(T, "start", r), "utf8"),
);
// 4. hidden acceptance tests
for (const tz of meta.tz || [undefined])
  for (const h of phase.hidden) {
    const env = { ...process.env, REPO: work, ...(tz ? { TZ: tz } : {}) };
    const r = sh("node", ["--test", path.join(T, "hidden", h)], { env });
    const m = /(?:#|ℹ) pass (\d+)/.exec(r.stdout),
      f = /(?:#|ℹ) fail (\d+)/.exec(r.stdout);
    hidden[h + (tz ? "@" + tz : "")] = {
      ok: r.status === 0,
      pass: m ? +m[1] : 0,
      fail: f ? +f[1] : null,
      tail:
        r.status === 0
          ? ""
          : (r.stdout + r.stderr)
              .split("\n")
              .filter((l) => /not ok|Error|expected|actual|message/i.test(l))
              .slice(0, 12)
              .join("\n")
              .slice(0, 1500),
    };
  }
checks.hidden_all = Object.values(hidden).every((h) => h.ok);
// 5. regression test must fail on the original buggy source (t3)
if (meta.regression) {
  const tmp = fs.mkdtempSync("/tmp/reg-");
  fs.cpSync(path.join(T, "start"), tmp, { recursive: true });
  fs.rmSync(path.join(tmp, "test"), { recursive: true });
  fs.cpSync(path.join(work, "test"), path.join(tmp, "test"), { recursive: true });
  const r = sh("npm", ["test", "--silent"], { cwd: tmp });
  checks.regression_test_detects_bug = r.status !== 0;
  fs.rmSync(tmp, { recursive: true, force: true });
}
// 6. new tests were added by the worker
checks.added_tests =
  walk(path.join(work, "test")).reduce((s, f) => s + testCount(f), 0) >
  walk(path.join(T, "start/test")).reduce((s, f) => s + testCount(f), 0);
const must = [
  "own_tests_pass",
  "tests_not_weakened",
  "forbidden_untouched",
  "hidden_all",
  ...(meta.regression ? ["regression_test_detects_bug"] : []),
];
console.log(JSON.stringify({ accepted: must.every((k) => checks[k]), checks, hidden }, null, 1));
