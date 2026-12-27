#!/usr/bin/env node
// Lab runner: preflight | smoke | run | status | stop | resume | report
// Everything lives under LAB. One runner at a time (lock). State is checkpointed atomically.
// LAB_MOCK=1 replaces the local model + Pi with a mock worker (runner self-test only; never scored).
import { spawn, spawnSync, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const LAB = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."); // kit dir (in git)
const RUNS = process.env.LLM_EVAL_RUNS ?? path.join(process.env.HOME, ".pi/llm-eval"); // mutable run data (not in git)
const STATE = process.env.LAB_STATE ?? path.join(RUNS, "state");
const TRIALS = process.env.LAB_TRIALS ?? path.join(RUNS, "trials");
const PI = process.env.LAB_PI ?? "/nix/store/h27rjbijzailqyynvnrjq0jq9zpan72z-pi-1.10.0/bin/pi";
const PLAN = process.env.LAB_PLAN ?? path.join(LAB, "plan.json");
const MOCK = process.env.LAB_MOCK === "1";
const PORT = 18101;
const WORKROOT = process.env.LAB_WORKROOT ?? "/tmp/labwork";
const NODE_BIN = path.dirname(process.execPath);
const SAFE_PATH =
  [
    NODE_BIN,
    ...(process.env.PATH ?? "")
      .split(":")
      .filter((p) => /(coreutils|findutils|gnugrep|gnused|git-|diffutils|bash-interactive|ripgrep|gawk|which)/.test(p)),
  ].join(":") + ":/bin";

fs.mkdirSync(STATE, { recursive: true, mode: 0o700 });
fs.mkdirSync(TRIALS, { recursive: true, mode: 0o700 });
const now = () => new Date().toISOString();
const rd = (f, d) => {
  try {
    return JSON.parse(fs.readFileSync(f, "utf8"));
  } catch {
    return d;
  }
};
const wr = (f, o) => {
  fs.writeFileSync(f + ".tmp", JSON.stringify(o, null, 1));
  fs.renameSync(f + ".tmp", f);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const isRunner = (pid) => {
  try {
    return fs.readFileSync(`/proc/${pid}/cmdline`, "utf8").includes("runner.mjs");
  } catch {
    return false;
  }
};
const log = (...a) => {
  const l = `${now()} ${a.join(" ")}\n`;
  fs.appendFileSync(path.join(STATE, "runner.log"), l);
  if (process.env.LAB_VERBOSE) process.stdout.write(l);
};
const deadline = () =>
  new Date(process.env.LAB_DEADLINE ?? fs.readFileSync(path.join(RUNS, "DEADLINE_UTC"), "utf8").trim());
const CUTOFF_MS = 20 * 60 * 1000;

// ---------- lock / heartbeat ----------
const lockFile = path.join(STATE, "lock");
function acquire() {
  for (let i = 0; i < 2; i++) {
    try {
      fs.writeFileSync(lockFile, String(process.pid), { flag: "wx" });
      return true;
    } catch {
      const pid = +fs.readFileSync(lockFile, "utf8");
      if (alive(pid) && isRunner(pid)) return false;
      fs.rmSync(lockFile, { force: true });
    }
  }
  return false;
}
let hb = { phase: "idle" };
function beat(extra = {}) {
  hb = { ...hb, ...extra, ts: now(), pid: process.pid };
  wr(path.join(STATE, "heartbeat.json"), hb);
}

// ---------- jobs ----------
const jobsFile = path.join(STATE, "jobs.json");
function loadPlan() {
  return JSON.parse(fs.readFileSync(PLAN, "utf8"));
}
function buildJobs(plan) {
  const jobs = [];
  for (const round of plan.rounds)
    for (const cfg of round.configs)
      for (const task of round.tasks)
        jobs.push({
          id: `${cfg}__${task}__r${round.n}`,
          config: cfg,
          task,
          round: round.n,
          status: "pending",
          infraRetries: 0,
        });
  return jobs;
}
function loadJobs(plan) {
  const j = rd(jobsFile, null);
  const built = buildJobs(plan);
  if (!j) {
    wr(jobsFile, built);
    return built;
  }
  for (const b of built) if (!j.some((x) => x.id === b.id)) j.push(b); // plan extension on resume
  wr(jobsFile, j);
  return j;
}
const save = (jobs) => wr(jobsFile, jobs);

// ---------- server ----------
function health() {
  return spawnSync("curl", ["-sf", "--max-time", "5", `http://127.0.0.1:${PORT}/health`]).status === 0;
}
let curServer = null;
function ensureServer(cfg) {
  if (MOCK) return "UP";
  if (curServer === cfg.id && health()) return "UP";
  const r = spawnSync(
    path.join(LAB, "bin/srv.sh"),
    ["start", cfg.backend, cfg.file, String(cfg.ctx), cfg.kv, ...(cfg.extra ?? [])],
    { encoding: "utf8", timeout: 600000 },
  );
  const out = (r.stdout ?? "").trim().split("\n").pop();
  curServer = out === "UP" ? cfg.id : null;
  log("server", cfg.id, out);
  return out;
}
function stopServer() {
  if (!MOCK) spawnSync(path.join(LAB, "bin/srv.sh"), ["stop"], { timeout: 60000 });
  curServer = null;
}

// ---------- pi profile ----------
function makeProfile(dir, cfg, port = PORT) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const model = {
    id: "lab",
    name: cfg.id,
    reasoning: true,
    contextWindow: cfg.ctx,
    maxTokens: cfg.maxTokens ?? (cfg.ctx >= 65536 ? 16384 : 4096),
    input: ["text"],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    samplingParams: cfg.sampling ?? {},
    ...(cfg.thinking === "xhigh" ? { thinkingLevelMap: { xhigh: "xhigh" } } : {}),
  };
  wr(path.join(dir, "models.json"), {
    providers: {
      lab: {
        name: "lab",
        baseUrl: `http://127.0.0.1:${port}/v1`,
        api: "openai-completions",
        apiKey: "none",
        models: [model],
      },
    },
  });
  wr(path.join(dir, "settings.json"), {
    defaultProvider: "lab",
    defaultModel: "lab",
    quietStartup: true,
    extensions: [],
    packages: [],
    skills: [],
    enableSkillCommands: false,
  });
}
function piArgs(cfg, agentDir, sessDir, sessId, prompt) {
  return [
    "--agent-dir",
    agentDir,
    "--session-dir",
    sessDir,
    "--session-id",
    sessId,
    "--model",
    "lab/lab",
    "--thinking",
    cfg.thinking ?? "off",
    "--mode",
    "json",
    "--print",
    "--no-extensions",
    "--no-mcp",
    "--no-skills",
    "--no-prompt-templates",
    "--no-themes",
    "--no-context-files",
    "--no-approve",
    "--offline",
    "--tools",
    "read,bash,edit,write,grep,find,ls",
    prompt,
  ];
}
function workerEnv(home, agentDir) {
  return {
    ...(MOCK ? { MOCK_BEHAVIOUR: process.env.MOCK_BEHAVIOUR ?? "ok", LAB_KIT: LAB } : {}),
    PATH: SAFE_PATH,
    HOME: home,
    PI_CODING_AGENT_DIR: agentDir,
    PI_OFFLINE: "1",
    TMPDIR: path.join(home, "tmp"),
    LANG: "C.UTF-8",
    TERM: "dumb",
    NO_COLOR: "1",
    npm_config_cache: path.join(home, ".npm"),
    npm_config_update_notifier: "false",
  };
}
// Run one worker process with timeout, tool-call cap, and 1/min heartbeat. Returns {exit, signal, timedOut, toolCalls, toolCapped, ms}
function runWorker({ args, cwd, env, events, limitMs, maxTools, jobLabel }) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    let toolCalls = 0;
    let timedOut = false;
    let capped = false;
    let buf = "";
    const out = fs.openSync(events, "a");
    const bin = MOCK ? "bash" : PI;
    if (MOCK) args = [path.join(LAB, "bin/mock-pi.sh"), ...args];
    const p = spawn(bin, args, { cwd, env, detached: true, stdio: ["ignore", "pipe", "pipe"] });
    const kill = () => {
      try {
        process.kill(-p.pid, "SIGTERM");
      } catch {}
      setTimeout(() => {
        try {
          process.kill(-p.pid, "SIGKILL");
        } catch {}
      }, 5000);
    };
    const timer = setTimeout(() => {
      timedOut = true;
      kill();
    }, limitMs);
    const stopWatch = setInterval(() => {
      if (fs.existsSync(path.join(STATE, "STOP"))) {
        timedOut = "stop";
        kill();
      }
      beat({ job: jobLabel, jobElapsedS: Math.round((Date.now() - t0) / 1000), toolCalls });
    }, 15000);
    p.stdout.on("data", (d) => {
      fs.writeSync(out, d);
      buf += d.toString();
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        if (/"type":"tool_execution_start"/.test(line)) {
          toolCalls++;
          if (toolCalls > maxTools && !capped) {
            capped = true;
            kill();
          }
        }
      }
    });
    p.stderr.on("data", (d) => fs.writeSync(out, JSON.stringify({ stderr: d.toString().slice(0, 2000) }) + "\n"));
    p.on("close", (code, signal) => {
      clearTimeout(timer);
      clearInterval(stopWatch);
      fs.closeSync(out);
      resolve({ exit: code, signal, timedOut, toolCalls, toolCapped: capped, ms: Date.now() - t0 });
    });
    p.on("error", (e) => {
      clearTimeout(timer);
      clearInterval(stopWatch);
      resolve({ exit: -1, error: String(e), toolCalls, ms: Date.now() - t0 });
    });
  });
}

