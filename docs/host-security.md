# Host security tools

**Vulnix** runs daily on abhaile, the build machine for both hosts. The dotfiles devshell `menu` also lists `vulnix`. For a one-off scan as an ordinary user:

```sh
vulnix --closure /run/current-system                              # workstation
vulnix --closure "$(ssh eachtrach readlink -f /run/current-system)" # deployed VPS
```

Only the `readlink` runs remotely. Both scans check runtime dependencies, not old generations or build inputs. The first run downloads NIST CVE feeds and builds `~/.cache/vulnix`; no scanner or feed cache is needed on the small VPS. The VPS scan requires the exact deployed output and its derivations in the workstation store. If garbage-collected, rebuild the deployed revision (including any BBM input override); do not substitute today's HEAD.

Read stderr as well as the report: missing derivations limit coverage, especially in a deployment-only store; `-v` gives more detail. A nonzero exit can mean findings **or** a scan error. Matches use package names/versions and may miss backports or report patched packages. Verify findings against the locked package before updating; a clean report is not an attestation.

### Daily reports on abhaile

`vulnix-scan.timer` runs in df's systemd **user** manager, around midnight local time (up to one hour of jitter). A missed run catches up when the timer next starts. Vulnix checks the NIST feeds as part of the scan, shares df's cache across both hosts and can reuse data refreshed within the previous two hours. Daily runs normally fetch only the modified feed; waiting seven days can require checking all archives again.

```sh
systemctl --user list-timers vulnix-scan.timer
systemctl --user start vulnix-scan.service           # same scan and report as the timer
journalctl --user -u vulnix-scan.service -n 50
```

Private reports live in `$XDG_STATE_HOME/vulnix-scan/` (normally `~/.local/state/vulnix-scan/`). Each host has a JSON file with its last completed scan time, exact closure, findings and `skipped_paths`. A nonzero count means missing derivations prevented complete coverage, even when there are no matches. A new package/CVE pair or an increased skip count triggers a local desktop notification; unchanged findings do not. An SSH, feed or scan failure creates a separate `<host>.error.json`, marks the service failed and triggers a single failure notification. Per-host scans time out after 90 minutes; the unit’s failure handler also covers a killed or unstartable scanner. It never replaces a successful report with “clean”. Desktop notifications require an available notification daemon; the reports persist without one.

The timer uses df's existing noninteractive SSH access and requires an already trusted host key. It neither installs credentials nor accepts new host keys. If only the VPS scan fails, check `ssh -o BatchMode=yes -o StrictHostKeyChecking=yes eachtrach readlink -f /run/current-system` and whether that output is still in abhaile's store. Do not copy a root key into the service.

### Collect evidence before proposing a patch

On **abhaile**, from the dotfiles root, run `vulnix-evidence` in the devshell (or `python3 tools/vulnix-evidence.py`). No sudo, SSH, new scan, build, listener probe or upload. It uses the original daily report, not the reduced triage export. The recorded closure must equal the running generation. If they differ, refresh the scan; an independent eachtrach failure does not invalidate a completed abhaile report.

The output is `.direnv/vulnix-evidence.json` (0600, Git-ignored). For each flagged derivation it identifies the actual runtime outputs, their direct consumers and one shortest path from the system. It records source/declared patch store paths from the **scanned derivation**, not today's default nixpkgs recipe. This helps separate, for example, an embedded old library from the current CLI. It also reports which readable running processes currently map an affected output, identified only by their executable's store package (no PID), and a hash of the checkout lockfile for comparison, not proof of deployed revision. No derivation environment dumps, command lines, SSH configuration, IPs or journal contents. The evidence still contains software inventory; share it only with the intended reviewer.

An empty output list or recipe error means **unknown**, not fixed. Process mappings are best effort (no privilege escalation); absence is not evidence that a package is unused. A closure reference is not proof of execution; a patch name is not proof of effectiveness, and an empty `patches` list does not rule out an upstream fix or a custom patch phase. System unit states and selected local socket scopes (22, 631, 873, 3000, 5353) are snapshots, not proof of external reachability. They do not measure GUI file parsing, transient development workloads, or firewall/ACL behavior. For those, use targeted follow-up checks rather than an automatic ignore.

**SSH on eachtrach:** Fail2ban is the only firewall writer added here. The sshd jail runs in aggressive mode for key-only SSH, watches journald and bans on the SSH port, not forwarded traffic. Tailnet IPv4/IPv6 source ranges are exempt so deploys and backup pulls keep working; tailnet ACLs and key authentication still apply. CrowdSec reads the sshd journal locally with the `crowdsecurity/linux` collection. It has no bouncer, Central API registration or console enrollment. Its engine is restricted to loopback; the separate setup and daily update services fetch the Hub index and collection assets. Setup failures are not suppressed: if a Hub/DNS outage causes deployment rollback, leave the prior generation in place and retry the deployment after connectivity recovers. The local API is `127.0.0.1:18084` because BBM uses 8080. No firewall opening. Neither daemon is added to the LAN workstation or scoite guests.

## Acceptance after an approved rollout

