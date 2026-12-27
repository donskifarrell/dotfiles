# llm-eval: re-test local coding models for Pi hand-off

Purpose: compare a new GGUF against the incumbent (Glimmer-30B IQ3_S, see `results/2026-12-27/SUMMARY.md`).
Inference runs on the host through `llm-bench` (the jail has no GPU). Pi workers run in the jail.

## Layout
- `bin/runner.mjs`: `run | resume | status | stop | report`. Lock, 15 s checkpoints, heartbeat, deadline. Run data goes to `~/.pi/llm-eval/` (`LLM_EVAL_RUNS` overrides).
- `bin/smoke.mjs <config>`: server API checks, Pi edit round trip, fail-closed check.
- `bin/evaluate.mjs`, `bin/reeval.mjs`, `bin/selfcheck.sh`: hidden-test evaluator. `selfcheck.sh` must show starters fail and references pass.
- `bin/srv.sh`, `bin/matrix.sh`, `bin/longprompt.sh`: start a server (port 18101) and probe 128k fit and speed.
- `bin/bench/`: `llama-bench` matrix (`driver.sh`), server test (`server.sh`), table (`sum.sh`).
- `bin/repro.sh`: one fresh Pi trial (t3-loader) on the incumbent. Expected: accepted in about 4 min.
- `tasks/`: t1-t6 fixtures. `start/` is what the worker sees. `hidden/` and `ref/` must never be exposed to a worker. `meta.json` lists phases.
- `plan.json`: template. Edit the `NEW` config. `plan-repro.json`, `power.json` (electricity inputs), `profile-router/models.json` (Pi profile for the router).
- `results/<date>/`: minimal kept results: `SUMMARY.md`, `results.md`, `cost.md`, `DECISIONS.md`, `plan.json`, `trials.jsonl` (one line per trial), `matrix.jsonl` (128k placement), `llama-bench.jsonl`, `smoke-*.json`, `perplexity.txt`.

## Re-test steps
1. Stop the service: `systemctl is-active llama-cpp` must say `inactive`.
2. Edit `plan.json` (`NEW`: file, ctx, kv, thinking, sampling). Check llama.cpp placement first: `bin/srv.sh start vulkan <file> 131072 f16 -lv 4`, then read the `common_params_fit_impl` lines in the newest `~/.pi/llm-bench/*-vulkan-server.err`. Stop it with `bin/srv.sh stop`.
3. `node bin/smoke.mjs NEW` must print `SMOKE PASS`.
4. `mkdir -p ~/.pi/llm-eval && date -u -d '+8 hours' +%FT%TZ > ~/.pi/llm-eval/DEADLINE_UTC`, then `node bin/runner.mjs run` (keep it attached; `resume` after a stop). `status` shows heartbeat and progress. The last 20 min before the deadline start no new job.
5. `node bin/runner.mjs report`, then compare `~/.pi/llm-eval/results.md` with `results/2026-12-27/results.md`. Copy the new minimal set to `results/<date>/`.
6. Delete `~/.pi/llm-eval/trials`, `~/.pi/llm-bench/*` and `/tmp/labwork` when done.

## Known limits
- Node 24 only in the jail: tasks are JS/TS, not Go.
- Tasks t1-t4 are easy (a good model passes all): use t5/t6 and extra rounds to separate models. Add harder tasks under `tasks/` (copy a task dir, add it to `meta.json`, extend `selfcheck.sh`).
- Digests of GGUFs and wall power are not measured by the kit.
- Evaluator fixes seen: hidden tests must only test behaviour that the brief states. Re-run `selfcheck.sh` after any edit.
