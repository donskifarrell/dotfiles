#!/usr/bin/env bash
# Evaluator sanity: every starter must fail the hidden tests; every reference solution must pass.
L=$(cd "$(dirname "$0")/.." && pwd); cd "$L/tasks" || exit 1
for t in t1-importer t2-cashflow t3-loader t4-ledger t5-policy; do
  for mode in start ref; do
    for ph in 0 1; do
      [ "$t" != t4-ledger ] && [ "$ph" = 1 ] && continue
      w=$(mktemp -d /tmp/sc-XXXX); cp -r "$t/start/." "$w/"
      if [ "$mode" = ref ]; then
        if [ "$t" = t4-ledger ]; then cp -r "$t/ref/phase$((ph+1))/src/." "$w/src/"; else cp -r "$t/ref/src/." "$w/src/"; fi
        # t3 also needs a regression test in the worker repo
        if [ "$t" = t3-loader ]; then cp "$t/hidden/t3.test.mjs" "$w/test/ref-regression.test.js"; sed -i -E "s#process\.env\.REPO \+ ['\"]/src/loader\.js['\"]#'../src/loader.js'#" "$w/test/ref-regression.test.js"; fi
      fi
      echo "$t $mode phase$ph: $(node "$L/bin/evaluate.mjs" "$t" "$w" "$ph" | jq -c '{accepted,checks:.checks|with_entries(select(.value==false))|keys}')"
      rm -rf "$w"
    done
  done
done
# t6: one final reference solution must pass every phase; the starter must fail
for mode in start ref; do
  w=$(mktemp -d /tmp/sc-XXXX); cp -r t6-ledger-long/start/. "$w/"
  [ "$mode" = ref ] && cp -r t6-ledger-long/ref/src/. "$w/src/"
  for ph in 0 1 2 3 4; do echo "t6-ledger-long $mode phase$ph: $(node "$L/bin/evaluate.mjs" t6-ledger-long "$w" "$ph" | jq -c '{accepted}')"; done
  rm -rf "$w"
done