1. Ensure `tools/vulnix-scan.py` is tracked by Git before building: it is part of abhaile's unit and an untracked file is invisible to the Git flake. On a build machine with BBM access, run `nix eval --json .#nixosConfigurations.eachtrach.config --apply "$(cat tools/test-host-security.nix)"` (expect `true`), then build both `.#nixosConfigurations.<host>.config.system.build.toplevel` targets before switching/deploying. Keep an existing VPS login open and Hetzner console access available.
2. On eachtrach run `systemctl is-active fail2ban crowdsec`, `sudo fail2ban-client status sshd`, and `sudo fail2ban-client get sshd ignoreip`. Verify the jail is active and both tailnet ranges appear. To undo an accidental ban: `sudo fail2ban-client set sshd unbanip <IP>`.
3. Run `sudo cscli collections list`, `sudo cscli lapi status`, `sudo cscli alerts list`, `systemctl list-timers crowdsec-update-hub.timer` and `ss -lnt`. Confirm the Linux/SSH collection is installed, LAPI authentication succeeds, and the API listens on loopback only. Check `journalctl -b -u crowdsec` for journal acquisition startup/errors and `journalctl -b -u sshd` for a new ordinary SSH login. `cscli metrics` is intentionally unavailable: in pinned CrowdSec 1.8.2 its HTTP server also exposes Go profiling. No alerts on a quiet host is normal. If setup failed, inspect `journalctl -u crowdsec-setup -u crowdsec -b`; check Hub connectivity before retrying setup. Do not enroll to resolve a Hub fetch error.
4. From abhaile, open a **new** tailnet SSH session, check BBM, confirm the normal backup pull succeeds and verify exit-node egress. Run the closure scans above. Roll back the generation rather than opening a firewall port to troubleshoot.

## Review desktop and VPS policy before activation

Run from the repository root. Expect `true` from each evaluation. The [desktop recovery guide](disaster-recovery.md) gives the build without the private input.

```bash
nix eval --json .#nixosConfigurations.abhaile.config --apply "$(cat tools/test-workstation-security.nix)"
nix eval --json .#nixosConfigurations.eachtrach.config --apply "$(cat tools/test-host-security.nix)"
```

The desktop requires a password for general sudo. The cache lasts 15 minutes in the same terminal. Use `sudo -k` to end it early. The wheel group can use the Nix daemon, but only root can change daemon trust. Projects that request additional caches need administrator approval. Before managing a guest with LAN forwards, run `sudo -v` in that terminal. Check `sudo scoite-lan list` after stopping it. If sudo refuses, the CLI stops before it discards the LAN mapping or frees the guest address. Authenticate and retry. The guest account policy is unchanged.

The desktop permits SSH on the tailnet, loopback and trusted VM bridges. A VM is not isolated from host SSH. Keep desktop keys out of untrusted guests. The Wi-Fi rules apply to the interface, not a particular SSID. ALVR and Syncthing can still receive traffic on other networks using that interface. Review the [Syncthing socket change](obsidian.md#check-syncthing) before switching.

The VPS keeps public key-only SSH and disables forwarding. Fail2ban starts with a one-hour ban after three matching failures in ten minutes. Repeat bans increase up to 24 hours. Keep a working session and the provider console open. Verify a new public login and a new tailnet login before ending the first session. The provider console uses the existing root account. Neither SSH nor the desktop LUKS prompt uses the initrd emergency password.

The tailnet guard checks local TCP and UDP traffic in mangle INPUT before Tailscale's filter rules. It does not filter forwarded exit-node traffic or connections consumed inside tailscaled. Keep Tailscale grants and SSH policy restrictive. Limit telemetry access to approved senders. Unexpected services such as Taildrop may need additional ports. Check both IP families after activation and after a firewall reload:

```bash
sudo iptables -t mangle -S nixos-tailnet
sudo ip6tables -t mangle -S nixos-tailnet
sudo ss -lntup
```

Check that desktop LAN SSH fails, that authorised tailnet access works and that exit-node traffic still flows. Test ordinary `nix develop` and `sudo -k; sudo -v; sudo -n true` locally. Repeat the last non-interactive command after 16 idle minutes. Expect refusal. If access fails, use the previous boot generation or deploy rollback. Do not open a general firewall rule to compensate.

## Audit OpenSnitch without changing its defaults

On abhaile, open OpenSnitch Statistics. Review Rules for permanent allows and broad process or destination matches. Check Events for the corresponding connections. History depends on the UI's recording and retention settings. A rule does not prove a connection occurred.

The daemon stores rules in `/var/lib/opensnitch/rules`. List enabled allow rules without printing command lines or destinations. Review daemon errors separately. Keep the output private.

```bash
sudo find -L /var/lib/opensnitch/rules -type f -name '*.json' -exec jq -r 'select(.enabled and .action == "allow") | [.duration, .name] | @tsv' {} +
sudo journalctl -u opensnitchd --since '7 days ago' -p warning --no-pager
```

## Before publishing

Run `python3 tools/check-public-tree.py` from the repository root after staging. Expect zero findings. This checks the index for common key formats, public IPv4 addresses in selected files, local permissions and raw hardware identifiers. It does not inspect history or guarantee that all secrets are absent. Review the staged diff privately.
