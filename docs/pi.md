# Pi agent config

The source is `modules/den/aspects/apps/_pi/`. The HM activation `piConfig` (`modules/den/aspects/apps/ai-tools.nix`)
copies it into `~/.pi/agent` on **every** `nixos-rebuild switch`. It runs on every host and every scoite guest that
includes `apps.ai-tools`. It copies and does not symlink, because the jailed `pi` sees only its own store closure.
A local edit to a copy stays until the next switch. Then the source overwrites it.

| Source (`_pi/`) | In `~/.pi/agent/` | Notes |
| --- | --- | --- |
| `AGENTS.md` | `AGENTS.md` | Global rules **and the user-owned goals list**. Change the goals here |
| `agents/*.md` | `agents/` | scout, ui-designer, fullstack, adversary, local-worker |
| `mcp.json` | `mcp.json` | `playwright`, `chrome-devtools` (headless Chromium) and `solidcraft` (`solidcraft-cli mcp --headless`, in every jail via the `solidcraft` flake input), codemode exposure. `/mcp` edits are lost on rebuild |
| `models.json` | `models.json` | provider `abhaile-llama`: abhaile's llama.cpp router on `127.0.0.1:8080` (model `glimmer-1.5-30b-iq3s`, 128k). Only works while `llama-cpp` is started by hand |
| `extensions/timestamps.ts` | `extensions/` | Timestamps on prompt, response and tool notices |
| `${pi}/libexec/pi/examples/extensions/subagent` | `extensions/subagent/` | Pi's bundled `subagent` tool. Follows Pi version |
| `packages/providers/` | `packages/providers/` | Local fork of pi-autoresume. See below |
| `skills/*` | `skills/*` | Vendored, pinned, licence beside each: impeccable (`PROVENANCE.md`); technical-writing and unslop (pstack); grilling (mattpocock/skills). Source commit in each `SKILL.md` header |
| `settings.json` | merged into `settings.json` | `jq '.[0] * .[1]'`. The listed keys win. Arrays are replaced whole |

Pi owns the rest: `auth.json`, `sessions/`, `defaultModel`, theme, and the package checkouts in `npm/` and `git/`.

## Design

- Pi has no built-in subagents. The bundled example starts each child as `pi --mode json` (it stays in the jail). One
  markdown file per role. Packaged alternatives (`pi-subagents`) add fleets, missions and councils. Not wanted.
- A role pins `model:` and a tool allowlist. No role gets `subagent`, so children cannot start more children.

## Providers package (`_pi/packages/providers/`)

Fork of `@cthulberg/pi-autoresume` 0.2.1. The changes are listed in its `PROVENANCE.md`. Test:
`node --experimental-strip-types --test test/*.test.ts` (in that directory).

- `src/usage.ts`: polls the account usage endpoints. anthropic `/api/oauth/usage` (undocumented, 429s easily: after a
  429 it waits a full poll interval), openai-codex `/backend-api/wham/usage`, openrouter `/api/v1/key` (only with a
  login; there is none now). An unknown shape is "unknown". It is never headroom.
- The footer shows `claude 5h 21% 7d 19% · codex 5h 2% 7d 94%`. TUI only, polled every 5 min.
- `/autoresume status` shows the wait state and one line per provider with its reset times.
- `subscription_usage` is a tool. The model calls it before long work or delegation.
- On a limit stop:
  1. Hand off to the pair in `settings.autoresume.handoff`, if that provider has known headroom (fresh, every window
     below 90%). Pi switches the model and continues at once.
  2. Otherwise, wait for the reset that the usage endpoint gives, plus 30 s. If there is none, wait for the reset in
     the error. If there is none, back off 5m→2h, 5 tries.
  3. Before it resumes, it polls again. A window that is still spent re-arms the wait and spends no request.
- Children (`json`/`print` mode) never wait. Their error returns to the parent.
- The wait is in memory only. Quitting Pi cancels it.
- `extensions/routing.ts`: virtual models `route/standard` (ui-designer, adversary) and `route/cheap` (scout). The
  models come from `settings.routing.{standard,cheap}`. On each `subagent` call the parent writes its provider to
  `PI_REQUESTER_PROVIDER` and the providers with known headroom (from its usage cache) to `PI_PROVIDER_HEADROOM`.
  The child ranks logged-in providers: headroom > unknown > known low. On a tie, a provider other than the
  requester wins (`pick()`, tested in `test/routing.test.ts`). Children poll the usage endpoints only when the parent sent no
  headroom (the Anthropic usage endpoint 429s easily). To change the models, edit `settings.json` only.

## Roles and review