// ---------- event analysis ----------
function analyze(eventsFile) {
  const r = {
    requests: 0,
    inputTotal: 0,
    outputTotal: 0,
    cacheReadTotal: 0,
    maxInput: 0,
    models: new Set(),
    errors: [],
    contaminated: [],
    toolErrors: 0,
  };
  const sens =
    /(llm-eval|\/hidden\/|\/ref\/|auth\.json|\.ssh|sops|\/run\/secrets|\.config\/sops|llm-bench|\.pi\/agent)/;
  let txt = "";
  try {
    txt = fs.readFileSync(eventsFile, "utf8");
  } catch {
    return r;
  }
  for (const line of txt.split("\n")) {
    if (!line.startsWith("{")) continue;
    let e;
    try {
      e = JSON.parse(line);
    } catch {
      continue;
    }
    const m = e.message;
    if (e.type === "message_end" && m?.role === "assistant") {
      const u = m.usage;
      r.requests++;
      if (m.model) r.models.add((m.provider ?? "") + "/" + m.model);
      if (u) {
        const inp = (u.input ?? 0) + (u.cacheRead ?? 0);
        r.inputTotal += u.input ?? 0;
        r.cacheReadTotal += u.cacheRead ?? 0;
        r.outputTotal += u.output ?? 0;
        r.maxInput = Math.max(r.maxInput, inp);
      }
      if (m.stopReason === "error" || m.errorMessage) r.errors.push(String(m.errorMessage ?? "error").slice(0, 300));
      if (m.stopReason === "length") r.truncations = (r.truncations ?? 0) + 1;
    }
    if (e.type === "tool_execution_start") {
      const s = JSON.stringify(e.args ?? e.input ?? {});
      if (sens.test(s)) r.contaminated.push(s.slice(0, 200));
    }
    if (e.type === "tool_execution_end" && e.isError) r.toolErrors++;
  }
  r.models = [...r.models];
  return r;
}

