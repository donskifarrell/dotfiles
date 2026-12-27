#!/usr/bin/env bash
# usage: cell.sh <backend> <tool> args...   -> runs on host, waits max 1800 s, prints the exit code
b=$1; t=$2; shift 2
hc rm bench >/dev/null 2>&1
hc run --bg --name bench -- llm-bench "$b" "$t" "$@" >/dev/null || { echo "START FAIL"; exit 90; }
for _ in $(seq 1 10); do
  r=$(hc wait bench --timeout 180 2>&1)
  echo "$r" | grep -q '"ended":true' && break
done
if ! echo "$r" | grep -q '"ended":true'; then hc kill bench >/dev/null 2>&1; echo "TIMEOUT"; exit 124; fi
echo "$r" | jq -r '"exit=\(.exit_code)"'
