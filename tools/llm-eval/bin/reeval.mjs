// Re-run the evaluator on every saved final repo to refresh hidden pass/fail counts (accepted flags are cross-checked, not changed).
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
const LAB = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const T = (process.env.LLM_EVAL_RUNS ?? process.env.HOME + "/.pi/llm-eval") + "/trials";
for (const d of fs.readdirSync(T)) {
  const f = `${T}/${d}/result.json`;
  if (!fs.existsSync(f)) continue;
  const r = JSON.parse(fs.readFileSync(f));
  if (r.status !== "done") continue;
  const att = fs
    .readdirSync(`${T}/${d}`)
    .filter((x) => x.startsWith("attempt-"))
    .sort()
    .pop();
  const repo = `${T}/${d}/${att}/final-repo`;
  if (!fs.existsSync(repo)) continue;
  const last = r.phases.length - 1;
  const ph = r.phases[last];
  if (!ph || ph.skipped) continue;
  const o = spawnSync("node", [`${LAB}/bin/evaluate.mjs`, r.task, repo, String(ph.ph)], { encoding: "utf8" });
  let ev;
  try {
    ev = JSON.parse(o.stdout);
  } catch {
    continue;
  }
  const agree = ev.accepted === !!ph.eval?.accepted;
  ph.eval.hidden = ev.hidden;
  ph.reeval = { agree, at: new Date().toISOString() };
  if (!agree) console.log("DISAGREE", d, "was", ph.eval.accepted, "now", ev.accepted);
  fs.writeFileSync(f, JSON.stringify(r, null, 1));
}
console.log("reeval done");