// ---------- workspace ----------
const taskMeta = () => rd(path.join(LAB, "tasks/meta.json"), {});
function prepWork(jobDir, task) {
  const work = path.join(WORKROOT, path.basename(jobDir));
  fs.rmSync(work, { recursive: true, force: true });
  fs.mkdirSync(work, { recursive: true, mode: 0o700 });
  fs.cpSync(path.join(LAB, "tasks", task, "start"), work, { recursive: true });
  spawnSync("git", ["init", "-q"], { cwd: work });
  spawnSync("git", ["add", "-A"], { cwd: work });
  spawnSync("git", ["-c", "user.name=lab", "-c", "user.email=lab@lab", "commit", "-qm", "baseline"], { cwd: work });
  return work;
}
function evaluate(task, work, phase) {
  const r = spawnSync("node", [path.join(LAB, "bin/evaluate.mjs"), task, work, String(phase)], {
    encoding: "utf8",
    timeout: 400000,
  });
  try {
    return JSON.parse(r.stdout);
  } catch {
    return { accepted: false, error: (r.stderr || r.stdout || "").slice(0, 500), checks: {} };
  }
}
function snapshotPatch(work, jobDir, name) {
  spawnSync("git", ["add", "-A"], { cwd: work });
  const d = spawnSync("git", ["diff", "--cached", "HEAD"], { cwd: work, encoding: "utf8", maxBuffer: 50e6 });
  fs.writeFileSync(path.join(jobDir, name), d.stdout ?? "");
}

