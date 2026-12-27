#!/usr/bin/env bash
# Summarise all llama-bench .out jsonl files written by llm-bench.
cd ~/.pi/llm-bench || exit 1
for f in *-bench.out; do
  jq -r --arg f "${f%.out}" 'select(.avg_ts) | [$f[0:15], .backends, (.model_filename|split("/")[-1]|.[0:30]), "ncmoe="+(.n_cpu_moe|tostring), "ngl="+(.n_gpu_layers|tostring), "fit="+(.fit_target|tostring), (if .n_gen>0 then "tg128" else "pp512" end), "d="+(.n_depth|tostring), (.avg_ts*100|round/100|tostring), ("sd%="+((.stddev_ts/.avg_ts*1000|round/10)|tostring))] | @tsv' "$f"
done
