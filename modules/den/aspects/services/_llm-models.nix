# Shared data: the models abhaile's llama-server router serves.
#
# Underscore-prefixed so import-tree skips it — this is a plain attribute set
# imported by hand, not a flake-parts module. One consumer:
#
#   services/llm.nix   builds llama-server's router preset INI (one section
#                      per model).
#
# It used to have a second (virtualisation/microvm-guest.nix generated omp's
# `local` provider models.yml from it); that went with omp on 2026-09-08.
# `id` is the OpenAI-API model id (the INI section name) an agent asks for;
# `ctx` is the server-side context window.
{
  modelsDir = "/var/lib/llm/models";

  models = [
    {
      id = "llama-3.1-8b";
      name = "Llama 3.1 8B Instruct (abhaile llama-server)";
      file = "Meta-Llama-3.1-8B-Instruct-Q4_K_M.gguf";
      ctx = 16384;
      maxTokens = 4096;
      # Not usable as a coding-agent backend at this ctx: an agent harness's
      # overhead measured ~17.1k tokens, over this model's 16k ctx, so every
      # request spent ~400s before failing. Raise `ctx` here (VRAM cost: the
      # KV cache roughly doubles, so re-bench the fast lane) to change that.
      comment = "fast lane: scraping/extraction/file-org (108 t/s, fully in VRAM)";
      flags = {
        device = "Vulkan0";
        n-gpu-layers = 99;
        flash-attn = "on";
        jinja = "on";
      };
    }
    {
      id = "qwen3.6-35b-a3b";
      name = "Qwen3.6 35B A3B (abhaile llama-server)";
      file = "Qwen3.6-35B-A3B-UD-Q4_K_M.gguf";
      ctx = 65536;
      maxTokens = 8192;
      comment = ''
        quality lane: document/financial analysis (b13725 Vulkan: server
        tg ~61 t/s, pp ~650 t/s on a 21k prompt; fit offloads experts to CPU
        as the q8 KV cache grows). NOT a reliable Pi implementer: 2/10 lab
        trials accepted (tools/llm-eval/results/2026-12-27); use
        glimmer-1.5-30b-iq3s for coding hand-off. Hybrid thinking is OFF by default —
        measured 2.5k+ hidden tokens (~50s) before any answer; re-enable
        per request with "chat_template_kwargs":{"enable_thinking":true}.'';
      flags = {
        device = "Vulkan0";
        flash-attn = "on";
        cache-type-k = "q8_0";
        cache-type-v = "q8_0";
        jinja = "on";
        reasoning = "off";
        mmproj = "mmproj-Qwen3.6-35B-A3B-F16.gguf";
      };
    }
    {
      id = "glimmer-1.5-30b-iq3s";
      name = "Muse Glimmer 1.5 30B IQ3_S (abhaile llama-server)";
      file = "Muse-Glimmer-1.5-30B-GSQ-RCO-IQ3_S.gguf";
      ctx = 131072;
      maxTokens = 16384;
      comment = ''
        coding worker for frontier hand-off (2026-12-27 lab, b13725 Vulkan): fully
        on the RX 9070 at 128k ctx with f16 KV (KV is only 1.7 GiB, 13 of 53
        layers), tg ~42 t/s, pp ~830-1080 t/s. Pi accepted 11/11 offline trials,
        incl. a 5-step session that reached 77k tokens of context.
        Pi sends reasoning_effort (xhigh works); keep temp 1 / top-p 0.95 / top-k 64.'';
      flags = {
        device = "Vulkan0";
        flash-attn = "on";
        jinja = "on";
        parallel = 1;
        fit-target = 1536;
        temp = 1;
        top-p = "0.95";
        top-k = 64;
      };
    }
    {
      id = "glimmer-1.5-30b-q4k";
      name = "Muse Glimmer 1.5 30B INT4 Q4_K (abhaile llama-server)";
      file = "Muse-Glimmer-1.5-30B-INT4-Q4_K.gguf";
      ctx = 131072;
      maxTokens = 16384;
      comment = ''
        Q4_K_S, 14.6 GiB: at 128k ctx fit keeps 47 of 53 layers on the GPU, so tg
        drops to ~15 t/s at depth (35 t/s in llama-bench). Same 14/14 accuracy as the
        IQ3_S entry in the lab, 2.5x slower per task. Prefer the IQ3_S entry.'';
      flags = {
        device = "Vulkan0";
        flash-attn = "on";
        jinja = "on";
        parallel = 1;
        fit-target = 1536;
        temp = 1;
        top-p = "0.95";
        top-k = 64;
      };
    }
  ];

  # Where a sandbox guest reaches abhaile's llama-server: qemu's SLIRP gateway
  # is the host's loopback, and the service binds 127.0.0.1:8080. Nothing in
  # this repo generates guest agent config from it any more (see the header) —
  # it is the value to point a guest-side agent at by hand.
  guestBaseUrl = "http://10.0.2.2:8080/v1";
}