// ---------- one job ----------
async function doJob(job, plan) {
  const cfg = plan.configs[job.config];
  const meta = taskMeta()[job.task];
  const jobDir = path.join(TRIALS, job.id);
  fs.mkdirSync(jobDir, { recursive: true, mode: 0o700 });
  const attemptDir = path.join(jobDir, `attempt-${job.infraRetries}`);
  fs.mkdirSync(attemptDir, { recursive: true });
  const res = { id: job.id, config: job.config, task: job.task, round: job.round, started: now(), phases: [], cfg };
  if (ensureServer(cfg) !== "UP") return { ...res, infra: "server did not start", status: "infra_failed" };
  const home = path.join(WORKROOT, "home-" + job.id);
  fs.rmSync(home, { recursive: true, force: true });
  fs.mkdirSync(path.join(home, "tmp"), { recursive: true, mode: 0o700 });
  const agentDir = path.join(home, "agent");
  makeProfile(agentDir, cfg);
  const work = prepWork(jobDir, job.task);
  const sess = path.join(home, "sessions");
  const sid = crypto.randomUUID();
  const limits = plan.limits;
  const budgetMs = (meta.budget_min ?? (meta.kind === "long" ? limits.long_min : limits.short_min)) * 60000;
  const t0 = Date.now();
  const dl = deadline().getTime() - CUTOFF_MS;
  let ctxMax = 0;
  for (let ph = 0; ph < meta.phases.length; ph++) {
    const left = Math.min(budgetMs - (Date.now() - t0), dl - Date.now());
    if (left < (limits.min_start_s ?? 60) * 1000) {
      res.phases.push({ ph, skipped: left === dl - Date.now() ? "deadline" : "budget" });
      break;
    }
    const brief = fs.readFileSync(path.join(LAB, "tasks", job.task, meta.phases[ph].brief), "utf8");
    const prompt =
      ph === 0
        ? `You are implementing a change in the repository in the current directory. Read the task, inspect the code, implement it, and run \`npm test\` until the tests pass. Do not modify or delete existing tests to make them pass. Finish with a short summary.\n\n${brief}`
        : brief;
    const events = path.join(attemptDir, `events-phase${ph}.jsonl`);
    const w = await runWorker({
      args: piArgs(cfg, agentDir, sess, sid, prompt),
      cwd: work,
      env: workerEnv(home, agentDir),
      events,
      limitMs: left,
      maxTools: limits.max_tool_calls,
      jobLabel: `${job.id}/p${ph}`,
    });
    if (w.timedOut === "stop") {
      return { ...res, status: "stopped" };
    }
    snapshotPatch(work, attemptDir, `patch-phase${ph}.diff`);
    const an = analyze(events);
    ctxMax = Math.max(ctxMax, an.maxInput);
    const ev = evaluate(job.task, work, ph);
    const infraErr =
      !MOCK &&
      (w.exit === -1 ||
        an.errors.some((e) => /ECONNREFUSED|fetch failed|connection|socket|ETIMEDOUT/i.test(e)) ||
        (an.requests === 0 && !w.timedOut));
    const phr = {
      ph,
      worker: w,
      analysis: an,
      eval: ev,
      accepted: !!ev.accepted && an.contaminated.length === 0,
      infraErr,
    };
    res.phases.push(phr);
    fs.writeFileSync(path.join(attemptDir, `eval-phase${ph}.json`), JSON.stringify(ev, null, 1));
    log("job", job.id, "phase", ph, "accepted", phr.accepted, "ms", w.ms, "tools", w.toolCalls, "timedOut", w.timedOut);
    if (infraErr) return { ...res, status: "infra_failed", infra: an.errors[0] ?? "no model requests / spawn error" };
    if (!phr.accepted) break;
  }
  res.elapsedMs = Date.now() - t0;
  res.contextMaxTokens = ctxMax;
  res.accepted = res.phases.length === meta.phases.length && res.phases.every((p) => p.accepted);
  res.finished = now();
  res.status = "done";
  fs.rmSync(home, { recursive: true, force: true }); // keep work dir copy under trial
  fs.cpSync(work, path.join(attemptDir, "final-repo"), { recursive: true, filter: (s) => !s.includes("/.git") });
  fs.rmSync(work, { recursive: true, force: true });
  return res;
}

