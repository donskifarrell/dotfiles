# roam-fff

Standalone Pi Roam 1.12 plugin for x86_64 Linux with Nix. See [the tool reference](plugin/README.md).
The directory is self-contained. No Pi CLI installation, model credentials or jail plugin needed.

```nix
let
  runtime = import ./roam-fff/runtime { inherit pkgs; };
  plugin = import ./roam-fff { inherit pkgs runtime; };
in {
  xdg.configFile."pi/plugins/df.fff".source = plugin;
}
```

Install the **built** directory. The source plugin deliberately has no executable path. The helper
uses pinned FFF Node 0.11.0 and native libraries. Supply the same store closure on each machine;
for `df.jails`, pass `helpers = [ runtime ];` to `plugin.nix` and approve a refresh. A missing
helper is an error, never a request to search This device instead.

The worker starts a fixed argv via MachineProcesses. Each call checks Work through the machine's
uploads-folder lookup (no upload) and checks the search switch. One serial queue per worker keeps
one watched index keyed by filesystem ID and cwd. Folder changes, errors, cancellation, worker
shutdown or two minutes idle close it. Machine revocation blocks new calls but is not a process
kill switch. No shared search database. The helper rejects filesystem root, `/home` and home as
search roots and filters symlink results. Only the machine sandbox provides isolation.

Test the built runtime with `node runtime/test.mjs /nix/store/.../bin/roam-fff`. For the optional
jail integration run `test/session.sh SERVER_PACKAGE FFF_PLUGIN JAIL_PLUGIN`. This uses Pi Roam's
scripted model and a temporary server, home and checkout, not a live account.