| Agent | Model | Tools |
| --- | --- | --- |
| scout | `route/cheap:low` (haiku-5-5 / gpt-6-luna) | ffgrep/fffind/read/codemode; no bash, no edits |
| local-worker | `abhaile-llama/glimmer-1.5-30b-iq3s:xhigh` (local, 128k) | read/bash/edit/write/ffgrep/fffind; needs `llama-cpp` started by hand; provider in `_pi/models.json` |
| ui-designer | `route/standard:medium` (sonnet-5-5 / gpt-6.1-terra) | read/bash/edit/write/fff; impeccable |
| fullstack | the parent's current model | + codemode; ponytail |
| adversary | `route/standard:medium`, other provider | read/bash/fff; ponytail-review |

There is one review round. A second round runs only when the user asks, or when the first round finds 3 or more
blockers or a security blocker that changes the design. The rule is in `_pi/AGENTS.md` "Review".

## Models

Default: `anthropic/claude-sonnet-5-5` at `medium` (managed `defaultModel`/`defaultThinkingLevel`). Opus 5.5 at high
was the main cost and is reserved for novel design, two failed standard attempts, or a user request. Agents cannot
switch their own model: they ask the user to use `/model`. Rule text: `_pi/AGENTS.md` "Models".

## Skills not adopted

- **pstack** (cursor/plugins): about 60 Cursor skills. `poteto-mode` alone is about 25k words of playbooks, plus
  swarm, arena and autopilot runs. That is the software-factory shape this config avoids. Adopted:
  `technical-writing` and `unslop` (they match the STE and AI-tell rules). The principles "never block on the
  human" and "prove it works" are folded into `_pi/AGENTS.md`. Revisit `tdd` or `typescript-best-practices`
  as project skills if a project needs them.
- **mattpocock/skills**: adopted `grilling` (the primitive behind `grill-me`), adapted to `ask_user_question`
  and `scout`. `grill-me` is only a wrapper. `grill-with-docs` adds a glossary and ADRs (`domain-modeling`).
  Not adopted: no project keeps those files yet.

## pi-fff in the jail

pi-fff keeps frecency in LMDB, and LMDB locks reader slots by PID. Each jailed `pi` is PID 2 in its own PID
namespace, so two jails on one database collide: `Failed to start read transaction … os error 11`. The tools
still work, but without frecency. The `pi-jailed` launcher gives each running jail its own slot
(`~/.pi/agent/fff/slot-0..7`), held by `flock` on fd 9 for the life of the jail, and passes it
in as `FFF_FRECENCY_DB`/`FFF_HISTORY_DB`. Subagents share their parent's slot (same namespace, unique PIDs).
The slots learn separately. When all 8 are taken, pi-fff falls back to its default path (`fff/{frecency,history}`).
No slot uses that path, so a pi without a slot (all taken, or started before the launcher changed) collides only
with other such pis. The jail's `xdg-open` is a stub that exits 1: `/stats` prints its URL; open it on the host.

## Compaction

Pi's built-in compaction summarizes with a model call (quota) and drops the history. Providers do not compact for
Pi: Anthropic server compaction is an opt-in API beta, and Codex needs an extension. Both are LLM calls too.
**pi-vcc** (git, pinned) runs automatically when the context is nearly full (and on `/compact`, `/pi-vcc`). It replaces it with an algorithmic summary: no model call, and `vcc_recall` searches the
compacted history. Its config file is `~/.pi/agent/pi-vcc-config.json` (created by pi-vcc). To give compaction back
to Pi: `overrideDefaultCompaction: false`.

## Packages

All are pinned (exact npm version or git commit): ask-user-question, pi-fff, pi-anthropic-auth, pi-web-access,
pi-stats-dashboard 0.1.3 (upstream), ponytail, pi-vcc, and `packages/providers` (local). Review the diff before you
bump a pin. Pi installs missing packages at startup.

Dropped on 2026-12-08. Re-add one only for a concrete need:

| Dropped | What it was | Revisit if |
| --- | --- | --- |
| Old usage-guard (~1.7k lines) | Pre-request quota gate, shared state file | A limit stop costs too much despite handoff |
| pi-blackhole | Deterministic compaction + billed memory workers | pi-vcc loses important facts |
| grill-deliverables skill | Goal interview | `ask_user_question` batching is not enough |
| prompt-file extension | `/prompt-file` | `pi @file` is not enough |
| herdr-agent-state.ts | Herdr TUI pane state over the herdr socket | Not needed: Pi and herdr both use OSC 7501. Herdr can install it again |
| 11 role briefs, ROLES/MODELS.md, GOALS.md | Old delegation and goals | Goals are now in `_pi/AGENTS.md` |

The old files are in `~/.pi/archive/2026-12-08/`. `~/.pi/.git` keeps the old history. Pi reads neither.
