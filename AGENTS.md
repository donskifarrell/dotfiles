# CLAUDE.md

Guidance for Claude Code working in this repo.

## Rules:

1. Update CLAUDE.md file as you learn more about the system and architecture. Pay attention to easily forgot details for
   example, how to add or edit secrets.
2. Branch off to a separate document file in docs/ if information is niche or too verbose.
3. Maintain a file that tracks TODOs. Each TODO should contain enough detail (or link somewhere with more detail) on
   exactly what needs to be done. It should be good enough to hand off to another model to execute. The TODO file should
   contain a table with a prioritised list of items to action, along with their status. Many models/humans may interact
   with this file.
4. Start in PLAN mode and only write once ready.
5. Do NOT ask for permissions to read any file and run any script/program that will read files too. You are allowed. You
   can write to any .md file as needed. Only ask for permission to execute Write commands outside the repo.
6. Do NOT stage or commit files in git unless I give permission
7. Comments should be concise with detailed packed. Sacrifice grammar for conciseness.

## Stack

NixOS dotfiles on a **dendritic** flake-parts flake. Configs are built by **[Den](https://github.com/denful/den)**
(bottom-up, feature-based aspects), secrets by **sops-nix**, day-2 remote deploys by **deploy-rs**, and new-host
provisioning by **nixos-anywhere**. (Clan was the previous orchestrator; it has been removed.)

Dendritic principle: **importing a module activates it** — no `enable` flags. Compose reusable _aspects_ into _roles_,
then into per-host configs. Every file under `./modules` is auto-imported (`import-tree`).

## Repo layout

```
flake.nix              just description + inputs + `mkFlake { imports = [ (import-tree ./modules) ]; }`
modules/                everything else, auto-imported as flake-parts modules
  flake-parts/          the flake's own plumbing (NOT Den config): flake-file.nix (inputs →
                          `nix run .#write-flake` regenerates flake.nix; also imports Den's dendritic
                          flakeModule), devshell.nix, treefmt.nix, pre-commit.nix, deploy.nix
                          (deploy-rs nodes from every real host), pkgs.nix (auto-wires pkgs/by-name),
                          den-tree.nix
  den/                  the whole NixOS/HM config Den builds:
    den.nix              global Den defaults (batteries, HM user class)
    hosts/<host>.nix     emits nixosConfigurations.<host> (composes aspects + machine data)
    aspects/             feature modules by category: core, hardware, shell, dev,
                         services, secrets, apps, gaming, virtualisation
    roles/               aspect bundles: default, workstation, dev, desktop,
                         server (headless/BIOS — eachtrach),
                         sandbox.{minimal,dev} (the two scoite guest tiers)
    users/df.nix         the df user aspect (home-manager)
    users/iosta.nix      the scoite-guest-only user: uid pinned 1000 (virtiofs); its tier
                         is chosen per guest host, not here
