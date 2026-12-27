# llm-bench: ROCm vs Vulkan revalidation (llama.cpp b13725, RX 9070)

Started 2026-12-27 (host clock). Raw files deleted 2026-12-27. Kept set and re-test kit: `tools/llm-eval/` (results in `tools/llm-eval/results/2026-12-27/`).

## Scope
Revalidate 2026-07-03 verdicts (b9608). 4 models x 2 backends. No Nix change. No commit.

## Scenarios
- Both backends report build 13725; `-dev Vulkan0`/`ROCm0` = RX 9070. Check: `.meta`, `.err`.
- Each cell: exit 0 and jsonl in `.out`; stddev <= 5% of mean else "unstable".
- First cell repeated at end per backend; drift reported.
- Server test per backend, Qwen3.6, 32k ctx, private port, 3 x ~20k-token prompts.
- llm-bench refuses (llama-cpp.service active): stop and report.

## Evidence
- Both builds: 13725 (kernel 7.3.6). Vulkan0 = RX 9070 (RADV GFX1201); ROCm0 = RX 9070 gfx1201 (device 1 = iGPU).

## Decisions
1. **cell.sh/driver.sh in jail, host runs only llm-bench.** Why: rule allows only llm-bench on host. Rejected: a host-side script. Revert: delete `.pi/workflow/bench/`.
2. **30 min cell timeout enforced by `hc kill`** (cell.sh), because `timeout` is not an approved host command.
3. **llama-bench has no `--fit`**; it has `-fitt <MiB>` (fit target). "Default fit" cell = `-fitt 1024`. Placement sweep = `-ncmoe`. Qwen: 12,16,20,24. Glimmer: 0,4,8,12,16,20 (ncmoe has no effect if dense; seen in output). Sweeps use r=3, d=0 to save time.
4. **Main matrix for MoE/30B uses the ncmoe with best tg from the sweep** (coding = tg-bound). Rejected: best pp.
5. Retry once per failed cell; then skip.
6. **Glimmer models are dense (27.9B params, 12.5 and 14.6 GiB), not MoE.** `-ncmoe` has no effect (sweep identical). Both fit in 16 GiB VRAM, so no `-ngl` sweep. The ncmoe cells are kept as evidence only. Revert: none needed.
7. **ROCm Qwen main matrix re-run at ncmoe 16 and 20** (driver2.sh): ncmoe=12 OOMed at d=32768 (2 tries). Table uses 16 (best tg that fits).
8. **Added `-fitt 1024 -fitc 33000` depth runs** (both backends) and **`-p 2048 -n 0` stable-pp cells**, because pp512 sd was 13-22% on many cells (short run). Rejected: more reps on pp512.
9. **Server test mirrors the served preset** (q8 KV, mmproj, reasoning off, `-c 32768`), port 18091, `cache_prompt:false`, prompts = repo docs text (~21.5k tokens, shifted per request). Server stopped with `hc kill bench`. Rejected: no mmproj (less faithful).
10. **Perplexity: wikitext-2 from ggml-org/ci on HF**, in `~/.pi/llm-bench/ppl/`, sha256 173c87a53759e0201f33e0ccf978e510c2042d7f2cb78229d9a50d79b9e7dd08; Vulkan, n_ctx 512, full 563 chunks.
11. **Verdict: keep Vulkan package; no Nix edit.** Revert docs: `git checkout docs/llm.md`.

## Status
Done 2026-12-27. Failed cells: ROCm Qwen ncmoe=12 main (OOM at d=32768, 2 tries). No crashes or hangs. Not staged, not committed.
Evidence: `.pi/workflow/bench/{driver.log,server-*.jsonl,sum.sh}`; raw in `~/.pi/llm-bench/`.
