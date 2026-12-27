#!/usr/bin/env bash
# llama-bench matrix per backend (BACKENDS="vulkan rocm" by default). Edit MOD for a new model.
# Raw output: ~/.pi/llm-bench (host llm-bench); log: $W/driver.log; summary: sum.sh.
# Note: -ncmoe sweeps only matter for MoE models (qwen); dense models give identical rows.
D=$(cd "$(dirname "$0")" && pwd)
W=${LLM_EVAL_RUNS:-$HOME/.pi/llm-eval}/bench; mkdir -p "$W"
M=/var/lib/llm/models; OUT=$HOME/.pi/llm-bench
LOG=$W/driver.log; : >> "$LOG"
declare -A DEV=([vulkan]=Vulkan0 [rocm]=ROCm0)
declare -A MOD=([llama]=Meta-Llama-3.1-8B-Instruct-Q4_K_M [qwen]=Qwen3.6-35B-A3B-UD-Q4_K_M [iq3]=Muse-Glimmer-1.5-30B-GSQ-RCO-IQ3_S [q4k]=Muse-Glimmer-1.5-30B-INT4-Q4_K)
COMMON=(-fa 1 -p 512 -n 128 -o jsonl)
last=""
newest() { find "$OUT" -name "*-$1-bench.out" -printf '%T@ %p\n' | sort -n | tail -1 | cut -d' ' -f2-; }
# cell label backend model_key repetitions depth [extra args...]
cell() {
  local label=$1 b=$2 mk=$3 r=$4 d=$5; shift 5
  for try in 1 2; do
    "$D/cell.sh" "$b" bench -dev "${DEV[$b]}" -m "$M/${MOD[$mk]}.gguf" "${COMMON[@]}" -r "$r" -d "$d" "$@" > "$W/last.txt" 2>&1
    last=$(newest "$b")
    ok=0; grep -q "^exit=0" "$W/last.txt" && [ "$(grep -c avg_ts "$last")" -ge 1 ] && ok=1
    echo "$(date -Is) $label try$try ok=$ok $(tr '\n' ' ' < "$W/last.txt") out=$(basename "$last")" >> "$LOG"
    [ "$ok" = 1 ] && return 0
  done
  return 1
}
best_ncmoe() { jq -rs 'map(select(.n_gen>0)) | max_by(.avg_ts) | .n_cpu_moe' "$@"; }
for b in ${BACKENDS:-vulkan rocm}; do
  cell llama-main "$b" llama 5 0,8192,32768
  for mk in qwen iq3 q4k; do
    files=()
    if [ "$mk" = qwen ]; then list="12 16 20 24"; else list="0 4 8 12 16 20"; fi
    for n in $list; do
      cell "$mk-ncmoe$n" "$b" "$mk" 3 0 -ncmoe "$n" && files+=("$last")
    done
    cell "$mk-fit" "$b" "$mk" 3 0 -fitt 1024
    if [ ${#files[@]} -gt 0 ]; then
      bn=$(best_ncmoe "${files[@]}"); echo "best $b $mk ncmoe=$bn" >> "$LOG"
      cell "$mk-main-ncmoe$bn" "$b" "$mk" 5 0,8192,32768 -ncmoe "$bn"
    else echo "no sweep success $b $mk" >> "$LOG"; fi
  done
  cell llama-repeat "$b" llama 5 0
done
echo DONE >> "$LOG"