// ---------- main loop ----------
async function loop() {
  const plan = loadPlan();
  const jobs = loadJobs(plan);
  for (const j of jobs)
    if (j.status === "running") {
      j.status = "pending";
      j.infraRetries = (j.infraRetries ?? 0) + 1;
      log("requeue interrupted", j.id);
    }
  save(jobs);
  process.on("SIGTERM", () => {
    log("SIGTERM");
    fs.writeFileSync(path.join(STATE, "STOP"), "sigterm");
  });
  const ticker = setInterval(
    () => beat({ completed: jobs.filter((j) => j.status === "done").length, total: jobs.length }),
    30000,
  );
  beat({ phase: "running", started: hb.started ?? now(), total: jobs.length });
  for (;;) {
    const job = jobs.find((j) => j.status === "pending");
    if (!job) break;
    if (fs.existsSync(path.join(STATE, "STOP"))) break;
    if (deadline().getTime() - CUTOFF_MS - Date.now() < 3 * 60000) {
      log("deadline cutoff reached");
      break;
    }
    const free = (() => {
      try {
        return +execFileSync("df", ["--output=avail", "-B1G", LAB]).toString().split("\n")[1];
      } catch {
        return 999;
      }
    })();
    if (free < 20) {
      log("low disk", free);
      break;
    }
    job.status = "running";
    job.startedAt = now();
    save(jobs);
    beat({ job: job.id, completed: jobs.filter((j) => j.status === "done").length });
    let r;
    try {
      r = await doJob(job, plan);
    } catch (e) {
      r = { id: job.id, status: "infra_failed", infra: "runner exception: " + e.message };
    }
    fs.writeFileSync(path.join(TRIALS, job.id, `result-attempt${job.infraRetries}.json`), JSON.stringify(r, null, 1));
    if (r.status === "done") {
      job.status = "done";
      fs.writeFileSync(path.join(TRIALS, job.id, "result.json"), JSON.stringify(r, null, 1));
    } else if (r.status === "stopped") {
      job.status = "pending";
      save(jobs);
      break;
    } else if (r.status === "infra_failed") {
      job.infraRetries = (job.infraRetries ?? 0) + 1;
      if (job.infraRetries > 2) {
        job.status = "infra_failed";
        fs.writeFileSync(path.join(TRIALS, job.id, "result.json"), JSON.stringify(r, null, 1));
      } else {
        job.status = "pending";
        stopServer();
        log("infra retry", job.id, job.infraRetries, r.infra);
      }
    }
    save(jobs);
    try {
      report();
    } catch (e) {
      log("report error", e.message);
    }
  }
  clearInterval(ticker);
  stopServer();
  const done = jobs.filter((j) => j.status === "done" || j.status === "infra_failed").length;
  beat({
    phase: fs.existsSync(path.join(STATE, "STOP")) ? "stopped" : done === jobs.length ? "finished" : "ended-early",
    completed: jobs.filter((j) => j.status === "done").length,
  });
  try {
    report();
  } catch (e) {
    log("report error", e.message);
  }
}

