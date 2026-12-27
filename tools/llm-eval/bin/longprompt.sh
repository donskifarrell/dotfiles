#!/usr/bin/env bash
# usage: longprompt.sh <approx_chars> [seed]  -> one chat request against :18101, prints timings
n=$1; seed=${2:-1}
tmp=$(mktemp -d)
find /nix/store -maxdepth 6 -name '*.md' -size +8k 2>/dev/null | sort | awk -v s="$seed" 'NR%7==s%7' | head -400 \
  | xargs cat 2>/dev/null | head -c "$n" > "$tmp/text"
jq -n --rawfile t "$tmp/text" '{model:"lab",messages:[{role:"user",content:("Read the text and reply with only the first heading you saw.\n\n"+$t)}],max_tokens:64,temperature:0,cache_prompt:false,chat_template_kwargs:{enable_thinking:false}}' > "$tmp/req.json"
curl -s --max-time 1500 localhost:18101/v1/chat/completions -d @"$tmp/req.json" | jq -c '{pt:.usage.prompt_tokens,pp:.timings.prompt_per_second,tg:.timings.predicted_per_second,err:.error}'
rm -rf "$tmp"
