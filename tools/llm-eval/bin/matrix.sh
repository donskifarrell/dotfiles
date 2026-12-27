#!/usr/bin/env bash
# Backend matrix at 128k: one config at a time -> $RUNS/results/matrix.jsonl. Edit the run lines for new models.
L=$(cd "$(dirname "$0")/.." && pwd)
RUNS=${LLM_EVAL_RUNS:-$HOME/.pi/llm-eval}; mkdir -p "$RUNS/results"; R=$RUNS/results/matrix.jsonl
A=Muse-Glimmer-1.5-30B-INT4-Q4_K.gguf; B=Muse-Glimmer-1.5-30B-GSQ-RCO-IQ3_S.gguf; C=Qwen3.6-35B-A3B-UD-Q4_K_M.gguf
newest() { find "$HOME/.pi/llm-bench" -name "*-$1-server.err" -printf '%T@ %p\n' | sort -n | tail -1 | cut -d' ' -f2-; }
run() {
  local id=$1 b=$2 m=$3 c=$4 kv=$5 s f place p1 p2; shift 5
  grep -q "\"id\":\"$id\"" "$R" 2>/dev/null && return
  s=$("$L/bin/srv.sh" start "$b" "$m" "$c" "$kv" -lv 4 "$@"); f=$(newest "$b")
  place=$(grep -E "layers,|n_layer=.*mem=|projected" "$f" | tail -3 | sed 's/^[0-9.]* I //' | tr '\n' ';')
  if [ "$s" = UP ]; then p1=$("$L/bin/longprompt.sh" 40000 1); p2=$("$L/bin/longprompt.sh" 400000 2); else p1=null; p2=null; fi
  jq -nc --arg id "$id" --arg b "$b" --arg m "$m" --arg c "$c" --arg kv "$kv" --arg s "$s" --arg place "$place" --arg f "$f" --arg t "$(date -Is)" --argjson p1 "${p1:-null}" --argjson p2 "${p2:-null}" '{id:$id,backend:$b,model:$m,ctx:$c,kv:$kv,start:$s,placement:$place,err:$f,probe_10k:$p1,probe_92k:$p2,ts:$t}' >> "$R"
  "$L/bin/srv.sh" stop
}
run B-vulkan-128k-f16 vulkan "$B" 131072 f16
run B-rocm-128k-f16 rocm "$B" 131072 f16
run A-rocm-128k-f16 rocm "$A" 131072 f16
run C-vulkan-128k-f16 vulkan "$C" 131072 f16
run C-rocm-128k-f16 rocm "$C" 131072 f16
run A-vulkan-128k-f16 vulkan "$A" 131072 f16
echo MATRIX_DONE >> "$RUNS/results/matrix.log"
