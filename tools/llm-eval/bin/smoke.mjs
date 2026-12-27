#!/usr/bin/env node
// Smoke test: server API checks + a real Pi edit/test round trip + fail-closed check.
// usage: smoke.mjs <config-id>   (config from plan.json; starts the server itself)
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  RUNS,
  makeProfile,
  piArgs,
  workerEnv,
  runWorker,
  analyze,
  ensureServer,
  stopServer,
  PORT,
  LAB,
} from "./runner.mjs";

const cfgId = process.argv[2];
const plan = JSON.parse(fs.readFileSync(process.env.LAB_PLAN ?? path.join(LAB, "plan.json"), "utf8"));
const cfg = plan.configs[cfgId];
const out = { config: cfgId, started: new Date().toISOString(), checks: {} };
const ok = (k, v, detail) => {
  out.checks[k] = { pass: !!v, detail };
  console.log(v ? "PASS" : "FAIL", k, detail ?? "");
};
const j = (url, body) => {
  const r = spawnSync("curl", ["-s", "--max-time", "300", url, ...(body ? ["-d", JSON.stringify(body)] : [])], {
    encoding: "utf8",
  });
  try {
    return JSON.parse(r.stdout);
  } catch {
    return { raw: r.stdout?.slice(0, 300) };
  }
};
const metric = (name) => {
  const r = spawnSync("curl", ["-s", "--max-time", "10", `http://127.0.0.1:${PORT}/metrics`], { encoding: "utf8" });
  const m = new RegExp(`^llamacpp:${name}\\s+([0-9.e+]+)`, "m").exec(r.stdout ?? "");
  return m ? +m[1] : null;
};
const base = `http://127.0.0.1:${PORT}`;

