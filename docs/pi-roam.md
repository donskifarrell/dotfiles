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
For external use, share **only** `modules/den/aspects/apps/_roam-jails/`. Its `plugin.nix` takes
`{ pkgs }` without Den or this profile. See its README. Never publish your built profile.

## Shared instructions

`modules/den/aspects/apps/_roam-profile.py` selects portable headings from `_pi/AGENTS.md`.
It appends role briefs from `_pi/agents/*.md`, generates one slash template per role and adds
optional `_pi/prompts/*.md` templates. Duplicate names fail the build. Keep headings stable or
update the selection. CLI extension calls, routing, tool grants, tokens, MCP and models are not
imported. Slash commands request delegation. They do not enforce roles or change providers.

Home Manager owns `pi/AGENTS.md`, `pi/skills` and `pi/prompts` in XDG config. Do not keep hand edits
there. Only public, non-secret data belongs in these store outputs. Roam reads the server's global
instructions. Skills and slash templates are machine-local. New Local jails get read-only copies
of the two directories as mounts. Existing launchers stay pinned; recreate a jail after a profile
update. SSH machines need their own skills and prompts.

## After a switch

1. Review existing `~/.config/pi` files for conflicts. Do not force overwrites. After your normal
   switch, run `pi-roam apply` on the intended running instance, or start it normally.
2. Check `pi-roam plugin list` for `df.jails`. Check Global → AGENTS.md files, Skills and Prompt
   templates. Keep the server global instructions and user skills/templates on.
3. In a new session type `/scout` with a read-only question. Check `/adversary`, `/fullstack`,
   `/local-worker`, `/ui-designer` and the `@` skills grilling, impeccable, technical-writing, unslop.
4. Create a fresh Local jail, select `/workspace`, disable This device and other unintended machines
   in that project. Verify the same slash commands and skills. No CLI model aliases are implied.

## Build without a switch

From the flake root, once the new files are known to Git:

```bash
plugin=$(nix build --no-link --print-out-paths '.#nixosConfigurations.abhaile.config.home-manager.users.df.programs.pi-roam.plugins."df.jails"')
pi-roam plugin check "$plugin"
modules/den/aspects/apps/_roam-jails/test/browser.sh "$plugin"
```

The browser test needs Chromium and Node with Playwright resolvable. It uses a temporary Pi and no model.
