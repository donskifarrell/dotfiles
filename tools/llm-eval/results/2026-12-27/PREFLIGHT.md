# Preflight (2026-12-27, jail on abhaile)
| item | result | evidence |
|---|---|---|
| Host flake / Pi | PASS | `/home/df/.dotfiles` (flake-parts + Den), pi 1.10.0 at `/nix/store/h27r…-pi-1.10.0/bin/pi` (not on PATH in jail) |
| nix | PASS (eval only) | nix 2.35.6; no daemon in jail, so no store builds |
| llama.cpp | PASS | build 13725 on both backends via host `llm-bench` (`llama-server`, `llama-bench`, `llama-perplexity`) |
| GPU in jail | FAIL (expected) | no `/dev/kfd`, `/dev/dri`, `/sys/class/drm` in jail |
| Inference path | PASS | approved host command `llm-bench` via `hc run`; server on host loopback 127.0.0.1:18101 reachable from jail (curl) |
| RX 9070 selected | PASS | `Vulkan0`/`ROCm0` = RX 9070 gfx1201 (device 1 = Raphael iGPU); see results/matrix.jsonl `err` logs |
| Models | PASS (digests UNVERIFIED) | A 14.6 GiB Q4_K_S, B 12.5 GiB IQ3_S, C Qwen3.6 20.6 GiB in /var/lib/llm/models (host only; invisible to jail, no download needed, sha256 not computable from jail) |
| Storage | PASS | ~/.pi on /dev/mapper/cryptroot 219 GB free; /tmp tmpfs 31 GB |
| RAM | PASS | 64 GB total, ~58 GB free |
| Go toolchain | FAIL -> substituted | no `go`, `gcc`, `tsc`, `pnpm`, `bwrap` in jail. Node 24 only. Go tasks became JS/TS (type stripping) |
| Sandbox | LIMITED | no bwrap. Worker = Pi with minimal env, temp HOME, cwd = disposable copy. Jail is the boundary. Contamination (reads of lab/hidden/secret paths) is detected from tool-call logs and fails the trial |
| Survives disconnect | UNVERIFIED | runner runs as a background process inside this Pi session; `hc` terminals for servers are host-side. Runner is resumable |
