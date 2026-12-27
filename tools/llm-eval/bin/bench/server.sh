#!/usr/bin/env bash
# usage: server.sh <vulkan|rocm>   end-to-end llama-server test (Qwen3.6, 32k ctx, 3 x ~21k-token prompts, port 18091)
b=$1; P=18091; M=/var/lib/llm/models
declare -A DEV=([vulkan]=Vulkan0 [rocm]=ROCm0)
D=$(cd "$(dirname "$0")" && pwd); W=${LLM_EVAL_RUNS:-$HOME/.pi/llm-eval}/bench; mkdir -p "$W"
R=$W/server-$b.jsonl; : > "$R"
hc rm bench >/dev/null 2>&1
hc run --bg --name bench -- llm-bench "$b" server -dev "${DEV[$b]}" -m "$M/Qwen3.6-35B-A3B-UD-Q4_K_M.gguf" \
  --mmproj "$M/mmproj-Qwen3.6-35B-A3B-F16.gguf" -c 32768 -ctk q8_0 -ctv q8_0 -fa on --jinja --reasoning off \
  --parallel 1 --host 127.0.0.1 --port "$P" --no-webui >/dev/null
for _ in $(seq 1 120); do curl -sf "http://127.0.0.1:$P/health" >/dev/null && break; sleep 5; done
curl -sf "http://127.0.0.1:$P/health" >/dev/null || { echo "server not up"; hc kill bench; exit 1; }
# ~80k chars of repo docs, shifted per request so the prompts differ
cat "$D"/../../../../docs/*.md 2>/dev/null | head -c 400000 > "$W/corpus.txt"
for n in 1 2 3; do
  off=$(( (n-1) * 60000 ))
  tail -c +$((off+1)) "$W/corpus.txt" | head -c 80000 > "$W/prompt$n.txt"
  jq -n --rawfile t "$W/prompt$n.txt" --arg n "$n" '{messages:[{role:"user",content:("Request \($n). Summarise the key points of this text in about 100 words:\n\n"+$t)}],max_tokens:128,temperature:0,cache_prompt:false}' > "$W/req$n.json"
  curl -s --max-time 900 "http://127.0.0.1:$P/v1/chat/completions" -d @"$W/req$n.json" \
    | jq -c --argjson n "$n" '{n:$n,prompt_n:.timings.prompt_n,pp:.timings.prompt_per_second,gen_n:.timings.predicted_n,tg:.timings.predicted_per_second,usage:.usage,err:.error}' >> "$R"
done
hc kill bench >/dev/null; sleep 5
cat "$R"