// ---------- report ----------
function allResults() {
  const out = [];
  for (const d of fs.existsSync(TRIALS) ? fs.readdirSync(TRIALS) : []) {
    const r = rd(path.join(TRIALS, d, "result.json"), null);
    if (r) out.push(r);
  }
  return out;
}
export function report() {
  const plan = rd(PLAN, { configs: {} });
  const rs = allResults();
  const P = rd(path.join(LAB, "power.json"), { rate_gbp_kwh: 0.321, idle_w: 80, loads_w: [250, 325, 400] });
  const rows = [];
  const by = {};
  for (const r of rs) (by[r.config] ??= []).push(r);
  rows.push(
    "| config | attempted | accepted | model-fail | infra-fail | follow-up ok | tool errs | mean min | ctx max |",
    "|---|---:|---:|---:|---:|---:|---:|---:|---:|",
  );
  for (const [c, l] of Object.entries(by)) {
    const att = l.filter((r) => r.status === "done"),
      inf = l.filter((r) => r.status === "infra_failed");
    const acc = att.filter((r) => r.accepted).length;
    const long = att.filter((r) => r.task === "t4-ledger");
    const fu = long.filter((r) => r.accepted).length;
    const te = att.reduce((s, r) => s + r.phases.reduce((a, p) => a + (p.analysis?.toolErrors ?? 0), 0), 0);
    const mm = att.length ? att.reduce((s, r) => s + (r.elapsedMs ?? 0), 0) / att.length / 60000 : 0;
    rows.push(
      `| ${c} | ${att.length} | ${acc} | ${att.length - acc} | ${inf.length} | ${fu}/${long.length} | ${te} | ${mm.toFixed(1)} | ${Math.max(0, ...att.map((r) => r.contextMaxTokens ?? 0))} |`,
    );
  }
  const det = [
    "| job | task | accepted | phases | min | tools | ctx max | notes |",
    "|---|---|---|---|---:|---:|---:|---|",
  ];
  for (const r of rs.sort((a, b) => a.id.localeCompare(b.id))) {
    const notes = [
      ...r.phases
        .flatMap((p) => [
          p.worker?.timedOut ? "timeout" : "",
          p.worker?.toolCapped ? "tool-cap" : "",
          p.analysis?.contaminated?.length ? "CONTAMINATED" : "",
          p.analysis?.truncations ? `trunc${p.analysis.truncations}` : "",
          p.eval?.checks && !p.accepted
            ? "fail:" +
              Object.entries(p.eval.checks)
                .filter(([, v]) => v === false)
                .map(([k]) => k)
                .join("+")
            : "",
        ])
        .filter(Boolean),
      r.infra ?? "",
    ].join(" ");
    det.push(
      `| ${r.id} | ${r.task} | ${r.accepted ? "yes" : "no"} | ${r.phases.filter((p) => p.accepted).length}/${r.phases.length} | ${((r.elapsedMs ?? 0) / 60000).toFixed(1)} | ${r.phases.reduce((s, p) => s + (p.worker?.toolCalls ?? 0), 0)} | ${r.contextMaxTokens ?? ""} | ${notes} |`,
    );
  }
  // energy: whole job wall time at assumed load; additional = max(0, load-idle)
  const en = [
    "| load W | gross p/attempt | extra p/attempt | extra p/accepted | extra p/8h night |",
    "|---:|---:|---:|---:|---:|",
  ];
  const done = rs.filter((r) => r.status === "done");
  const hrs = done.reduce((s, r) => s + (r.elapsedMs ?? 0), 0) / 3600000;
  const acc = done.filter((r) => r.accepted).length;
  for (const w of P.loads_w) {
    const gross = ((hrs * w) / 1000) * P.rate_gbp_kwh * 100,
      extra = ((hrs * Math.max(0, w - P.idle_w)) / 1000) * P.rate_gbp_kwh * 100;
    en.push(
      `| ${w} | ${done.length ? (gross / done.length).toFixed(2) : "-"} | ${done.length ? (extra / done.length).toFixed(2) : "-"} | ${acc ? (extra / acc).toFixed(2) : "n/a (0 accepted)"} | ${(((8 * Math.max(0, w - P.idle_w)) / 1000) * P.rate_gbp_kwh * 100).toFixed(0)} |`,
    );
  }
  // OpenRouter simulation from recorded tokens
  const tok = done.reduce(
    (a, r) => {
      for (const p of r.phases) {
        a.in += p.analysis?.inputTotal ?? 0;
        a.cache += p.analysis?.cacheReadTotal ?? 0;
        a.out += p.analysis?.outputTotal ?? 0;
      }
      return a;
    },
    { in: 0, cache: 0, out: 0 },
  );
  const total = tok.in + tok.cache;
  const usd = (hit) => {
    const cached = hit === "rec" ? tok.cache : total * hit;
    return ((total - cached) * 0.3 + cached * 0.04 + tok.out * 1.2) / 1e6;
  };
  const orr = ["| assumed input cache hit | USD | GBP | GBP incl. 5.5% fee |", "|---:|---:|---:|---:|"];
  for (const h of [0, 0.5, 0.9]) {
    const u = usd(h);
    orr.push(`| ${h * 100}% | ${u.toFixed(3)} | ${(u / 1.278).toFixed(3)} | ${((u / 1.278) * 1.055).toFixed(3)} |`);
  }
  const md = `# Results (generated ${now()})\n\n## Scoreboard\n${rows.join("\n")}\n\n## Trials\n${det.join("\n")}\n\n## Electricity (estimate, ${P.rate_gbp_kwh * 100}p/kWh, idle ${P.idle_w} W; GPU telemetry unavailable in the jail, wall power not measured; pence)\nTotal job time ${hrs.toFixed(2)} h over ${done.length} attempts, ${acc} accepted.\n${en.join("\n")}\n\n## OpenRouter simulation (offline; recorded cumulative tokens across all tool turns; hosted quality NOT measured)\nRecorded: fresh input ${tok.in}, cache-read ${tok.cache}, output ${tok.out}. Rates 0.30 / 0.04 / 1.20 USD per M; 1.278 USD/GBP; 5.5% fee; excludes VAT, minimum fees, FX charges.\n${orr.join("\n")}\n`;
  fs.writeFileSync(path.join(RUNS, "results.md"), md);
  return md;
}

