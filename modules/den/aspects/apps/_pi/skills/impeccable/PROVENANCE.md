# Impeccable skill — provenance

- **Upstream:** https://github.com/pbakaus/impeccable
- **Pinned revision:** `cb56ed6c19a07329a9fa0cd4e657bee040156593` (2026-09-10, "Fix: detect placeholder contrast (#790) (#799)")
- **Skill version (upstream frontmatter):** 4.3.1
- **License:** Apache-2.0 — `LICENSE` and upstream `NOTICE.md` copied verbatim into this directory. `reference/ios.md` and `reference/android.md` derive from ehmo/platform-design-skills (MIT), per `NOTICE.md`.
- **Source subtree:** `.pi/skills/impeccable/` from the pinned revision (the upstream Pi-flavoured variant), fetched by `git clone` from the public repo — not summarised by a model.

## What is installed

`SKILL.md` plus `reference/*.md` and `reference/degraded/*.md`.

## What is deliberately omitted

| Omitted | Why |
| --- | --- |
| `scripts/` (launcher `impeccable`, `impeccable.cmd`, browser bundles, data) | The launcher downloads and runs a self-contained binary on first use. No third-party executables or extra packages are installed here. |
| `reference/live.md`, `reference/live-setup.md` | Browser "live" variant mode; needs the launcher and the browser bundle. |
| `reference/hooks.md`, `reference/doctor.md` | Detector hook and drift repair; both are launcher subcommands. |
| `reference/visualize.md` | Comp/image generation via `impeccable generate-image` and `build-phase`. |

## Local modifications (Apache-2.0 §4b: changed files are marked here)

`SKILL.md` only:

1. Setup step 1 replaced: launcher invocation → read `PRODUCT.md` / `DESIGN.md` directly (upstream already documents this as its "Launcher unavailable" path).
2. Upstream "Launcher unavailable" paragraph replaced with an "Omitted upstream material" note listing the missing references.
3. `live` row removed from the Commands table; Pin/Unpin, Hooks and Doctor paragraphs removed.
4. `allowed-tools` frontmatter removed (it only pre-approved `Bash(npx impeccable *)` / launcher script calls).

Reference files are unmodified. Some of them still link to omitted files; `SKILL.md` instructs the agent to skip those steps rather than invent content.

## Limitations

- No automated design detector, screenshot capture, browser iteration or image generation. Verification of UI work is whatever the project itself can run.
- Guidance quality is unmeasured here: this is a prompt/reference pack, not a benchmarked capability.
- Refreshing means re-pinning a newer upstream revision and re-applying the four modifications above.
