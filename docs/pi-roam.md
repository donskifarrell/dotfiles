# Pi Roam on abhaile

`apps.pi-roam` packages the server. The workstation also includes `apps.pi-roam-extensions`.
The latter declares `programs.pi-roam.plugins` in Home Manager. Each key installs one directory
under `~/.config/pi/plugins/`. Use the plugin manifest name as the key. Pi loads these trusted
plugins on the host for all named instances. A server-specific plugin can shadow a family plugin.
Keep untrusted code out of this set. Pi CLI extensions are not Roam plugins.

Example in another aspect (path relative to that aspect):

```nix
den.aspects.apps.example.homeManager.programs.pi-roam.plugins."example.tools" = ./_example/plugin;
```

A value can also be the plugin subdirectory of a locked, non-flake source input, or a derivation.
For external use of Local jails, share **only** `modules/den/aspects/apps/_roam-jails/`. Its `plugin.nix` takes
`{ pkgs }` without Den or this profile. See its README. Never publish your built profile.

## Migrate llama.cpp discovery

Home Manager installs [df.llama-discovery](../modules/den/aspects/apps/_roam-llama-discovery/README.md)
for all named Pis. The default Pi previously linked to `~/dev/pi-llama-discovery`. Both sources use
one plugin ID. Pi can refuse both if you leave the manual source installed.

1. Build the new configuration before you activate it. Keep the old source folder for rollback.
2. Finish active local model requests. In the default Pi, remove only the manual source. Pi retains
   plugin data. The provider will be unavailable until you activate the new configuration.

   ```bash
   pi-roam plugin remove "$HOME/dev/pi-llama-discovery"
   ```

3. Switch to the new configuration. Restart the default Pi. Check `pi-roam plugin list` for one
   loaded `df.llama-discovery`. In Global settings, refresh **llama.cpp (auto)** and check a saved
   model override. The router must serve `http://127.0.0.1:8080/v1/models`.

For rollback, switch back to the previous Home Manager generation first. Check that the family
plugin is gone. Then restore the original link:

```bash
pi-roam plugin install "$HOME/dev/pi-llama-discovery"
```

## Indexed search

`df.fff` is a separate [standalone plugin](../modules/den/aspects/apps/_roam-fff/README.md).
Use `ffgrep` for contents and `ffind` or `fffind` for paths. Results are limited to 30 by default,
100 at most and 32 KiB. Use `rescan: true` after edits if needed. Keep `rg` and `fd`/`find` for
exhaustive searches or machines without FFF. Settings → FFF search is independent of Coding tools:
disable both sets when restricting file reads. Both path aliases share a switch.

The index runs in the selected machine folder. The workstation supplies the pinned helper to
Local jails as a read-only closure, not a project package. No `jail.nix` change is needed.

## Shared instructions

`modules/den/aspects/apps/_roam-profile.py` selects portable headings from `_pi/AGENTS.md`.
It appends role briefs from `_pi/agents/*.md`, generates one slash template per role and adds
optional `_pi/prompts/*.md` templates. Duplicate names fail the build. Keep headings stable or
update the selection. CLI extension calls, routing, tool grants, tokens, MCP and models are not
imported. Slash commands request delegation. They do not enforce roles or change providers.

Home Manager owns `pi/AGENTS.md`, `pi/skills` and `pi/prompts` in XDG config. Do not keep hand edits
there. Only public, non-secret data belongs in these store outputs. Roam reads the server's global
instructions. Skills and slash templates are machine-local. New Local jails get read-only copies
of the two directories as mounts. After a profile update, load the new plugin, then open the machine in its original place.
Choose **Refresh jail → Approve and refresh** after checking the new access. Finish work first.
Connections reset. Ephemeral files can be lost. The machine ID and project links stay the same. SSH machines need their own skills and prompts.

## Machine policy (packaged server only)

`_roam-machine-policy.py` patches the pinned server. This is not a feature of the standalone jail plugin.
Global retains its machine list. Projects and sessions deny inherited machines by default for both people
and agents. A new project or session enables the selected machine (including a usable session preset).
No fallback to host scratch when the preset is unavailable. A session without a machine can still chat.
Machines created directly in a place are local to it. This does not isolate trusted server code or stop
processes already running. A user with permission to enable a machine grants it to that place.

**Upgrade:** existing projects and sessions have no automatic grant. Open **Settings → Disabled here →
Enable** for the required machine, first on the project and then the session. A session cannot override a
parent denial. Check additional machines after moving a workspace. Review the patch on each Roam upgrade;
it checks exact source anchors and stops the package build if they no longer match.

## After a switch

1. Review existing `~/.config/pi` files for conflicts. Do not force overwrites. After your normal
   switch, restart the intended Pi with the new binary. `pi-roam apply` alone only reloads plugins.
2. Check `pi-roam plugin list` for `df.jails` and `df.fff`. Check Global → AGENTS.md files, Skills and Prompt
   templates. Keep the server global instructions and user skills/templates on.
3. In a new session type `/scout` with a read-only question. Check `/adversary`, `/fullstack`,
   `/local-worker`, `/ui-designer` and the `@` skills grilling, impeccable, technical-writing, unslop.
4. Select `/workspace` on a Local jail. Verify that This device is absent from Change folder. Verify the same slash commands and skills. No CLI model aliases are implied.
5. For existing jails, use **Refresh jail**, check the read-only helper and approve the new launcher.
   Ask `ffind` to locate a known project file and `ffgrep` to find text in it.

## Build without a switch

From the flake root, once the new files are known to Git:

```bash
plugin=$(nix build --no-link --print-out-paths '.#nixosConfigurations.abhaile.config.home-manager.users.df.programs.pi-roam.plugins."df.jails"')
pi-roam plugin check "$plugin"
server=$(nix build --no-link --print-out-paths '.#nixosConfigurations.abhaile.config.home-manager.users.df.programs.pi-roam.package')
fff=$(nix build --no-link --print-out-paths '.#nixosConfigurations.abhaile.config.home-manager.users.df.programs.pi-roam.plugins."df.fff"')
pi-roam plugin check "$fff"
modules/den/aspects/apps/_roam-fff/test/session.sh "$server" "$fff" "$plugin"
node tests/pi-roam-machines.mjs "$server"
PATH="$server/bin:$PATH" TEST_MACHINE_POLICY=1 modules/den/aspects/apps/_roam-jails/test/browser.sh "$plugin"
```

The browser test needs Chromium and Node with Playwright resolvable. It uses a temporary Pi and no model.
