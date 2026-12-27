# Local LLM inference on abhaile's RX 9070 (RDNA4/gfx1201, 16GB VRAM).
#
# Full reference — benchmark numbers, what they mean per use case, parameter
# and model research, re-bench protocol: docs/llm.md. Summary of the on-box
# verdicts (2026-07-03, llama.cpp b9608): Vulkan beats ROCm on token
# generation (~+20% dense and MoE) → Vulkan serves; ROCm beats Vulkan on MoE
# prompt processing (~+50%) → ROCm binaries stay installed for prompt-heavy
# one-offs; Ollama measured slower than llama-server on identical weights →
# dropped; vLLM has no native RDNA4 kernels (vllm-project/vllm#28649) → not
# installed until that closes.
#
# Serving shape: ONE llama-server in router mode — clients pick a model via
# the OpenAI `model` field, models load on demand, at most one resident
# (models-max), so VRAM is bounded. Manual-start only; stop before gaming.
# Per-model placement (GPU layers / MoE experts on CPU) is left to
# llama-server's `--fit` auto-tuning: measured within noise of hand-tuned
# -ncmoe (tg ~51 t/s on Qwen3.6-35B Q4_K_M with 32k q8 KV) and it re-tunes
# itself when models, drivers, or the desktop's VRAM use change. Do NOT set
# n-gpu-layers/n-cpu-moe in the MoE presets — an explicit value aborts fit.
#
# Models live in /var/lib/llm/models (NOT $HOME): the service is a hardened
# DynamicUser unit with ProtectHome=true. df owns the dir for easy downloads.
{
  den.aspects.services.llm = {
    nixos =
      { pkgs, lib, ... }:
      let
        backends = {
          vulkan = pkgs.llama-cpp-vulkan;
          rocm = pkgs.llama-cpp-rocm;
        };
        tools = [
          "llama-server"
          "llama-bench"
          "llama-cli"
          "llama-perplexity" # quant quality comparison (needs a text file, e.g. wikitext)
        ];
        # Suffix the CLI names so both backends can sit in systemPackages
        # without binary collisions.
        suffixed =
          suffix: pkg:
          pkgs.runCommand "llama-cpp-${suffix}-suffixed" { } ''
            mkdir -p $out/bin
            ${lib.concatMapStringsSep "\n" (t: "ln -s ${pkg}/bin/${t} $out/bin/${t}-${suffix}") tools}
          '';

        # Model data (ids, context sizes, per-model llama-server flags) lives
        # in _llm-models.nix — its own file because it used to have a second
        # consumer (a sandbox guest's generated agent models.yml) that had to
        # agree with it exactly.
        llm = import ./_llm-models.nix;
        inherit (llm) modelsDir;

        # Router presets: one INI section per model (keys = llama-server long
        # flags). Section name = the OpenAI API `model` id.
        presets = pkgs.writeText "llama-models-preset.ini" (
          lib.concatMapStringsSep "\n" (m: ''
            ${lib.concatMapStringsSep "\n" (l: "; " + l) (
              lib.splitString "\n" (lib.removeSuffix "\n" m.comment)
            )}
            [${m.id}]
            model = ${modelsDir}/${m.file}
            ctx-size = ${toString m.ctx}
            ${lib.concatStringsSep "\n" (
              lib.mapAttrsToList (
                k: v: "${k} = ${if k == "mmproj" then "${modelsDir}/${v}" else toString v}"
              ) m.flags
            )}
          '') llm.models
        );

        # Host entry point for agent/overnight benchmarks (Pi calls it through
        # `hc run`, which runs outside the jail — see docs/llm.md "Overnight
        # benchmarks"). Refuses what skews results (unpinned GPU, the serving
        # unit holding VRAM), blocks suspend/idle for the run, logs to
        # ~/.pi/llm-bench (writable from the jail, so Pi can read results).
        llmBench = pkgs.writeShellApplication {
          name = "llm-bench";
          runtimeInputs = [
            pkgs.coreutils
            pkgs.systemd
          ];
          text = ''
            usage() {
              echo "usage: llm-bench <vulkan|rocm> <bench|server|cli|perplexity> -dev <Vulkan0|ROCm0> [args]" >&2
              exit 2
            }
            [ $# -ge 3 ] || usage
            backend=$1 tool=$2
            shift 2
            case $backend in
              vulkan) bin=${backends.vulkan} ;;
              rocm) bin=${backends.rocm} ;;
              *) usage ;;
            esac
            case $tool in bench | server | cli | perplexity) ;; *) usage ;; esac
            pinned=0
            for a in "$@"; do
              case $a in -dev | --device | -dev=* | --device=*) pinned=1 ;; esac
            done
            [ "$pinned" = 1 ] || { echo "llm-bench: pin the GPU with -dev (device 1 is the iGPU)" >&2; exit 2; }
            if systemctl is-active --quiet llama-cpp.service; then
              echo "llm-bench: llama-cpp.service is running and shares VRAM; stop it first" >&2
              exit 3
            fi
            dir=''${LLM_BENCH_DIR:-$HOME/.pi/llm-bench}
            mkdir -p "$dir"
            base=$dir/$(date +%Y%m%dT%H%M%S)-$backend-$tool
            version=$("$bin/bin/llama-server" --version 2>&1 || true)
            {
              echo "cmd: llm-bench $backend $tool $*"
              echo "date: $(date -Is)"
              echo "kernel: $(uname -r)"
              echo "$version"
            } > "$base.meta"
            echo "llm-bench: $base.{meta,out,err}" >&2
            # stdout = results (llama-bench -o jsonl stays parseable); stderr = log.
            systemd-inhibit --what=sleep:idle --why="llm-bench $backend $tool" \
              "$bin/bin/llama-$tool" "$@" 2> "$base.err" | tee "$base.out"
          '';
        };
      in
      {
        environment.systemPackages = lib.mapAttrsToList suffixed backends ++ [
          llmBench
          # llmfit: sizes GGUF models against this box's RAM/VRAM/CPU
          # (`llmfit system`, `llmfit list`, `llmfit recommend`) — the
          # picking-a-model half of docs/llm.md, which the model list below
          # is the picked half of. Pinned ahead of nixpkgs by the overlay.
          # pkgs.llmfit
        ];

        # Overlay pinning llmfit to its latest upstream release (nixpkgs lags
        # several point releases behind). Scoped to hosts including this
        # aspect; delete _llmfit.nix and this line once nixpkgs catches up.
        # nixpkgs.overlays = [ (import ./_llmfit.nix) ];

        # Newer llama.cpp than the locked nixpkgs; both backends move together.
        nixpkgs.overlays = [ (import ./_llama-cpp.nix) ];

        systemd.tmpfiles.rules = [ "d ${modelsDir} 0755 df users -" ];

        # Keep inference opt-in so requests cannot reclaim VRAM during gaming.
        systemd.services.llama-cpp.wantedBy = lib.mkForce [ ];

        # OpenAI-compatible API on 127.0.0.1:8080 (/v1/chat/completions,
        # /v1/models). `settings` is freeform → llama-server CLI flags.
        services.llama-cpp = {
          enable = true;
          package = backends.vulkan;
          settings = {
            models-preset = "${presets}";
            models-max = 1;
          };
        };
      };
  };
}
