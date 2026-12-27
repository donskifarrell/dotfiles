#!/usr/bin/env bash
# One fresh Pi coding trial (t3-loader) on the incumbent config, in a throw-away state dir.
# Expected: "accepted": true in about 4 min. Needs: node, hc, llm-bench (host), llama-cpp.service stopped.
set -eu
L=$(cd "$(dirname "$0")/.." && pwd)
R=/tmp/llm-eval-repro; rm -rf "$R"; mkdir -p "$R"
LAB_DEADLINE=$(date -u -d '+2 hours' +%FT%TZ)
export LAB_STATE=$R/state LAB_TRIALS=$R/trials LAB_WORKROOT=$R/work LAB_PLAN=$L/plan-repro.json LAB_VERBOSE=1 LAB_DEADLINE
node "$L/bin/runner.mjs" run
jq '{id, accepted, minutes: (.elapsedMs/60000|floor), ctxMax: .contextMaxTokens, checks: .phases[0].eval.checks}' "$R"/trials/*/result.json
