# Local LLM inference on abhaile

RX 9070 (RDNA4/gfx1201, 16GB VRAM) + Ryzen 7 7700X (8c/16t) + 62GB RAM. Config lives in
`modules/den/aspects/services/llm.nix` (+ `hardware/gpu/rocm.nix` diagnostics); this doc holds the benchmark numbers,
the reasoning, and the parameter/model research so decisions can be re-derived when the stack moves.

## Current setup

- **Runtime**: llama.cpp `llama-server`, **Vulkan (RADV) backend** — won on-box benchmarks (below).
- **Endpoint**: OpenAI-compatible API on `127.0.0.1:8080` (`/v1/chat/completions`, `/v1/models`).
- **Manual-start only**: `sudo systemctl start llama-cpp`; `sudo systemctl stop llama-cpp` when finished. The unit stays
  installed but is not wanted by a boot target. Clients (including sandbox guests) cannot use inference until started.
- Both llama.cpp backends installed side by side as `llama-{server,bench,cli}-vulkan` / `-rocm` — A/B test
  per-invocation, no rebuild.
- Models in `/var/lib/llm/models` (df-owned; NOT `$HOME` — the service is DynamicUser + ProtectHome).
- Device 0 = RX 9070, device 1 = Raphael iGPU in both stacks — always pin (`--device Vulkan0` / `-dev ROCm0`).
- **Model picking**: `llmfit` (TUI/CLI, scores GGUFs against this box's RAM/VRAM/cores) — installed by the same aspect,
  pinned ahead of nixpkgs by `modules/den/aspects/services/_llmfit.nix` (see the recipe below).

## What the benchmark numbers mean (in terms of real use)

Two numbers matter, and they map directly onto different workloads:

- **pp** (prompt processing, t/s) — how fast the model _reads input_. This dominates anything that feeds the model large
  text: **document analysis, financial statement review, web-page extraction, big code files**. At pp=2600 t/s, a
  50-page document (~25k tokens) is ingested in ~10s; at pp=800, ~30s.
- **tg** (token generation, t/s) — how fast the model _writes output_. This dominates interactive chat and **coding**
  (the answer is the long part). 30+ t/s feels fluid (faster than reading speed); under ~15 t/s feels sluggish for
  interactive use but is fine for batch jobs (overnight file organisation, scraping pipelines).
- Rule of thumb per use case: coding = tg-bound with occasional pp spikes (pasting files); document/financial analysis =
  pp-bound (huge inputs, short verdicts); scraping/extraction = pp-bound + wants `--json-schema`; file organisation =
  neither (tiny calls; any model here is instant).

## Benchmark results

Protocol: `llama-bench-<backend> -m <model> -dev {Vulkan0|ROCm0} -fa 1 -r 3` (pp512/tg128 defaults); VRAM sampled from
`/sys/class/drm/card1/device/mem_info_vram_used` during runs. Desktop idle uses ~1.4GiB of the 16.3GiB VRAM.

### 2026-12-27 — llama.cpp b13725, kernel 7.3.6 (both backends same build; RX 9070 pinned on both)

Protocol: `llm-bench <backend> bench -dev <Vulkan0|ROCm0> -fa 1 -r 5 -p 512 -n 128 -d 0,8192,32768 -o jsonl`. Device
check: `Vulkan0` and `ROCm0` both = RX 9070 (gfx1201); device 1 = iGPU. Raw files: `~/.pi/llm-bench/` (`.meta` shows
build 13725). ROCm/Mesa versions and VRAM peaks not recorded. Task log: `.pi/workflow/tasks/llm-bench.md`.
Values: pp512 / tg128 in t/s, mean. `*` = pp stddev above 5% of the mean (pp512 is a short run; tg was stable
everywhere unless stated). Placement: Qwen3.6 = best `-ncmoe` of the sweep by tg (Vulkan 16, ROCm 16: ROCm 12 ran out
of memory at d=32768). Glimmer and Llama fit fully in VRAM.

| Model                            | Backend    |           d=0 |         d=8192 |        d=32768 |
| -------------------------------- | ---------- | ------------: | -------------: | -------------: |
| Llama-3.1-8B Q4_K_M              | **Vulkan** | 2999\* / **115.3** | 2007\* / **98.5** | 1249 / **61.3** |
| Llama-3.1-8B Q4_K_M              | ROCm       | 3048\* / 101.8 | 2217\* / 87.0 | 1249\* / 60.9 |
| Qwen3.6-35B-A3B Q4_K_M, ncmoe=16 | **Vulkan** | 685 / **71.0** | 672 / **70.6** | 624 / **65.7** |
| Qwen3.6-35B-A3B Q4_K_M, ncmoe=16 | ROCm       | 1163\* / 50.2 | 1223 / 49.6 | 928\* / 45.4 |
| Glimmer 1.5 30B IQ3_S (12.5GiB)  | **Vulkan** | 1083 / **42.2** | 998 / **42.0** | 842\* / **40.6** |
| Glimmer 1.5 30B IQ3_S            | ROCm       | 1161 / 34.7 | 1084 / 34.0 | 949 / 33.1 |
| Glimmer 1.5 30B Q4_K_S (14.6GiB) | **Vulkan** | 1085 / **35.5** | 1007 / **34.8** | 851\* / **34.1** |
| Glimmer 1.5 30B Q4_K_S           | ROCm       | 1184 / 33.4 | 1096 / 32.8 | 961 / 32.0 |

Glimmer 1.5 30B is **dense** (27.9B parameters), not MoE: `-ncmoe` changes nothing (all six sweep cells identical).

Qwen3.6 placement at d=0 (r=3):

| Placement    | Vulkan pp / tg | ROCm pp / tg   |
| ------------ | -------------: | -------------: |
| ncmoe=12     |   184\* / 42.2 | 1208\* / 54.3  |
| ncmoe=16     |      687 / 72.7 | 1118\* / 52.2 |
| ncmoe=20     |      602 / 64.4 |  996\* / 49.3 |
| ncmoe=24     |      518 / 58.2 |  885\* / 47.1 |
| `-fitt 1024` | **861 / 74.2** | 1242\* / 52.4  |

`--fit` (`-fitt 1024 -fitc 33000`) matches or beats the hand sweep. At d=0/8192/32768: Vulkan tg 70.7 / 69.7 / 64.3,
pp 801 / 782 / 722; ROCm tg 49.3 / 48.5 / 45.9, pp 1280\* / 1445 / 1104\*. Vulkan ncmoe=12 spills (pp sd 47%).

Stable pp (`-p 2048 -n 0`, sd below 2%): Llama-8B Vulkan 3435, ROCm 3395 (tie); Qwen3.6 `-fitt 1024` Vulkan 873, ROCm
**1600** (+83%).

End-to-end `llama-server` (Qwen3.6 Q4_K_M, 32k ctx, q8 KV, mmproj loaded, reasoning off, `cache_prompt` false, three
~21.5k-token prompts, 128 output tokens, server-reported):

| Backend | pp t/s (1 / 2 / 3) | tg t/s (1 / 2 / 3) |
| ------- | ------------------ | ------------------ |
| Vulkan  | 630 / 655 / 657    | 52.9 / 61.8 / 61.4 |
| ROCm    | 1163 / 1226 / 1228 | 46.8 / 47.2 / 46.5 |

Vulkan request 1 tg is a cold-start outlier. A 21k-token document with a 128-token answer: Vulkan ~35s, ROCm ~20s.
Longer answers favour Vulkan (about +30% tg).

Quant quality (`llama-perplexity`, wikitext-2 `wiki.test.raw`, sha256 `173c87a5…9dd08`, n_ctx 512, 563 chunks, Vulkan):
Glimmer IQ3_S PPL **7.040** ± 0.048; Q4_K_S PPL **6.871** ± 0.047. IQ3_S is 2.5% worse in PPL and 19% faster in tg on
Vulkan (42.2 vs 35.5). Both runs use the same text, so the gap is likely real; its effect on real tasks is not
measured.

Drift check (first cell re-run at the end of each backend, Llama-8B d=0): Vulkan pp 2999 → 3040, tg 115.29 → 115.36;
ROCm pp 3048 → 3032, tg 101.77 → 99.78 (-2%). No boost-clock drift in tg.

Change since b9608 (2026-07-03, same cells): Vulkan Llama tg 108 → 115 (+6%); ROCm Llama tg 88 → 102 (+15%); Vulkan
Qwen3.6 tg 51.6 → 72.7 (+41%) at the same ncmoe=16; ROCm Qwen3.6 tg 43.0 → 52.2 (+21%). pp changed little.

**Verdicts (b13725):** no flip. Both gaps moved.

- **Coding (tg-bound): Vulkan.** Qwen3.6 tg 71 vs 50 (+40%), Llama +13%, Glimmer +22% (IQ3_S) and +6% (Q4_K_S).
- **Document analysis (pp-bound): ROCm for Qwen3.6.** Server pp ~1200 vs ~650 (+85%); a 21k-token read takes ~18s
  instead of ~33s. For Llama-8B and both Glimmer quants the pp difference is small (tie to +9%): stay on Vulkan.
- **Fast lane (Llama-8B): Vulkan.** tg 115 vs 102; pp ties.
- **Recommendation: keep `services.llama-cpp.package = backends.vulkan`.** The served lane is mostly tg-bound and Vulkan
  now wins it by 40%. Use `llm-bench rocm`/`llama-server-rocm` by hand for one-off big-document jobs with Qwen3.6.
  Keep `--fit` and do not set `-ncmoe` in presets: fit equals or beats the hand sweep on both backends.
- The `_llm-models.nix` comment "~51 t/s at 32k" is out of date for Vulkan on b13725 (server tg ~61 at 21k context).
  Not changed here.

### 2026-07-03 (post-reboot) — kernel 7.1.0, same userspace (b9608, ROCm 7.2.1, Mesa 26.1.2)

Kernel 6.18.35 → 7.1.0 isolated (same nixpkgs rev): **no change, no regression** — every number within a few percent of
the 6.18 runs below; all verdicts hold. tg-only, r=5 where it mattered:

| Model                                | Backend    | pp512 t/s | tg128 t/s |
| ------------------------------------ | ---------- | --------: | --------: |
| Llama-3.1-8B Q4_K_M                  | **Vulkan** |      2606 | **108.9** |
| Llama-3.1-8B Q4_K_M                  | ROCm       |      2451 |      88.3 |
| Qwen3.6-35B-A3B UD-Q4_K_M, ncmoe=16  | **Vulkan** |       635 |  **50.1** |
| Qwen3.6-35B-A3B UD-Q4_K_M, ncmoe=16  | ROCm       |  **1115** |      43.0 |
| Qwen3.6-35B-A3B UD-Q3_K_XL, ncmoe=12 | Vulkan     |       832 |      53.7 |

(One ROCm MoE run showed tg 51.8±4.8 right after a pp warm-up — boost-clock artifact; disappeared at r=5 with ±0.16.
Don't trust single warm runs.)

### 2026-07-03 — llama.cpp b9608, ROCm 7.2.1, Mesa 26.1.2 RADV, kernel 6.18.35 (nixpkgs = FlakeHub weekly, 26.11-pre)

| Model                                         | Backend    |  pp512 t/s | tg128 t/s | Peak VRAM |
| --------------------------------------------- | ---------- | ---------: | --------: | --------: |
| Llama-3.1-8B-Instruct Q4_K_M (4.6GiB)         | **Vulkan** |       2624 | **108.3** |   ~6.1GiB |
| Llama-3.1-8B-Instruct Q4_K_M                  | ROCm       |       2471 |      88.3 |   ~6.4GiB |
| Qwen3.6-35B-A3B UD-Q4_K_M (20.6GiB), ncmoe=16 | **Vulkan** |        661 |  **51.6** |  ~15.2GiB |
| Qwen3.6-35B-A3B UD-Q4_K_M, ncmoe=20           | Vulkan     |        564 |      45.8 |  ~13.3GiB |
| Qwen3.6-35B-A3B UD-Q4_K_M, ncmoe=16           | ROCm       |   **1089** |      43.0 |  ~15.5GiB |
| Qwen3.6-35B-A3B UD-Q3_K_XL (15.7GiB), ncmoe=8 | Vulkan     | (unstable) |  **57.7** |  ~14.8GiB |
| Qwen3.6-35B-A3B UD-Q3_K_XL, ncmoe=12          | Vulkan     |        975 |      54.0 |  ~14.8GiB |
| Qwen3.6-35B-A3B UD-Q3_K_XL, ncmoe=12          | ROCm       |   **1473** |      49.5 |         — |

Served config (router, `--fit` auto-placement, 32k ctx + q8 KV): Qwen3.6 Q4_K_M measures **tg ~50 / pp ~800 at the API**
(re-verified on the hash-checked file) — i.e. the quality lane writes code at ~2.5× reading speed and ingests a 50-page
document in ~30s; the 8B fast lane stays at ~108 t/s for extraction/file-org calls.

Qwen3.6 hybrid **thinking is disabled server-side** (`reasoning = off` in the preset): with it on, the model burned
2.5k+ hidden tokens (~50s of invisible latency) before answering even trivial prompts. Re-enable per request for deep
analysis with `"chat_template_kwargs": {"enable_thinking": true}` and give it `max_tokens` ≥ 4096.

Qwen3.6-35B-A3B replaced Qwen3-30B-A3B (2026-07-03): +34% tg (51.6 vs 38.6) at higher quality — strictly better. In
practice: Q4_K_M is the served quant (quality); Q3_K_XL trades ~4% quality benchmarks for +10% tg — kept on disk for
experiments.

### 2026-07-03 (earlier, llama.cpp b9190 on the 26.05-chilled nixpkgs) — superseded but kept for trend

| Model                                    | Backend | pp512 t/s | tg128 t/s |
| ---------------------------------------- | ------- | --------: | --------: |
| Llama-3.1-8B Q4_K_M                      | Vulkan  |      3160 |     108.6 |
| Llama-3.1-8B Q4_K_M                      | ROCm    |      3284 |      87.8 |
| Qwen3-30B-A3B MoE Q4_K_M, ncmoe=12       | Vulkan  |       813 |  **38.6** |
| Qwen3-30B-A3B MoE Q4_K_M, ncmoe=12       | ROCm    |  **1326** |      34.2 |
| Ollama 0.30.6 vulkan (API, same 8B GGUF) | —       |     ~1950 |      ~102 |
| Ollama 0.30.6 rocm (API)                 | —       |     ~1640 |    ~65–73 |

**Verdicts** (re-check after every `nix flake update` — see TODO.md):

- **Vulkan** is the serving default: wins tg (what you feel) by ~23% on dense and ~13% on MoE.
- **ROCm stays installed**: it wins MoE _prompt processing_ by ~60% — for a one-off "analyse this huge document with the
  MoE model" job, `llama-server-rocm` is the faster tool.
- **Ollama dropped** (2026-07-03): slower than llama-server on identical weights at both ends; adds a wrapper layer with
  no benefit here.
- **vLLM not installed**: no merged native RDNA4/gfx1201 kernels as of 2026-07-03
  ([vllm-project/vllm#28649](https://github.com/vllm-project/vllm/issues/28649)) — FP8/WMMA paths fall back to slow
  dequant. Re-evaluate when that issue closes.

## llama-server parameter research (b9608, verified against `--help`)

Flags that matter on this hardware, and when to reach for them:

| Flag                                                 | Effect                                                   | Use here                                                                                      |
| ---------------------------------------------------- | -------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `--n-gpu-layers 99`                                  | everything on GPU                                        | always, for models ≤ ~14GiB                                                                   |
| `--n-cpu-moe N` (`-ncmoe`)                           | first N layers' MoE experts stay in RAM                  | the knob that makes 30B+ MoE fit 16GB; attention stays on GPU so A3B models stay fast         |
| `--fit on` / `--fit-target`                          | auto-tunes unset args (incl. expert offload) to fit VRAM | can replace hand-tuned ncmoe; verify it picks sane values before trusting                     |
| `--flash-attn on`                                    | fused attention                                          | always: +2–4% tg, up to +20% pp measured; required for V-cache quant                          |
| `--cache-type-k/v q8_0`                              | 8-bit KV cache                                           | ~halves KV VRAM ⇒ double the affordable context; the win for document/financial analysis      |
| `--ctx-size`                                         | context window                                           | 16k default; 32–64k + q8 KV for long-document sessions (KV VRAM scales linearly)              |
| `--parallel N`                                       | N server slots                                           | 2–4 for scraping pipelines (slots share the ctx budget)                                       |
| `--json-schema` / grammars                           | constrained JSON output                                  | per-request from the API; makes extraction/file-org outputs machine-parseable, no retries     |
| `--threads 8` / `--threads-batch 16`                 | CPU threads tg / pp                                      | 8 physical cores for generation (SMT hurts), 16 for prefill; only matters with experts in RAM |
| `--mlock`                                            | pin weights in RAM                                       | with 62GB, stops offloaded experts being paged out                                            |
| `--spec-type ngram-*`                                | draft-free speculative decoding                          | free tg boost on repetitive output (code edits); untested here — candidate experiment         |
| `--spec-type draft-mtp`                              | MTP speculative decoding                                 | needs the Qwen3.6 **MTP** GGUF; potentially large tg gain — TODO item 2                       |
| `--jinja`, `--reasoning auto`                        | templates + thinking-tag handling                        | always on the server                                                                          |
| Router mode: `--models-preset INI`, `--models-max 1` | one endpoint, many models, load-on-demand                | the serving shape used here; VRAM bounded to one loaded model                                 |

## Model research for the use cases (mid-2026, 16GB VRAM + 62GB RAM)

| Use case                      | Pick                                                   | Why                                                                                                       |
| ----------------------------- | ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| Coding (interactive/agentic)  | **Qwen3.6-35B-A3B**                                    | current 16GB-class sweet spot; agentic-coding tuned; 3B active tolerates expert offload                   |
| Coding (max quality, slower)  | Qwen3-Coder-Next 80B-A3B                               | ~46GB at 4-bit ⇒ most experts in RAM; est. 15–20 t/s; download-on-demand option                           |
| Document/financial analysis   | **gpt-oss-20b** (candidate, not yet installed)         | native MXFP4 fits _entirely_ in VRAM (~13GiB) ⇒ no offload penalty; strong reasoning; consensus 16GB pick |
| Scraping/extraction, file org | Llama-3.1-8B (installed) + `--json-schema`             | 108 t/s; quality is ample for structured extraction; Qwen3-8B a marginal swap-in upgrade                  |
| RAG embeddings (optional)     | Qwen3-Embedding-0.6B via a second `--embedding` server | ~1GiB VRAM                                                                                                |

Skipped: Gemma 4 26B MoE and Qwen3.6-27B dense — both land at 16–18GiB at Q4, over the ceiling, and dense models degrade
badly when partially offloaded (MoE degrades gracefully).

**Llama 4 Scout — evaluated 2026-07-03, not worth measuring here.** Not new (April 2025); 109B total / **17B active**
MoE. Q4 is ~54.5GiB (doesn't fit 16GB VRAM at any respectable quant; the 1.78-bit 32GiB build targets 24GB cards). The
killer is the 17B _active_ parameters: with experts offloaded to RAM, every token streams ~10GiB+ from system memory →
single-digit t/s here, versus Qwen3.6-35B-A3B's 3B active at ~50 t/s. Benchmark quality is also generally behind
Qwen3.6-class models. Revisit only if a much smaller Llama 4.x MoE (≤5B active) appears.

2026-07 landscape re-check (post kernel-7.1 bench) — additional candidates if wanted, in order of fit:

- **Mistral Small 3.1 24B** (dense, ~13GiB Q4_K_M): strongest dense generalist that fully fits; est. tg ~35–40 here by
  bandwidth math. Alternative to gpt-oss-20b if its reasoning-channel output style is unwanted.
- **Apriel 1.5 15B-Thinker** (~10GiB): vision + reasoning — screenshot/scanned-page analysis; pairs with document
  workflows if image input matters.
- Qwen3-14B / DeepSeek-R1-14B distills: superseded for this box by Qwen3.6-35B-A3B (similar speed, lower quality).

Sources: [Qwen3.6-35B-A3B blog](https://qwen.ai/blog?id=qwen3.6-35b-a3b),
[unsloth Qwen3.6 guide](https://unsloth.ai/docs/models/qwen3.6),
[Qwen3-Coder-Next guide](https://unsloth.ai/docs/models/qwen3-coder-next),
[LocalLLM 16GB tests](https://localllm.in/blog/best-local-llms-16gb-vram),
[VRAM-tier guide](https://www.promptquorum.com/local-llms),
[16GB use-case guide](https://www.mayhemcode.com/2026/05/best-models-to-run-on-12gb-and-16gb.html),
[unsloth Llama 4 guide](https://unsloth.ai/docs/models/tutorials/llama-4-how-to-run-and-fine-tune),
[Llama 4 Scout specs/VRAM](https://apxml.com/models/llama-4-scout),
[16GB tested+ranked 2026](https://quantized.fyi/models/best-llm-models-for-16gb-vram-in-2026-tested-and-ranked/),
[16GB selection guide](https://localvram.com/en/blog/16gb-vram-model-selection-guide/).

## Recipes

- **Downloading models — ALWAYS verify the hash.** A corrupted GGUF still _benchmarks_ normally (throughput doesn't
  depend on weight values) but generates garbage; the failure mode is silent until you read output. Compare
  `sha256sum <file>` against HF's LFS oid:
  `curl -s 'https://huggingface.co/api/models/<org>/<repo>/tree/main' | jq -r '.[] | select(.path=="<file>") | .lfs.oid'`.
  Never run two `curl -C -` resumes against the same file (2026-07-03 lesson: an interrupted download's curl survived a
  network drop and overlapped with its replacement — both appended, file grew past the true size, model spoke only
  `/////`).

- **Re-bench after an update**: `llama-bench-vulkan -m /var/lib/llm/models/<m>.gguf -dev Vulkan0 -fa 1 -r 3` (and
  `-rocm`/`ROCm0`); update the table above and flip `services.llama-cpp.package` in `llm.nix` if the verdict changes.
- **Overnight benchmarks (Pi)**: `llm-bench <vulkan|rocm> <bench|server|cli|perplexity> -dev <Vulkan0|ROCm0> …` is the
  one host command Pi may start with `hc run --bg --name bench -- llm-bench …` (the jail has no GPU; `hc run` is the
  deliberate escape hatch, see jailed-pi.md). It refuses to run without `-dev` and while `llama-cpp.service` is active
  (shared VRAM), blocks suspend/idle for the run, and writes `<ts>-<backend>-<tool>.{meta,out,err}` to
  `~/.pi/llm-bench/` (`meta` = exact command, kernel, llama.cpp build; `out` = stdout, e.g. `llama-bench -o jsonl`).
  Definition: `llmBench` in `services/llm.nix`. Run backends **sequentially** (one GPU), never in parallel. Suggested
  matrix per model (llama-3.1-8b, Qwen3.6 Q4_K_M, both Glimmer quants): `-fa 1 -r 5 -p 512 -n 128 -d 0,8192,32768`, both
  backends, plus `-ncmoe`/`--fit` placement for the MoE. Re-run each cell once at the end to expose boost-clock drift
  (see the 2026-07-03 note). Then one end-to-end `server` run per backend. Record versions, then update the tables and
  the `services.llama-cpp.package` verdict.
- **Coding worker for frontier hand-off (2026-12-27)**: router preset `glimmer-1.5-30b-iq3s` (Glimmer-30B IQ3_S, ctx 131072, f16 KV, fully in VRAM) is the local implementer; Pi role `local-worker` (`_pi/agents/local-worker.md`) uses provider `abhaile-llama` (`_pi/models.json`). Start the service by hand first (`sudo systemctl start llama-cpp`). Lab result: 11/11 trials accepted, Q4_K_S 14/14 but 2.4x slower, Qwen3.6 2/10. Re-test a new model with the kit in `tools/llm-eval/` (README there; kept results in `tools/llm-eval/results/2026-12-27/`). The router path itself (preset flags, `reasoning_effort`) was not run through the lab: the lab used a single-model server with the same flags.
- **llama.cpp pin**: `services/_llama-cpp.nix` overlays llama.cpp newer than the locked nixpkgs (both backends, one
  override; ROCm built for gfx1201 only; tests off). Header has the bump recipe. **After editing the pin, the ROCm and
  Vulkan builds are local (no cache hit)**; first build needs the real `npmDepsHash` (`lib.fakeHash` placeholder: build
  once, paste the `got:` value).
- **Add a model to the router**: drop the GGUF in `/var/lib/llm/models`, add a section to the preset in `llm.nix`,
  rebuild. Clients select it via the `model` field; `--models-max 1` swaps on demand.
- **Free the VRAM** (e.g. before [Quest PC VR](vr.md)): `sudo systemctl stop llama-cpp`. Do not use `restart` for
  gaming: it leaves the API running and the next request can load a model again. Resume explicitly with
  `sudo systemctl start llama-cpp`.

- **Pick a model for this hardware**: `llmfit system` (what it detects), `llmfit list`, `llmfit recommend`,
  `llmfit --json <cmd>` for scripted/agent use. It only scores and suggests — actually serving a model still means the
  "add a model to the router" recipe above. Its `--memory/--ram/--cpu-cores` overrides also answer "what would fit if I
  upgraded".

- **Bump the pinned `llmfit`**: nixpkgs lags upstream by several point releases, so
  `modules/den/aspects/services/_llmfit.nix` is an overlay that overrides only nixpkgs' version + hashes (the shape of
  every upstream release bump — cf. NixOS/nixpkgs#556371). Steps are in that file's header; the one non-obvious part is
  that `cargoHash` **cannot** be overridden — `buildRustPackage` reads it off `args`, not `finalAttrs`, so the overlay
  replaces `cargoDeps` (a fresh `rustPlatform.fetchCargoVendor`) instead. Check what nixpkgs itself ships with
  `nix eval .#nixosConfigurations.abhaile.pkgs.llmfit.version` after deleting the overlay line; drop the file once it
  has caught up.
