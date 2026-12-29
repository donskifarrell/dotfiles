# Local jail backend (NixOS)

Run from this directory, **as the server user** with a trusted PATH and HOME:

```sh
project=$(realpath example)
review=$(./roam-jail inspect "$project") || exit 1
jq -r '.name, .summary' <<<"$review"
# After human approval only:
./roam-jail build "$project" "$(jq -r .digest <<<"$review")"
# When no jail.nix exists, add a basic one (name, common packages, read-only).
# It takes precedence over devenv.nix and returns a fresh plan to review:
./roam-jail add "$project"
```

Pass the returned absolute path to Pi's `new Connection({command:[launcher]})`.
Connection appends `serve --token HEX`; with no args the launcher supplies a
fresh token itself. stdout is reserved for the daemon protocol. Each connection
gets a new jail, independent home, tmp, PID and network namespaces. Use
`/workspace` as project folder, not the host path. `/home/agent` is ephemeral.

## Data, not host code

`example/jail.nix` shows all three optional fields. No file means defaults:
project basename, no optional packages, **read-only**. `roam-jail add` writes
a basic `jail.nix` (name, `python3`/`ripgrep`/`git`, `treefmt`/`prek`/`nix`/`nixfmt`/`statix`/`nil`,
`nodejs`/`file`/`fd`/`herdr-core`/`chromium`/`playwright-test`/`playwright-mcp`/`chrome-devtools-mcp`,
read-only) when no `jail.nix` exists, then re-inspects. It refuses to overwrite an existing
`jail.nix`. Set `readOnly = false;`
to allow host checkout edits. Use quoted package names from the built catalogue:
`git`, `python3`, `nodejs`, `ripgrep`, `jq`, `fd`, `go`, `gnutar`, `gzip`, `file`,
`nix`, `nixfmt`, `statix`, `nil`, `prek`, `treefmt`, `chromium`, `playwright-test`,
`playwright-mcp`, `herdr-core`, `chrome-devtools-mcp`. Only simple ASCII
literal sets, lists and `#` comments are parsed (8 KiB maximum). No Nix
evaluation, imports, hooks, downloads or installs. Without `jail.nix`, a simple
`devenv.nix` package list is accepted (see the parent README).

Requires Linux unprivileged user namespaces, recent Bubblewrap (`--bind-fd`,
`--disable-userns`), Python 3.10+, NixOS system tools and Pi Roam with bundled
Linux pi-env. Tools resolve from `/run/current-system/sw/bin`, then
`/etc/profiles/per-user/$USER/bin`; bwrap also accepts ROAM_JAIL_BWRAP
for source tests. Build captures installed outputs and their `nix-store
-qR` closure. Their entire contents are readable, not an executable allowlist.

Each build checks the digest and writes a new private `~/.roam-jails/launch-*`.
It does not pin GC roots: rebuild after GC removes dependencies or Pi upgrades.
Remove retired launchers manually. No config rereads on launch. Directory
components are opened without following symlinks, device/inode checked, and
the open project descriptor bound directly. This checks location, not contents.

## Trust boundary

Owner approval only. Select an isolated checkout you own, never sensitive
folders, launcher/server files, shared sockets, nested mounts or paths containing
host-executed hooks. These remain accessible inside the project even on a
read-only mount. Review writes before running anything on the host. Trust the
host account, profiles, store, backend and launcher storage. No host network,
forwarded environment, Nix daemon or extra resource caps. This shares the host
kernel; not a VM or a defense against exhaustion. Restrict other machine and
plugin permissions separately.

Opt in to a private writable Nix store with `enableNix = true;` in `jail.nix`
(default off, like `readOnly`). The jail then binds a per-project private
`/nix/store` and `/nix/var` under `~/.roam-jails/`, sets `NIX_REMOTE=""` and
`sandbox = false` in a generated `/etc/nix/nix.conf`, and forces the `nix`
package into the closure. At build, the closure is seeded into the private
`/nix/var` database (`nix-store --query --closure-info` then `--load-db`,
as in `register-nix-paths`), so Nix treats the read-only bound paths as
valid and reuses them instead of rebuilding. No host daemon or host store
is accessible.

`./test.sh` uses temporary state, jq and Node with the installed Pi client to
test approvals, replacements, isolation, file writes and real daemon commands.
