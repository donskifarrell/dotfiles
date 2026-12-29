# llama.cpp discovery

Enabling the plugin adds **llama.cpp (auto)** at Global. Sessions with access to this provider can use your local models. Disable the plugin in Plugins to stop discovery. Your manually added compatible endpoints and `models.json` are untouched.

The server checks `http://127.0.0.1:8080/v1/models` when the catalog opens and once a minute while active. Refresh manually in the provider's Settings. An unsuccessful refresh retains the last valid list in memory; a successful empty list clears it. Unloaded router presets are included. Discovery itself does not load model weights. For new files, first ensure llama.cpp exposes them via `/v1/models`.

For an unauthenticated, local llama.cpp server only. Requests use OpenAI chat completions with a placeholder key, not another provider's credentials. The server and inference worker must both reach the same loopback endpoint. To change it edit `endpoint` in `catalog.ts` and run `pi-roam apply`.

Configured context size takes precedence over metadata (fallback 8192). Run `bun test` for catalog and tuning checks.

## Model settings

In Global settings, open llama.cpp (auto) and expand a model. Admins can save per-ID settings across refreshes and restarts. Restore defaults removes that override. Blank sampling fields inherit server settings unless a caller provides them. The controls affect new requests, not active generations. No Nix changes are needed.

- Server default: no explicit thinking instruction. Force off: send `reasoning_effort: none`.
- Reasoning effort: sends the selected effort, through XHigh. Both Glimmer presets use this and a 16384 token output limit. Actual supported levels depend on the chat template.
- Thinking toggle: `chat_template_kwargs.enable_thinking`, Off or Medium (on).
- Token budget: the toggle plus `reasoning_budget_tokens`. Qwen uses this with 8192 total output tokens. Context pressure can reduce actual output space. Leave room for the final answer.
- Llama 3.1 defaults to server settings with a 4096 token output limit. Unknown models inherit server thinking and use at most 8192 output tokens.

Session selector follows Pi Roam's chosen level. Pin restricts that model to a single level across sessions. For a starting level you can still change, use Pi Roam's Session defaults instead.