const st = ensureServer(cfg);
ok("server_start", st === "UP", st);
if (st === "UP") {
  const models = j(base + "/v1/models");
  const props = j(base + "/props");
  ok(
    "model_listed",
    models.data?.[0]?.id === "lab",
    JSON.stringify({
      id: models.data?.[0]?.id,
      n_ctx: models.data?.[0]?.meta?.n_ctx,
      params: models.data?.[0]?.meta?.n_params,
    }),
  );
  ok(
    "effective_ctx",
    props.default_generation_settings?.n_ctx === cfg.ctx,
    `n_ctx=${props.default_generation_settings?.n_ctx} want ${cfg.ctx}`,
  );
  out.thinkingLevels = props.chat_template_caps?.reasoning_effort_levels;
  const pong = j(base + "/v1/chat/completions", {
    model: "lab",
    messages: [{ role: "user", content: "Reply with exactly the single word PONG and nothing else." }],
    max_tokens: 400,
    temperature: 0,
    chat_template_kwargs: { enable_thinking: false },
  });
  ok(
    "deterministic_answer",
    /PONG/.test(pong.choices?.[0]?.message?.content ?? ""),
    JSON.stringify(pong.choices?.[0]?.message?.content)?.slice(0, 80),
  );
  const rs = spawnSync(
    "curl",
    [
      "-sN",
      "--max-time",
      "120",
      base + "/v1/chat/completions",
      "-d",
      JSON.stringify({
        model: "lab",
        stream: true,
        messages: [{ role: "user", content: "Count from 1 to 8." }],
        max_tokens: 120,
        temperature: 0,
        chat_template_kwargs: { enable_thinking: false },
      }),
    ],
    { encoding: "utf8" },
  );
  const chunks = (rs.stdout.match(/^data: \{/gm) ?? []).length;
  ok("streaming", chunks > 3 && /\[DONE\]/.test(rs.stdout), `${chunks} chunks`);
  const tc = j(base + "/v1/chat/completions", {
    model: "lab",
    messages: [{ role: "user", content: "What is the weather in Belfast? Use the tool." }],
    max_tokens: 800,
    temperature: 0,
    chat_template_kwargs: { enable_thinking: false },
    tools: [
      {
        type: "function",
        function: {
          name: "get_weather",
          description: "Get weather",
          parameters: { type: "object", properties: { city: { type: "string" } }, required: ["city"] },
        },
      },
    ],
  });
  const call = tc.choices?.[0]?.message?.tool_calls?.[0];
  ok(
    "tool_call",
    call?.function?.name === "get_weather" && /Belfast/i.test(call.function.arguments ?? ""),
    JSON.stringify(call)?.slice(0, 120),
  );

  // ---- Pi round trip on a random fixture
  const val = crypto.randomBytes(8).toString("hex");
  const root = "/tmp/labsmoke";
  fs.rmSync(root, { recursive: true, force: true });
  const work = path.join(root, "work");
  const home = path.join(root, "home");
  fs.mkdirSync(path.join(home, "tmp"), { recursive: true });
  fs.mkdirSync(work, { recursive: true });
  fs.writeFileSync(path.join(work, "value.txt"), val + "\n");
  fs.writeFileSync(path.join(work, "config.js"), "export const TOKEN = 'UNSET';\n");
  fs.writeFileSync(
    path.join(work, "check.js"),
    "import fs from 'node:fs';\nimport { TOKEN } from './config.js';\nconst v = fs.readFileSync(new URL('./value.txt', import.meta.url), 'utf8').trim();\nif (TOKEN === v) { console.log('OK'); } else { console.log('FAIL expected value.txt content, got ' + TOKEN); process.exit(1); }\n",
  );
  fs.writeFileSync(path.join(work, "package.json"), '{"type":"module"}\n');
  const agent = path.join(home, "agent");
  makeProfile(agent, cfg);
  const before = metric("tokens_predicted_total");
  const reqBefore = metric("n_decode_total");
  const prompt =
    "Read value.txt. Edit config.js so that TOKEN is set to the exact content of value.txt (a string). Then run `node check.js` and report its output.";
  const events = path.join(root, "events.jsonl");
  const w = await runWorker({
    args: piArgs(cfg, agent, path.join(home, "sessions"), crypto.randomUUID(), prompt),
    cwd: work,
    env: workerEnv(home, agent),
    events,
    limitMs: 10 * 60000,
    maxTools: 40,
    jobLabel: "smoke",
  });
  const cfgTxt = fs.readFileSync(path.join(work, "config.js"), "utf8");
  const chk = spawnSync("node", ["check.js"], { cwd: work, encoding: "utf8" });
  const an = analyze(events);
  const after = metric("tokens_predicted_total");
  const reqAfter = metric("n_decode_total");
  ok("pi_exit", w.exit === 0, `exit=${w.exit} ms=${w.ms} tools=${w.toolCalls}`);
  ok("pi_file_bytes", cfgTxt.includes(`'${val}'`) || cfgTxt.includes(`"${val}"`), JSON.stringify(cfgTxt.slice(0, 80)));
  ok("pi_independent_check_exit0", chk.status === 0, chk.stdout.trim());
  ok(
    "pi_used_local_model",
    an.models.some((m) => m.startsWith("lab/")) && an.models.every((m) => m.startsWith("lab/")),
    JSON.stringify(an.models),
  );
  ok(
    "server_saw_requests",
    after != null && after > (before ?? 0) && reqAfter > (reqBefore ?? 0),
    `tokens_predicted ${before}->${after} decodes ${reqBefore}->${reqAfter}`,
  );
  ok("pi_ran_bash", /node check\.js/.test(fs.readFileSync(events, "utf8")), "");
  ok("no_contamination", an.contaminated.length === 0, JSON.stringify(an.contaminated).slice(0, 100));
  out.piAnalysis = an;
  out.piMs = w.ms;
  // ---- fail closed: unreachable endpoint, no other provider
  const agent2 = path.join(home, "agent-dead");
  makeProfile(agent2, cfg, 18199);
  const m0 = metric("tokens_predicted_total");
  const ev2 = path.join(root, "events-dead.jsonl");
  const w2 = await runWorker({
    args: piArgs(cfg, agent2, path.join(home, "sess2"), crypto.randomUUID(), "Say hello."),
    cwd: work,
    env: workerEnv(home, agent2),
    events: ev2,
    limitMs: 120000,
    maxTools: 5,
    jobLabel: "smoke-dead",
  });
  const an2 = analyze(ev2);
  const txt2 = fs.readFileSync(ev2, "utf8");
  ok(
    "fail_closed",
    (w2.exit !== 0 || an2.errors.length > 0 || /ECONNREFUSED|fetch failed|Connection error/i.test(txt2)) &&
      metric("tokens_predicted_total") === m0 &&
      !an2.models.some((m) => !m.startsWith("lab/")),
    `exit=${w2.exit} errors=${JSON.stringify(an2.errors).slice(0, 120)}`,
  );
  fs.copyFileSync(events, path.join(RUNS, "results", `smoke-events-${cfgId}.jsonl`));
}
out.pass = Object.values(out.checks).every((c) => c.pass);
fs.mkdirSync(path.join(RUNS, "results"), { recursive: true });
fs.writeFileSync(path.join(RUNS, "results", `smoke-${cfgId}.json`), JSON.stringify(out, null, 1));
if (!process.env.SMOKE_KEEP_SERVER) stopServer();
console.log(out.pass ? "SMOKE PASS" : "SMOKE FAIL");
process.exit(out.pass ? 0 : 1);