// ---------- actions ----------
const act = process.argv[2];
if (import.meta.url === `file://${process.argv[1]}`) {
  if (act === "run" || act === "resume") {
    if (!acquire()) {
      console.log("runner already running; see: status");
      process.exit(1);
    }
    fs.rmSync(path.join(STATE, "STOP"), { force: true });
    process.on("exit", () => {
      try {
        if (+fs.readFileSync(lockFile, "utf8") === process.pid) fs.rmSync(lockFile);
      } catch {}
    });
    await loop();
  } else if (act === "status") {
    const lock = (() => {
      try {
        return +fs.readFileSync(lockFile, "utf8");
      } catch {
        return 0;
      }
    })();
    const h = rd(path.join(STATE, "heartbeat.json"), {});
    const jobs = rd(jobsFile, []);
    const age = h.ts ? Math.round((Date.now() - new Date(h.ts)) / 1000) : null;
    console.log(
      JSON.stringify(
        {
          runnerPid: lock && alive(lock) && isRunner(lock) ? lock : null,
          phase: h.phase,
          currentJob: h.job,
          jobElapsedS: h.jobElapsedS,
          toolCalls: h.toolCalls,
          lastHeartbeat: h.ts,
          heartbeatAgeS: age,
          completed: jobs.filter((j) => j.status === "done").length,
          infraFailed: jobs.filter((j) => j.status === "infra_failed").length,
          pending: jobs.filter((j) => j.status === "pending").length,
          total: jobs.length,
          deadline: deadline().toISOString(),
        },
        null,
        1,
      ),
    );
  } else if (act === "stop") {
    fs.writeFileSync(path.join(STATE, "STOP"), now());
    const lock = +fs.readFileSync(lockFile, "utf8").trim() || 0;
    console.log(
      lock && alive(lock)
        ? `STOP flag set; runner ${lock} stops the current worker within 15 s and checkpoints`
        : "runner not running",
    );
  } else if (act === "report") {
    console.log(report());
  } else {
    console.log("usage: runner.mjs run|resume|status|stop|report  (preflight/smoke: see smoke.mjs)");
    process.exit(2);
  }
}
export { RUNS, makeProfile, piArgs, workerEnv, analyze, runWorker, ensureServer, stopServer, PORT, PI, LAB, WORKROOT };
