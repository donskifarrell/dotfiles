# Jailed Pi on abhaile

Status: built, smoke-tested, not activated. Parent owns `modules/den/aspects/apps/ai-tools.nix`, shared Android toolchain, flake, docs and regression. Acceptance/launch: `docs/jailed-pi.md`. User accepts writable shared Pi setup and full live BBM; do not activate, deploy, expose daemon/agent sockets or change scoite/herdr.

Independent review: jail-review (w1:pF, anthropic/claude-opus-5, task-dotfiles-jail-review). Addressed: don't pass the host module config to BBM; keep bwrap's separate terminal session; document tailnet/loopback reach, writable extension trust, cold caches and absent global Git identity. No host-cache or Git-credential mounts added.

Verified: built package; Home Manager selects wrapper on abhaile, upstream Pi on scoite-dev. `bash tools/test-jailed-pi.sh`: three routes, shared state, Nix parse + treefmt hook, Go/JS/SDK tools, hidden host sentinel and missing Nix socket. Extra checks: BBM `go test ./internal/accountid` and `pnpm --filter website run build` in disposable checkout; pseudo-terminal starts interactive Pi; flake-file and treefmt checks pass. Next: manual rebuild, interactive provider/extension check and real dev use. No VM boot, deployment or provider requests.
