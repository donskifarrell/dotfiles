# Local jails for Pi Roam (experimental)

Native Bubblewrap machines for NixOS. The Pi server stays outside. A server connector and worker connector launch the installed `pi-env` over stdio in separate namespaces. The approved checkout is `/workspace` on both. No SSH, VM, host command fallback or extra CPU/memory cap.

## First run on this machine

From this repository, in a **trusted host terminal**:

```bash
./backend/test.sh  # optional, exercises the real daemon
./demo             # prints an absolute sample path and a private owner link
```

1. Open that link locally. If first-run prompts for a provider, switch to `/?app=pi.coding.app` on the same origin. No provider is needed to check the picker.
2. In Coding, open **More to make → New thing… → Machines → Local jail**. Paste the printed sample path or browse to a checkout. Click **Inspect folder**, review the mounts and tool list, approve and **Make**. Only a Pi owner can do this. Making it in Global makes it available across that Pi.
3. **New project… → Folder → Choose → Sample** (under Other machines). Type `/workspace/` and select **Use /workspace/**. Do not select Home: it is ephemeral, not your checkout.
4. **Before running an agent**, disable **This device** and every other unintended machine in that project (Settings → Things → Machines → Disable here). Check the effective Work permissions, inherited tools, other accessible sessions, plugin management and MCP. A machine is not a Pi-wide access policy. Use a disposable checkout and no secrets for this preview.
5. In a terminal on Sample, try `pwd; echo "$HOME"; git --version; touch /workspace/probe`. Expect `/workspace`, `/home/agent`, Git, and a read-only error. `touch /tmp/probe` should work. A model provider is needed for an actual agent session.
6. Run `./demo stop`. `./demo status` checks this test instance; `./demo login` requests a new link while running. The instance is kept in `.demo/pi`. Do not share the sign-in link, commit the state, or mount it in a jail.

`./demo` copies the plugin into a separate loopback-only `--dir` instance. Stop before updating it. It doesn't install into your normal Pi. Launchers remain under `~/.roam-jails` until manually removed. See [backend notes](backend/README.md) for host dependencies and trust assumptions.

## Repository manifests

`jail.nix` takes precedence. All fields are optional; without either file the default is a basic, network-isolated, read-only checkout.

```nix
{
  name = "Sample";
  packages = [ "python3" "ripgrep" "git" ];
  readOnly = true;
}
```

When no `jail.nix` exists, the Make form offers **Add basic jail.nix**. It writes
`name` from the folder, common packages and `readOnly = true`, then re-inspects and resets approval.
The file takes precedence over any `devenv.nix`.
The file alone does not create a machine; approve and **Make** does.

To allow edits, set `readOnly = false;` and **Refresh jail → Approve and refresh** in the machine’s settings at its original place. A refresh checks the current project, profile and permissions, builds and probes the daemon before replacing the launcher. The machine ID stays the same. Finish work before approving. Server connections reset and workers reconnect on next use. Temporary files can be lost. No automatic reload. Mounts include nested files, sockets and submounts: keep the checkout free of credentials and host-control sockets. Never activate agent-edited dotfiles or run modified hooks on the host without review.

If only `devenv.nix` exists we accept this narrow form (also `[ pkgs.git pkgs.ripgrep ]` without `with`):

```nix
{ pkgs, ... }: {
  packages = with pkgs; [ git ripgrep ];
}
```

This extracts **names**, not the locked devenv environment. Unsupported modules fail closed. Add a literal `jail.nix` beside complex devenv projects. Project code never runs in host evaluation. No host networking, persistent caches, additional mounts, shell hooks, environment variables, full devenv or Android SDK integration yet. Executables in the transitive package closure remain accessible. This is not an executable allowlist.

## Optional Nix packaging

The checkout backend resolves installed NixOS tools and a profile-installed Bubblewrap. To pin the backend and supply extra package names without declaring projects globally, use e.g. this expression in your own trusted flake:

```nix
import ./roam-jails/default.nix {
  inherit pkgs;
  tools = { inherit (pkgs) git python3 ripgrep jq openscad; };
}
```

Set `ROAM_JAIL_BACKEND` to the absolute resulting `bin/roam-jail` before starting Pi. Keep that derivation in a profile or GC root. The installed `pi-roam` must still provide its matching daemon. Source launchers do not independently root store paths. After GC or Pi upgrades, refresh the machine if old dependencies disappear.

## Validation

- `pi-roam plugin check ./plugin` and `tsc -p plugin` (use matching Pi Roam API types).
- `./backend/test.sh`: disposable home, config mutation and replacement rejection, real read-only and writable daemons, tools and network namespace checks.
- `./test/browser.sh`: needs Chromium and Playwright resolvable by Node (`NODE_PATH` can point at the Nix Playwright package's `lib/node_modules`). Starts and stops a temporary Pi, signs in locally, creates a jail through the browser and selects the project folder. No provider calls.

Tested on Pi Roam 1.12.0 build 202612251826. The browser test does not exercise a model-driven worker session, all terminals/MCP paths, or adversarial cross-session access. Each daemon has its own home, scratch, network and process namespaces; only checkout edits are shared. Do not assume uploads or background services cross connections. Treat the host OS account, plugin sources, launchers, Pi database and any restored backups as trusted.

## Reuse in another Nix configuration

Copy this directory or pin it as a non-flake input. `plugin.nix` returns a
complete plugin with its own Nix-built launcher. No Den, dotfiles, shared
prompts or environment variables required. Example Home Manager module:

```nix
{ pkgs, ... }: {
  xdg.configFile."pi/plugins/df.jails".source = import ./plugin.nix { inherit pkgs; };
}
```

Optional `piRoam` must have the official installer layout with `pi-env`.
Otherwise the backend resolves `pi-roam` from the NixOS profiles. Optional
`profile` must contain plain `prompts/` and `skills/` directories safe to
share read-only in every new jail. No auth, plugins or MCP files. Set `tools`
to a set of trusted package outputs; the names replace the default catalogue.
Use letters and digits for keys. Include `git`, `python3`, `ripgrep` for the
sample. When running the unpackaged scripts on a system without `bwrap` in
its profile, set `ROAM_JAIL_BWRAP` to its absolute Nix store executable.
