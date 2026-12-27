# 2026-12-27: choose a local coding worker for Pi (RX 9070 16 GB)

Setup: llama.cpp b13725 (3bc92c8), kernel 7.3.6, Vulkan0 = RX 9070 (device 1 = iGPU, unused), ctx 131072, f16 KV, 1 slot. Pi 1.10.0 workers, fresh agent dir, minimal env. 40 scored trials, 6 offline JS/TS fixtures, hidden tests.

| config | accepted/attempted | mean min | max ctx seen |
|---|---:|---:|---:|
| B Glimmer-30B IQ3_S (12.5 GiB) | 11/11 | 7.3 | 76.5k |
| A Glimmer-30B Q4_K_S (14.6 GiB) | 14/14 | 17.7 | 94.8k |
| C Qwen3.6-35B-A3B Q4_K_M, thinking off | 2/10 | 6.6 | 78k |
| C Qwen3.6, thinking medium | 2/5 | 4.2 | 37k |

Verdict: use B. A = B on accuracy (small samples, easy tasks), B is 2.4x faster because it fits fully in VRAM at 128k (KV 1.7 GiB; only 13 of 53 layers keep KV). A loses 6 layers to CPU at 128k (tg ~15 t/s at depth). C is not a reliable implementer.
Settings: Vulkan, thinking `xhigh` (Pi sends top-level `reasoning_effort`), temperature 1, top_p 0.95, top_k 64, max output 16384.
Perplexity (wikitext-2 test, n_ctx 512): IQ3_S 7.040 +/- 0.048, Q4_K_S 6.871 +/- 0.047.
Cost (estimate; wall power not measured): B about 0.67-1.25p extra electricity per accepted task (250-400 W, 80 W idle, 32.1p/kWh). OpenRouter simulation for B: GBP 0.79 for 11 attempts at 50% cache (about 7p per accepted task). See `cost.md`.

Caveats: GGUF sha256 not verified; no GPU telemetry; ROCm not run through the agent loop; router-mode `reasoning_effort` untested; contexts above ~95k not reached in a Pi session (a raw 92k prompt worked); 12 repeat jobs unrun. Evaluator bug (t4 flag order) fixed and one trial re-evaluated (see `DECISIONS.md`).
Files: `trials.jsonl` (per trial), `matrix.jsonl` (128k placement per backend/model), `llama-bench.jsonl`, `smoke-*.json`, `plan.json`, `results.md`, `cost.md`, `PREFLIGHT.md`.
Benchmark tables and the Vulkan/ROCm verdict: `docs/llm.md` section 2026-12-27.
