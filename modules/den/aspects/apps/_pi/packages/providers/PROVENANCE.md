# Provenance

Fork of [`@cthulberg/pi-autoresume`](https://github.com/cthulberg/pi-autoresume) at
`be257d0f7232a948e1f97f829a407dcb881338bf` (v0.2.1, MIT, see `LICENSE`).
`src/classify.ts`, `src/format.ts` and `src/schedule.ts` are unchanged.

Local additions:

- `src/usage.ts`: account usage pollers for anthropic, openai-codex and openrouter. Ported from the old
  usage-guard `lib/usage-sources.ts` (archived in `~/.pi/archive/2026-12-08/`).
- `extensions/autoresume.ts`:
  - footer `usage` status and per-provider lines in `/autoresume status`
  - `subscription_usage` tool for the model
  - reset time from the usage endpoint before the error/backoff paths
  - re-check before resume, so a still-spent window re-arms instead of spending a request
  - `autoresume.handoff` model pairs: switch on a limit stop when the target has known headroom
  - no arming in `json`/`print` mode (subagent children)
- `extensions/routing.ts`: virtual models `route/frontier` for delegation, plus `route/standard` and `route/cheap`.
  `autoresume.ts` passes its cached headroom to children in `PI_PROVIDER_HEADROOM`.

Re-sync: diff upstream `extensions/autoresume.ts` against this copy and re-apply the additions.
Test: `node --experimental-strip-types --test test/*.test.ts`.