hosts/<host>/          machine data imported by that host: disko.nix + facter.json
secrets/*.yaml         sops-nix encrypted secrets (shared.yaml = multi-host, <host>.yaml = per-host)
.sops.yaml             sops recipients + creation rules
.mcp.json              Claude Code MCP servers for this repo (nixos = mcp-nixos via `nix run`)
```

An aspect is `den.aspects.<path>.{nixos|homeManager|darwin} = <module>`; reference it in an `includes` list as `<path>`
(e.g. `core.network.openssh`). Files/dirs prefixed `_` are excluded from auto-import.

Put system settings in host `nixos` aspects. Put account settings such as SSH keys, groups, and UIDs in the
`user` class. Do not rely on Den's temporary forwarding of a user's `nixos` settings.

This repo does not project host aspects onto users with `den.batteries.host-aspects`. Include dual-class aspects
on both the host and the user. For example, `services.tailscale` supplies the daemon on the host and the systray
unit in Home Manager.

## Machines

| Host      | System         | Role                                                                                                                                                                                                                                                                                                                           |
| --------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| abhaile   | x86_64-linux   | df's AMD desktop workstation (LUKS root, systemd-boot)                                                                                                                                                                                                                                                                         |
| eachtrach | x86_64-linux   | Hetzner x86 VPS (2 vCPU/4 GB/40 GB) — tailscale **exit node**, headless, no users. Adopted in place from its clan bootstrap 2026-09-04 (not reprovisioned). BIOS boot → `roles.server` (grub, not systemd-boot). Tailscale SSH off, so `ssh eachtrach` / `deploy .#eachtrach` reach the real sshd as **root** over the tailnet |
| (macbook) | aarch64-darwin | (planned) df's MacBook Pro on nix-darwin + homebrew — inputs already kept for it                                                                                                                                                                                                                                               |

## Common commands

```bash
nixos-rebuild switch --flake .#abhaile      # build + activate locally (nh also configured)
nix flake check                              # treefmt + flake-file + deploy-rs deployChecks (the
                                             #   latter re-evaluates every deploy node's toplevel);
                                             #   to fully verify a host, build its toplevel:
nix build .#nixosConfigurations.abhaile.config.system.build.toplevel
nix fmt                                       # nixfmt + nixf-diagnose (+ shellcheck/prettier/…, treefmt)
nix flake update                              # update inputs (commit flake.lock on its own)
deploy .#<host>                               # deploy-rs remote day-2 (nodes auto-generated per host
                                              #   in modules/flake-parts/deploy.nix; magic rollback)
nixos-anywhere --flake .#<host> root@<ip>     # provision a new host (kexec's Ubuntu images into NixOS)
```

## Secrets (sops-nix)

Layout — secrets are declared **next to their consumers**; the base aspect is wiring only:

- `modules/den/aspects/secrets/sops.nix` — base aspect: imports sops-nix + sets the decryption identity. No secrets.
  Include it on every host that consumes any secret.
- `modules/den/aspects/secrets/home.nix` — df's home ssh/git files, **one map line per secret** (yaml key → `$HOME`
  dest); sops.secrets entries, modes, owner and symlinks are all derived from that map.
- `modules/den/aspects/secrets/<host>.nix` — host-only secrets (e.g. abhaile password hashes).
- Service secrets live in the service's own aspect (e.g. `services/tailscale.nix` declares its authkey).

Identities:

- Editing: df's age key at `~/.config/sops/age/keys.txt` (recipient `&admin_df` in `.sops.yaml`). Edit with
  `sops secrets/shared.yaml` / `sops secrets/abhaile.yaml`.
- Each host decrypts with its **own SSH host key**: `sops.age.sshKeyPaths = [ "/etc/ssh/ssh_host_ed25519_key" ]`; its
  recipient is `ssh-to-age < /etc/ssh/ssh_host_ed25519_key.pub` (ssh-to-age + age are in the devshell).
- **Recovery**: if the editor key is lost, any recipient host can still produce a working identity:
  `ssh-to-age -private-key < /etc/ssh/ssh_host_ed25519_key` (run as root on that host).

Recipes:

- **Add a home secret** (2 steps): add the key/value via `sops secrets/shared.yaml`, then one line in the `homeFiles`
  map in `secrets/home.nix`. Derivation: `/run/secrets` name = key with `/`→`-`; only public SSH keys use 0644.
  All other files use 0600; owner df.
- **Add a service secret**: declare `sops.secrets.<name> = { sopsFile; key; … }` in the consuming aspect.
- **Add a host**: `ssh-to-age` its host key → add recipient + (if per-host secrets) creation rule to `.sops.yaml` →
  `sops updatekeys secrets/<file>.yaml` for every file it must read → include `secrets.sops` in the host.

Gotchas (easy to forget):

- Password hashes need `neededForUsers = true` (decrypted early to `/run/secrets-for-users`; owner/mode forced to root).
- `boot.initrd.systemd.emergencyAccess` takes a **literal hash string** baked into the initrd — it cannot be a sops path
  (lives in `hosts/abhaile.nix`).
- NEVER manage a host's own `/etc/ssh/ssh_host_ed25519_key` via sops — it's the key sops-nix decrypts with.
- Tailscale auth keys expire (~90d). Already-joined nodes stay connected; mint a fresh key only for new joins.
- Flakes gotcha: `git add` new files before building/evaluating, or the flake won't see them.
- **eachtrach is deliberately NOT a recipient of `shared.yaml`** — it is internet-facing, and a recipient there can
  decrypt df's GitHub ssh private keys. Its one secret lives in `secrets/eachtrach.yaml`. Keep it that way; if it ever
  needs something from shared.yaml, move that value to its own file rather than adding the recipient.

## Host security

[Desktop recovery](docs/disaster-recovery.md) uses `tools/recovery` in place of the private BBM input. Do not deploy that override. The desktop requires sudo authentication with a 15-minute cache. Only root has Nix daemon trust. Host SSH permits tailnet and local VM access. The VPS retains public key-only SSH. Add new tailnet ports to the relevant host interface rules. In documentation, replace `example.ts.net` with the actual MagicDNS suffix.

[Host security tools](docs/host-security.md): abhaile's daily `vulnix-scan` user timer scans both active closures locally; the dotfiles devshell menu also lists `vulnix`. Only eachtrach adds an SSH Fail2ban jail and a local-only CrowdSec detector; the latter must not claim BBM's port 8080.

## eachtrach — Hetzner VPS / tailscale exit node

Headless x86 VPS, **adopted in place** on 2026-09-04 from its 2025-10-26 clan.lol bootstrap — it was never
reprovisioned, so `hosts/eachtrach/{disko.nix,facter.json}` describe a disk that already exists (both recovered verbatim
from `git show 220c93e^:machines/eachtrach/…`; the derived partlabels were checked against the live
`/dev/disk/by-partlabel` before deploying). Composed from `roles.server` + `services.tailscale{,.exit-node}` +
`secrets.{sops,eachtrach}`. Deploy with `deploy .#eachtrach`.

Gotchas (easy to forget):

- **Tailscale SSH is OFF here** (`services.tailscale.no-ssh`), and that is load-bearing. While it was on, tailscaled
  intercepted port 22 on the tailnet ip before sshd saw it and applied the tailnet ACL: `ssh eachtrach` tried user `df`
  and was denied outright, root was gated behind an interactive "visit this URL" browser check, and that same check hung
  non-interactive `deploy` (which is why deploys briefly used the public ip instead). With it off, port 22 on the
  tailnet is the real sshd — plain key auth over WireGuard — so both `ssh eachtrach` and `deploy .#eachtrach` use the
  bare name. Cost: no browser-auth fallback; recovery is the ssh key or Hetzner's web console.
- **Turning a tailscale pref off needs `--flag=false`, not the absence of a flag** — prefs persist in
  `/var/lib/tailscale`. And `tailscale set --ssh=false` **exits 1** without `--accept-risk=lose-ssh` ("you are connected
  using Tailscale SSH…"), which it raises even when the caller is not on a Tailscale SSH session. A non-zero exit from
  `tailscaled-set.service` fails activation, so omitting it makes every deploy of this host roll back.
- **`ssh eachtrach` needs `User root`** — the host declares no users. That block lives in `core.network.ssh`
  (`settings."eachtrach".User = "root"`), so it reaches `~/.ssh/config` only after a `nixos-rebuild switch` on abhaile.
- Creating `/etc/ssh/ssh_host_ed25519_key` during the adoption also made **Tailscale SSH switch from its own
  self-generated host key to the machine's real one**, so a stale `known_hosts` line for the tailnet IP caused a REMOTE HOST IDENTIFICATION HAS CHANGED warning. Cleared 2026-09-05 with `ssh-keygen -R`.
- **Exit-node advertisement is `extraSetFlags`, never `extraUpFlags`.** `tailscaled-autoconnect` returns the moment the
  backend state is `Running`, so on an already-joined node an `extraUpFlags` entry is never applied. `extraSetFlags`
  becomes `tailscaled-set.service` — a `tailscale set …` that runs every activation and is idempotent.
- **No `networking.nat`.** tailscaled does its own exit-node SNAT (`ts-postrouting` … `-j MASQUERADE`, NetfilterMode=2);
  `useRoutingFeatures = "both"` supplies the forwarding sysctls. Adding networking.nat would be a second, conflicting
  NAT — and the uplink is `enp1s0`, not the `eth0` the old dead code guessed.
- If eachtrach stays reachable and advertises the exit node but client internet stalls after a deploy, verify the
  forwarding sysctls and `ts-forward`/`ts-postrouting`, then restart `tailscaled` on eachtrach and reselect it on the
  client. This cleared the 2026-09-14 incident; verify table 52's default route and the public egress IP.
- **`facter.detected.dhcp.enable` must be forced back on** (`hosts/eachtrach.nix`). The shared `hardware.facter` aspect
  turns it off for abhaile's sake (NetworkManager drives that host); eachtrach gets its address from exactly that
  module, so without the `mkForce` the box comes up with **no default route**. Hetzner hands out a /32 whose gateway is
  off-prefix, so keep `networking.useNetworkd = true` too — that is what the box already ran.
- **`system.stateVersion` needs `lib.mkForce "25.11"`** — `core.stateVersion` sets 26.11 as a plain definition.
- `roles.server` excludes `core.home-manager` as well as `core.systemd.boot`: with no users declared, Den's home-manager
  battery never imports the HM NixOS module, and `core.home-manager`'s settings then fail to evaluate.
- nixpkgs removed the scripted initrd (setting `boot.initrd.systemd.enable` is now an eval error). eachtrach was adopted
  on a scripted initrd, so its first reboot after deploying past that is its first systemd-initrd boot — reboot it
  deliberately with Hetzner's web console at hand.
- **First switch off a 25.11 clan system fails once**, on `Failed to reload user unit dbus-broker.service` → "user
  activation for root failed" → deploy-rs rolls back. 25.11→26.11 swaps dbus-daemon for dbus-broker, and activation
  tries to _reload_ root's user dbus-broker before it is running. **Just run `deploy` again** — it succeeds. Watch out
  for the in-between state: the rollback leaves the new system running with the profile pointed at the old generation.
- The machine's ssh host key predates the adoption. It lived only on a clan tmpfs (`/run/secrets/vars/openssh/…`), and
  was copied to `/etc/ssh/ssh_host_ed25519_key` so sops-nix could use it — so the **fingerprint never changed**, and
  `age16fyjpn3uu2qyp824tnn5aw0hg9d642qe8llj9xl3lpcfc77ysczqxghhgw` in `.sops.yaml` is derived from it.
- Adoption dropped the clan-era caddy site, the `gh_deployer` SFTP user and the `mise` account. Declaring no users
  removes users NixOS used to manage — `mutableUsers = true` protects _unmanaged_ accounts and passwords (root's
  password, the only way into Hetzner's web console, survives), not ones this config stopped declaring. Home directories
  are never deleted by user removal; `/srv/www` is still on disk, unserved.

## Obsidian vault + sync + vault agent (abhaile)

**Full reference: [docs/obsidian.md](docs/obsidian.md)** — vault `~/vaults/main` (registered by `apps.obsidian`; `drop/`
= phone/agent exchange folder), Syncthing to the Android phone (`services.syncthing`, runs as df, declarative
`.stignore` excludes `.git`), obsidian-git plugin (installed manually — HM plugin installs are store symlinks that break
sync to Android) pushes to a private GitHub repo, and the isolated agent = `scoite ~/vaults/main` (abbr `vault-agent`;
the vault is the guest's only writable host view). Follow-ups + phone→agent/Telegram sketches: TODO.md item 17.

## Jailed Pi (abhaile)

[docs/jailed-pi.md](docs/jailed-pi.md) — `pi` selects dotfiles, BBM, CAD (`~/dev/glasses-case`: openscad, uv+build123d wheels via an `LD_LIBRARY_PATH` uv wrapper, prusa-slicer CLI) or basic tooling from the launch directory. Full writable shared `~/.pi`; no host Nix daemon. Use scoite for full Nix builds or a separate trust boundary. Any dir under home/`/tmp` except home itself and secret stores (`~/.ssh`, `~/.gnupg`, `~/.config/sops`, keyrings + parents). **herdr-core socket + `hc` are bound in when a core runs, so `hc run` escapes the jail** (df's choice; no longer needed for delegation). Every jail also has headless Chromium + Playwright/Chrome DevTools MCP (temp profile, no host browser data) and full repo git (no ssh agent; worktrees under `<repo>/.worktrees/`).

**Pi config** ([docs/pi.md](docs/pi.md)): `apps.ai-tools` copies `modules/den/aspects/apps/_pi/` into `~/.pi/agent` on
every switch (copies, not symlinks: the jail sees only its own store closure) and jq-merges `_pi/settings.json`.
CLI subagents use `route/frontier` except `local-worker`. Only Glimmer IQ3_S can run locally for delegation.
Roam uses the shared delegation instructions, not CLI routes. Launcher gives each jail its own pi-fff LMDB slot (PID-2 collision). `_pi/packages/providers` = local pi-autoresume fork + usage polling/handoff. User goals
live in `_pi/AGENTS.md`. Edit `_pi/`, never the copies.

For Android access, follow [Android over Tailscale](docs/pi-roam.md#android-over-tailscale). Keep Pi on loopback.

**Pi Roam** ([docs/pi-roam.md](docs/pi-roam.md)): `apps.pi-roam` packages the server. `apps.pi-roam-extensions`
installs trusted plugins and a generated CLI profile subset in `~/.config/pi`. Edit `_pi/`, not the output. Local jail
machines are separate from the CLI launcher. The packaged server requires opt-in for other inherited machines. The standalone `_roam-fff/` plugin
runs native searches on the selected machine only. `_roam-llama-discovery/` supplies the local model provider.
Remove its manual source before the first switch. See the migration order in `docs/pi-roam.md`. Use Refresh jail after profile or helper changes.
See [Messages and Vulnix](docs/pi-roam.md#messages-and-vulnix) for the owner-only scan page and message shortcuts.
Local jails use the restricted [jail manifest](modules/den/aspects/apps/_roam-jails/README.md#repository-manifests).
They do not share the CLI jail network. See the [proxy and Nix store limits](modules/den/aspects/apps/_roam-jails/backend/README.md#network).

## Sandboxed microVMs for agents — `scoite` (abhaile)

**Full reference: [docs/microvm-sandbox.md](docs/microvm-sandbox.md)** — `scoite` (alias `sc`)
`new|start|stop|rm|rename|ssh|creds|list|resize|expose|unexpose`, **two** guest types (`minimal` / `dev`, one Den host
each in `hosts/scoite.nix`, tiers in `roles/sandbox.nix`), guest user `iosta`, `/workspace` the only writable host
channel. An instance is `scoite-<name>` everywhere: state dir, ssh alias, systemd unit, guest hostname, mDNS name.
Per-instance state lives in `~/.local/state/scoite/<name>/` (a `config` file plus two sparse volumes: the nix store
overlay and a persistent `/home/iosta`).

The 2026-08-24/25 rework (rename from `sandvm`, two types, bridge networking + `.local` names, LAN exposure, live config
propagation) is tracked step by step with its verifications in [TASKS.md](TASKS.md); goals in [GOAL.md](GOAL.md). Parts
of both files describe omp and paseo, which were dropped on 2026-09-08 — read them as history.

Gotchas (easy to forget):

- **Nothing per-instance may enter the guest's `system.build.toplevel`** — that invariant is what lets every sandbox of
  a type share one built closure. Per-launch values (workdir, ports, cpu/mem, disk sizes, MAC, credential paths) may
  only touch `microvm.*` options that end on qemu's command line. The guest hostname is the static string `sandbox` for
  exactly this reason; the real name arrives as a boot credential.
- `scoite` is home-manager-installed: edits to `pkgs/by-name/scoite/package.nix` need a `nixos-rebuild switch` before
  they reach `$PATH`.
- **Two NICs.** `eth0` is SLIRP and keeps the default route: guests reach abhaile at `10.0.2.2` (llama-server :8080,
  harmonia :5000 — unsigned by design). `eth1` is a tap on the host bridge `scoitebr0` (10.77.0.0/24, DHCP + `ip rule`
  beating tailscale's table 52) and exists so a guest has an inbound address and an mDNS name. Restarting
  `scoite-bridge.service` must never delete the bridge — that detaches every running guest's tap.
- **`scoite-<name>.local` resolves from abhaile** (guest `systemd-resolved` publishes, host avahi + `nssmdns4` resolve).
  Nothing is reachable from the LAN unless you say so: `scoite expose --lan <port>` installs an iptables DNAT via the
  root helper `scoite-lan`, recorded per instance and re-applied on start. With a tailscale exit node selected, LAN
  reachability also needs `--exit-node-allow-lan-access` (now set in `services/tailscale.nix`).
- Credentials reach the guest as qemu `fw_cfg` systemd credentials, never through `/nix/store`: pass **string** paths,
  never Nix path literals, or the file gets copied into the world-readable store at eval time.
- Git auth in a guest = **forwarded ssh-agent + `~/.ssh/sshconfig.local`**. The alias config and the _public_ halves of
  the keys it names ride in as the `SSH_CONF` credential; private keys never do. A remote using a bare `github.com` URL
  works either way — one using `<acct>.github.com` needs that config. GitHub only accepts the user `git`: every alias
  block carries `User git` (added 2026-08-28) so the bare `ssh -T <alias>` forms work, not just `git@<alias>` remotes.
- **`nix`/`devenv` fetches use libgit2, which reads only `~/.ssh/known_hosts`** — not `/etc/ssh/ssh_known_hosts`, where
  `programs.ssh.knownHosts` puts the guest's pinned github key. Combined with df's
  `url."git@github.com:".insteadOf = "https://github.com/"`, every `github:` flake input goes out over ssh, so a guest
  with no `~/.ssh/known_hosts` fails to lock a single input with the misleading
  `connecting to remote 'https://…': invalid or unknown remote ssh hostkey` (libgit2's `GIT_ECERTIFICATE` text — it is
  not a CA/TLS problem, and `SSL_CERT_FILE` does nothing). A tmpfiles `C` rule now seeds that file; see
  docs/microvm-sandbox.md.
- Running sandboxes don't pick up _system_ config changes — stop and start them. **Host identity is the exception**:
  `scoite creds [<name>|--all]` re-pushes agent.env, ssh config and gitconfig into a _running_ guest, and runs on every
  `scoite ssh` plus a 10-min host timer. New guest shells only.
- **A guest must never be interrupted while Nix substitutes into its store overlay.** Nix deletes a path before
  re-extracting it, and through an overlay that leaves an opaque upper directory hiding the host's intact copy — so a
  half-finished substitution replaces working binaries with truncated ones (no coreutils, `ETXTBSY` on exec, a
  `nix-store` that SIGBUSes on its own libraries). Recovery is discarding `nix-store-overlay.img`, not repair from
  inside. Two guards, both required, both in `microvm-guest.nix`: `register-nix-paths` seeds the guest Nix db from the
  cmdline `regInfo=` at boot so activation has nothing to substitute (nixpkgs ships this only in `qemu-vm.nix`, which
  microvm.nix does not import), and `TimeoutStartSec` is forced to `infinity` on `home-manager-iosta` because
  home-manager hardcodes 5m and its SIGTERM is what triggered this on 2026-09-08. Details: docs/microvm-sandbox.md.
- Guest-side installers called from systemd units need **absolute store paths** — a unit's PATH has no
  `/run/current-system/sw/bin`, and the failure is a swallowed "command not found" at boot while the push path works.
- **omp and paseo were dropped on 2026-09-08** (df moved to `pi` + `herdr`). Gone with them: the
  `dev.tools.omp-auth-broker` aspect and its shared-Anthropic-credential broker on `:8765`, `dev.tools.paseo` and its
  `:6767` daemon in every `dev` guest, the sandbox `omp` wrapper, the host→guest omp-config 9p share, and the generated
  guest `models.yml`. A guest agent's own credentials now come from `~/.config/scoite/agent.env` (cloud keys), the
  CLAUDE_CREDS credential (claude-code), or a `scoite bind ~/.pi` for pi's config — nothing brokers them any more.
- Model ids/context sizes for llama-server are generated from `modules/den/aspects/services/_llm-models.nix` — edit
  that, not `services/llm.nix`. `guestBaseUrl` there (`http://10.0.2.2:8080/v1`) is what to point a guest-side agent at
  by hand; nothing generates guest agent config from it any more.
- `llmfit` (model-vs-hardware sizing TUI) is installed by the same aspect and **pinned ahead of nixpkgs** by the overlay
  in `services/_llmfit.nix` (nixpkgs lags). Bumping it means version + src hash + `cargoDeps` hash — NOT `cargoHash`,
  which `buildRustPackage` reads off `args` so `overrideAttrs` can't reach it. Recipe: docs/llm.md.
- **systemd caps an fw_cfg credential at 1 MiB and drops a larger one silently** — the reason the (now removed) omp
  config travelled on a 9p share instead. Any future host→guest config tree bigger than a few hundred KB needs the same
  treatment; `scoite bind` is the ready-made answer.
- A guest login **waits** for `scoite-workspace-init` (the boot-time devenv/flake pre-build) instead of racing it — two
  concurrent devenv evaluations of the same `/workspace` fail. Also: `setcap` on a workspace file cannot work
  (unprivileged virtiofsd, no `security.capability` xattr).
- `scoite bind <host-dir> [<guest-dir>]` shares an extra host folder into a guest, live both ways (virtiofs, uid
  passthrough) — e.g. `~/.pi` <-> `/home/iosta/.pi`. **Four fixed slots**, applied at boot (bind/unbind needs a
  stop/start), `--ro` enforced host-side by virtiofsd. The slots exist to keep the single-closure invariant: a share's
  `mountPoint` is in the toplevel but its `source` is not, so the host paths stay on qemu's command line and the guest
  destinations arrive as the `BINDS` credential. Unused slots still get a virtiofsd (qemu will not start without the
  socket) pointed at an empty read-only placeholder. Slot count lives in **two** places that must agree: `bindSlots`
  (microvm-guest.nix) and `BIND_SLOTS` (pkgs/by-name/scoite/package.nix). It is the one deliberate hole in "workspace is
  the only writable host channel" — credential paths are refused without `--force`.
- `dev` guests carry a headless Android toolchain (`dev.lang.android`: JDK 17, Gradle 8.9 via `mkGradle`, SDK 35,
  build-tools 35.0.0, adb; `GRADLE_OPTS` points AGP at the SDK's patched aapt2). No USB in guests: reach a phone with
  Android Wireless debugging (`adb pair <ip>:<pair-port>` then `adb connect <ip>:<port>`). adb keys live in the guest
  home, so re-pair after `scoite rm`. Or run `android-emulator` on abhaile (`dev.tools.android-emulator`, host-only:
  Android 35 x86_64 on KVM, AVD in `~/.android/avd`) and `adb connect 10.0.2.2:5555` from the guest — every running
  guest can reach that loopback port, so stop it when done.
- herdr is back in both `roles.dev` (abhaile) and the `dev` sandbox tier, with `dev.tools.herdr.autostart`: an
  interactive `ssh scoite-<name>` `exec`s straight into herdr, so detaching ends the ssh session. A non-herdr shell (the
  serial console, a VS Code terminal) still lands in a plain fish in `/workspace`.

## Herdr phone app (herdr-core)

**Full reference: [docs/herdr-mobile.md](docs/herdr-mobile.md)** — `dev.tools.herdr` also installs `herdr-core`
(`hc`) on abhaile + `dev` guests. Separate runtime from the herdr TUI: TUI panes never reach the phone, only `hc run`
terminals. Phone → abhaile over Tailscale SSH; guests via `hc machine add scoite-<name>` on abhaile (hub).

## Collie — herdr on the phone, from a sandbox

**Full reference: [docs/collie.md](docs/collie.md)** (setup guide incl. phone + voice). `dev.tools.collie` puts the
`collie` binary (flake input `collie`, `flake = false`, upstream's `packaging/nix/collie.nix` on our nixpkgs) and a
machine `~/.collie/config.toml` in every `dev` guest; it stays inert until `collie start` in that guest. The front door
is abhaile's own `tailscale serve`, opened per sandbox with `scoite expose <name> --tailnet <port>`. The guest never
joins the tailnet.

Gotchas (easy to forget):

- The guest bridge binds **`10.0.2.15`** (SLIRP, `allow_non_loopback_bind`). On loopback, qemu's hostfwd could not
  reach it. On the `scoitebr0` address, other guests could.
- `COLLIE_PUBLIC_HOSTS` must equal `abhaile.example.ts.net:<tailnet port>` exactly, port included. It is
  per-guest, in `~/.config/collie/.env`, never in the shared closure. `COLLIE_TRUSTED_USER` is ignored under
  `skip_serve`, so pairing is the gate.
- Guests set `users.users.iosta.linger = true`. Without it, detaching herdr ends the ssh session, and the user manager
  then stops collie.
- Tailnet HTTPS certs must be on (admin console). `scoite expose --tailnet` refuses otherwise.

## bbm — personal finance app on eachtrach

**Full reference: [docs/bbm.md](docs/bbm.md)** — BBM (Go API + React SPA) from `~/dev/bbm`, tailnet-only at
`http://eachtrach.example.ts.net`, behind caddy (`/bbm.*` → the API, everything else the SPA). Deploy with
`bbm-deploy` (wraps deploy-rs; overrides the `bbm` flake input from a local checkout, so flake.lock is not rewritten per
deploy). Own user/group `bbm`; a separate read-only `bbm-backup` account exists purely for abhaile's nightly pull into
`/var/lib/bbm-backup`.

Gotchas (easy to forget):

- The `bbm` flake input is the **GitHub remote**, pinned in `flake.lock`; `bbm-deploy` overrides it with a local checkout
  per invocation. It deploys committed HEAD unless `--dirty` is explicit, so the lock can lag what is running —
  `nix flake update bbm` makes them agree. The pin must expose every referenced package, including `bbm-agent`.
- **Never change the input override to `path:`** — `path:` copies the worktree verbatim, which would put bbm's plaintext
  `.env`, bank files and `node_modules` into the world-readable nix store. The git flakeref honours `.gitignore`.
- App secrets are in `/run/secrets/rendered/bbm.env`, read via `ENV_FILE`, so they stay out of `systemctl show` and
  `/proc/<pid>/environ`. The Node agent cannot parse `ENV_FILE`; its separate `EnvironmentFile=` contains only the
  shared `AGENT_SECRET`. Add/rotate in `secrets/eachtrach.yaml`; restart both units when that token changes.
- **Env layering: base (`ENV_FILE`) → `.env.$ENV` overlay → exported vars, later wins.** The overlay is looked up in
  `dirname(ENV_FILE)`, so `.env.prod` is a _second_ sops template rendered beside `bbm.env` (0444, no secrets) — it is
  rendered, not copied, because `~/dev/bbm/.env.prod` is gitignored and holds a bot token. `ENV` must be exactly `prod`;
  `production` finds no overlay and says nothing. Never set a key in both the unit's `Environment=` and the overlay —
  exported wins, so the overlay line is dead. `bbm-deploy` warns on keys in `~/dev/bbm/.env.prod` that
  `services/bbm.nix` never mentions.
- Stored statement files are **0750/0640** so `bbm-backup` can read them; the backup pull uses `-rlptD` (not `-a`) so
  the copy lands root-owned on abhaile.
- **LLM sidecar** `bbm-agent.service` is loopback `:8093`; its tools call bbm on `:8094`. It runs as `bbm`, with 0700
  state in `/var/lib/bbm-agent` (owner SQLite files + subscription `auth.json`), and uses `openai/gpt-6.1-sol`. It needs
  internet egress and V8 JIT. `AGENT_ADMIN_USER_IDS` starts empty: add the web-displayed user id, deploy, then sign in
  under Analysis settings → AI provider. This state is not in the existing BBM backup.
- `bbm-deploy` also exists **inside `dev` sandboxes** as a relay to abhaile's (ssh `df@10.0.2.2` + forwarded agent);
  works only while df is attached. Details: docs/bbm.md "Deploying".
- **One Telegram token = one poller.** The `scoite-bbm` sandbox runs a dev server on the same token from
  `~/dev/bbm/.env` → `409 Conflict` on both. Give production its own bot.
- Runs on plain **HTTP** over the tailnet (firewall, not binding, is the enforcement — `allowedTCPPorts = [ 22 ]` plus
  a tailnet-only HTTP rule). Moving to a real ts.net cert = `useTLS` in `services/bbm.nix` +
  `services.web.caddy.tailscale-tls`, and the tailnet HTTPS toggle must be on.
- Testing public reachability **from abhaile is inconclusive** — abhaile uses eachtrach as its exit node, so a curl to
  its public IP goes down the tunnel and is accepted.

## Transmission (abhaile)

[docs/torrents.md](docs/torrents.md) — `pkgs.transmission_4-gtk` in the workstation media bundle; no daemon/autostart/
web UI. Mutable `~/.config/transmission/settings.json` sets downloads to `~/Downloads/transmission` (including the
configured optional incomplete subfolder), RPC and UPnP/NAT-PMP off. Configure these preferences on a fresh HOME;
never make the whole settings file an immutable HM symlink. Close the app before edits. Public peers see the routed
public IP; no VPN/kill switch configured. Downloads are not automatically shared by quest-video.

## Quest 3S PC VR (abhaile)

**Full reference: [docs/vr.md](docs/vr.md)** — host-only `apps.gaming.{steam,alvr}` includes, ALVR over Wi-Fi or USB,
matching headset APK, SteamVR launch-option workaround and manual acceptance checks. `adb` already comes from
`dev.apps`; systemd uaccess grants USB access to the active local session (no removed `programs.adb` / `adbusers`).
Looking Glass development setup is documented/deferred, not installed; keep the RX 9070 on Linux, not VFIO.
ALVR's mutable web server port is 18082 on df's profile: wildcard 8082 conflicts with scoite's per-guest loopback
forwards (8080–8089); do not open the dashboard port in the firewall. Skip ALVR's in-app firewall setup (Nix owns the rules); SteamVR's pkexec/CAP_SYS_NICE setup warning has a NixOS
bubblewrap limitation, not a reason to weaken permissions. Details and the vrmonitor launch workaround: docs/vr.md.

**Quest video share:** [docs/quest-video.md](docs/quest-video.md) — `services.quest-video` on abhaile: miniserve
read-only WebDAV, `http://192.168.178.28:18083/`, anonymous, `~/Videos/VR` only. Manual-start, LAN/interface restricted,
no uploads/deletion/hidden files/symlinks/transcoding. Activated; PROPFIND/range streaming/readonly mount verified.
Native headset player handles projection; browser player removed. Files now directly below `/` (not `/videos/`).
The same start command also starts a password-protected read-only SMB share `\\192.168.178.28\quest` for DeoVR (user df,
with a separate password set by `sudo smbpasswd -a df`; no nmbd/wsdd announcement). The start/stop coupling uses
`samba.target` `wantedBy = mkForce []` plus `PartOf`. Never enable nmbd/wsdd or guest access.
DHCP changes need an aspect edit/rebuild. Never expose globally or put unrelated private files in its root.

## Local LLM inference (abhaile)

**Full reference: [docs/llm.md](docs/llm.md)** — benchmark numbers + what they mean per use case, llama-server parameter
research, model recommendations, re-bench protocol. Config: `services.llm` aspect (+ `hardware.gpu.rocm` diagnostics).
Summary: llama-server + **Vulkan** backend (won on-box benches; ROCm kept installed — wins MoE prompt processing),
router mode serving multiple models on `127.0.0.1:8080` (OpenAI-compatible), models in `/var/lib/llm/models`. Ollama
dropped (slower, measured); vLLM skipped (RDNA4 kernel gap, vllm-project/vllm#28649).

Gotchas (easy to forget):

- Models must NOT live in `$HOME` — the service is DynamicUser + `ProtectHome=true`.
- Device 0 = RX 9070, device 1 = Raphael iGPU in both stacks — always pin (`--device Vulkan0` / `-dev ROCm0`).
- `/dev/kfd` + `/dev/dri/renderD*` are 0666 → no video/render group plumbing needed, even for DynamicUser services.
- ROCm ≥7.x has **native gfx1201** kernels (no `HSA_OVERRIDE_GFX_VERSION`); `llama-cpp-rocm` is binary-cached.
- Re-benchmark after `nix flake update` (protocol in docs/llm.md; follow-ups in TODO.md).
- llama.cpp is pinned ahead of nixpkgs by `services/_llama-cpp.nix` (both backends; `npmDepsHash` is a `lib.fakeHash` placeholder until the first build). Pi runs overnight benches through the host command `llm-bench` (docs/llm.md).
- Inference is **manual-start only**: `sudo systemctl start llama-cpp` when needed, `sudo systemctl stop llama-cpp`
  before gaming. Restart is not a gaming guard: the next API request can reload a model.

## Rex for Mac in a macOS VM (abhaile)

**Full reference: [docs/rex-macos.md](docs/rex-macos.md)** — `rex-mac` (or the "Rex (macOS VM)" app entry)
starts a reims-vgpu QEMU macOS 26 guest (`rexmac`) whose only job is Rex.app; Rex's sessions run on abhaile's own
Rex server. Imperative, outside Nix: scripts in `tools/rex-mac/`, state in `~/.local/share/rex-mac/`, build in
`~/dev/reims-vgpu`.

Gotchas (easy to forget):

- Metal is the hard requirement (Rex = libghostty). Only reims-vgpu's paravirtual GPU gives a QEMU macOS guest
  Metal here; quickemu/OSX-KVM's emulated GPUs fail with `NoMetalDevice`, and macOS has no RX 9070 driver.
- Always run `reims-ctl` via `tools/rex-mac/reims-ctl`: bare, it finds no GPU (ICDs under
  `/run/opengl-driver/share`) and QEMU can't dlopen libvulkan. Rebuild/update only inside its `nix-shell`.
- Host↔guest Rex link = 2nd NIC `restrict=on` + slirp `guestfwd` 10.0.3.100:7297 → `tools/rex-mac/bridge` →
  `/run/user/1000/rex/server.sock` (peer-cred auth). No host listener; but the guest can run anything as df.
- Guest sshd is key-only on `127.0.0.1:2242` because scoite guests reach host loopback via SLIRP 10.0.2.2.
- Not a per-window "Coherence" mode: one host window = Rex fullscreen. The window grabs all keys; Ctrl+Alt+Super
  releases them. Clipboard is a text-only xclip/pbcopy poll loop (`tools/rex-mac/clip`).
- macOS runs outside Apple's licence (non-Apple hardware); guest password is in `~/.local/share/rex-mac/`.

## nixpkgs wiring (single source since 2026-07-03)

Hosts build **entirely** from `inputs.nixpkgs` (Den does `pkgs = inputs.nixpkgs.legacyPackages`, and nixosSystem modules
come from the same node). `nixpkgs` and `nixpkgs-unstable` both point at the **FlakeHub weekly**
(`DeterminateSystems/nixpkgs-weekly` — nixpkgs-unstable snapshots with a supply-chain cooldown), so host
modules/packages and every input's `follows` come from one source; the host runs a 26.11-pre release string. Before
2026-07-03 `nixpkgs` was 26.05-chilled, which made host _module shapes_ stable-era while docs/search showed unstable —
that skew is gone. Two gotchas:

- flake-file cannot render a root-level `follows` (`url` is non-nullable), so the weekly URL is **duplicated** in
  `flake-file.nix`; a full `nix flake update` keeps both nodes in lockstep — never update one alone.
- search.nixos.org's "unstable" index lags the FlakeHub weekly; verify option shapes against the locked store path
  (`nix eval --raw --impure --expr 'toString (builtins.getFlake "/path").inputs.nixpkgs'`) when it matters.

## Native build toolchain (`dev.tools.cc`)

`make`/`cc`/`g++`/`ar`/`pkg-config` reach df's PATH from `modules/den/aspects/dev/tools/cc.nix` (in `roles.dev` since
2026-09-02) — NixOS has no global build-essential, so anything that falls back to compiling from source
(`node-gyp rebuild` when no prebuilt binary matches, `pip install` of an sdist, …) fails with a bare `not found: make`
until this aspect is present. `roles.sandbox.dev` installs the same set on its own `nixos` side for guests.

- Prefer this over a one-off `nix shell nixpkgs#gnumake nixpkgs#gcc`: the compiled addon keeps an rpath into whichever
  gcc built it, and an ad-hoc shell's store path is not a GC root — the next `nix-collect-garbage -d` breaks the
  already-installed addon at runtime.
- It is a fallback, not a substitute for per-project toolchains in `devenv.nix`/`flake.nix`.

## Conventions

- **Before finishing any change, run `prek run --all-files`** (works in the jailed Pi; same `treefmt --fail-on-change` as the commit hook). It includes shellcheck on every `*.sh`: quote variables, `cd … || exit`, use `_` for unused loop variables. Run it again until it changes nothing.
- treefmt: `nix flake check` runs a strict nixfmt; if `nix fmt` leaves `_:\n{}` expanded, hand-collapse to `_: {}` (what
  the check wants) and re-run `nix fmt`.
- **VSCode claude-code extension**: it ships its own generic-linux `resources/native-binary/claude`, unrunnable here (no
  nix-ld on abhaile — `/lib64/ld-linux-x86-64.so.2` is nixpkgs' stub-ld). `claudeCode.claudeProcessWrapper` is spawned as
  `<wrapper> <that binary> <real args>`, i.e. it is an FHS-runner hook, **not** a "use this claude" setting — pointing it
  at the nix `claude` fed the binary path in as a prompt and the panel came up logged out with the auth code rejected.
  `dev/vscode.nix` installs `~/.local/bin/claude-code-vscode` (`shift; exec …/bin/claude "$@"`) and points the setting
  there, so the flake-tracked CLI (`apps.ai-tools` → `inputs.nix-ai-tools`, moves on `nix flake update`) runs instead.
  Also: claude's native self-installer leaves `~/.local/bin/claude` → `~/.local/share/claude/versions/<v>`, which shadows
  the nix wrapper in PATH and dies with the stub-ld message — delete both.
- `pkgs.formats.json.generate` is `__structuredAttrs`, so its value may not carry string context: no store paths in the
  generated VSCode settings.json. Link a script into `$HOME` and reference that path instead.
- Keep `nix flake update` as its own commit so it can be reverted independently.
- `wl-copy` on GNOME maps a 1px focus-stealing window (Mutter has no data-control protocol); pop-shell would tile it
  and resize the terminal on every herdr copy. `services.gnome` floats it via a HM-owned, read-only
  `~/.config/pop-shell/config.json` — add float exceptions there, not in pop-shell's dialog. Pop-shell reads the file
  only when its `Ext` object is first built: disable/enable reuses it, so changes need a log out/in.
