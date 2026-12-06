# Rex for Mac on abhaile (macOS VM)

[Rex](https://www.superlogical.com/rex/docs/what-is-rex) has no Linux GUI client yet (Windows client is an
invite-only alpha). Its **server** runs on Linux; its **Mac app** does not. This setup runs the Mac app in a
macOS VM and points it at abhaile's own Rex server, so every shell runs on the NixOS host. The VM is just the
UI. Built and verified 2026-12-05 (see "Verified" below).

## Use it

| What | How |
| --- | --- |
| Start | `rex-mac`, or **Rex (macOS VM)** in the GNOME app grid. Window opens, macOS logs in on its own, Rex opens fullscreen, already attached to abhaile. ~60 s cold. |
| Stop | `rex-mac stop` (clean macOS shutdown). Closing the window asks "Turn off the VM?" = power cut. |
| Keyboard | The VM window grabs **all** keys while focused (Super = ⌘). **Ctrl+Alt+Super** hands host shortcuts back until you next focus it. |
| Clipboard | Two-way text sync runs while the VM runs (`tools/rex-mac/clip`). |
| Guest shell | `rex-mac ssh` (key-only, `127.0.0.1:2242`). |
| Anything else | `rex-mac <reims-ctl cmd>`: `show`, `set rexmac --memory 6G`, `set rexmac --borderless`, `logs`, … |

Sessions are on the host, so `rex ls` on abhaile (or `~/.local/share/rex-mac/rex/bin/rex ls`) shows them and
they outlive the VM. The Mac app's **own local server** still runs inside the guest. Not checked: which of
the two servers a brand-new Rex window/session picks by default; the restored window is on the host.

## Why this shape

- **Not "seamless" per-window like Parallels Coherence.** No FOSS hypervisor has a macOS-guest per-app window
  mode (that needs a guest agent that exports window surfaces; none exists for macOS). The nearest result:
  one host window whose whole content is Rex, which you tile/resize like any app. The guest display follows
  the window size.
- **Metal is mandatory.** Rex is built on libghostty, which fails with `NoMetalDevice` on every emulated
  macOS GPU (QXL/VMware SVGA, as quickemu/OSX-KVM use). GPU passthrough is impossible here: macOS has no
  driver for the RX 9070 (RDNA4) or the Raphael iGPU. **[reims-vgpu](https://github.com/steelbrain/reims-vgpu)**
  (GPL-2.0+/LGPL-3.0+) gives a QEMU macOS guest a paravirtual Metal GPU on the host's Vulkan. In the guest:
  `AMD Radeon RX 9070 (RADV GFX1201) … Metal Support: Metal 3`.
- **Darling** (macOS userland on Linux) only runs simple AppKit apps; not usable for a Metal app.
- **Transport: no network listener on the host.** The VM has a 2nd NIC, `restrict=on`, `10.0.3.0/24`, whose
  only reachable thing is the slirp `guestfwd` `10.0.3.100:7297` → `tools/rex-mac/bridge` → `socat` → host
  `/run/user/1000/rex/server.sock`. The server identifies the caller by unix peer creds (uid 1000), so no
  `--allow-anonymous`, no sshd key, and scoite guests (which also see the host as `10.0.2.2`) can't reach it.
  Rex's `http://` endpoint works through the forward (`rex whoami`: `uid 1000 over unix, acting as df`).

## Security / licensing notes

- **The guest is trusted with a df shell on abhaile.** Anything running in the macOS VM can open
  `10.0.3.100:7297` and drive the host Rex server = run commands as df. Same trust as giving a Mac an ssh key
  to this box. Don't install unrelated software in the guest.
- macOS sshd: key-only (`/etc/ssh/sshd_config.d/100-keyonly.conf`). The forwarded port is loopback-only but
  scoite guests can reach host loopback via SLIRP `10.0.2.2`, hence no password auth.
- Guest account `df`; random password in `~/.local/share/rex-mac/guest-password` (0600). It is also the
  auto-login password (`/etc/kcpassword`). FileVault off (host disk is LUKS). Change it with `passwd` in the
  guest **and** update the file + kcpassword (or turn auto-login off).
- **Apple's macOS licence only permits Apple-branded hardware.** This VM is outside it; it's your call.
  reims-vgpu downloads macOS from Apple; nothing Apple ships is in this repo. Rex itself is free but
  proprietary (Developer-ID-notarized, team `AG92C3PT77`).

## Layout

| Path | What |
| --- | --- |
| `tools/rex-mac/` (repo) | `rex-mac` launcher, `bridge`, `clip`, `reims-ctl` wrapper, `reims-shell.nix`, `qmpctl.py` + `step` (QMP screenshot/click/type helpers used to install macOS unattended). |
| `~/.local/share/rex-mac/` | State: symlinks to the scripts above, GC-root symlinks `rex`, `socat`, `xclip`, `runtime-libs`, guest ssh key + `known_hosts`, `guest-password`, `shots/`. `~/.local/bin/rex-mac` → repo launcher. |
| `~/.local/share/applications/rex-mac.desktop` | App-grid entry. |
| `~/dev/reims-vgpu` | reims-vgpu checkout (stable/master, `a46ac31c8`); `shell.nix` → `tools/rex-mac/reims-shell.nix`; `.nix/shell-gcroot` roots the build + runtime libs. |
| `~/.cargo/bin/reims-{ctl,util,restore}`, `~/.rustup` | Built tools; rustup from the nix shell (pinned nightly). |
| `~/.local/share/reims-ctl/{qemu,vms/rexmac}` | reims QEMU build; the VM (disk.qcow2 grows to ~25-30 GB, 80 GB max). |
| guest `~/Library/LaunchAgents/local.rex-open.plist` | Opens Rex at login. |

VM config (`rex-mac show`): 6 vCPU, 4 GiB, reims-vgpu on the RX 9070, `ssh 127.0.0.1:2242`, extra args =
the `rexnet` NIC above. 4 GiB because abhaile's RAM+swap were nearly full with the `scoite-bbm` sandbox (32 GB);
the guest idles at ~1 GB used of 6.

## Rebuild / update from scratch

```sh
cd ~/dev/reims-vgpu   # git clone https://github.com/steelbrain/reims-vgpu
ln -sf ~/.dotfiles/tools/rex-mac/reims-shell.nix shell.nix
nix-build shell.nix -A inputDerivation -o .nix/shell-gcroot          # GC root for build + runtime libs
nix-shell --run 'CARGO_BUILD_JOBS=10 REIMS_INSTALL_SKIP_HOST_CHECKS=1 scripts/install-ctl.sh --yes'
nix-shell --run 'printf %s "$RUNTIME_LIBS"' > ~/.local/share/rex-mac/runtime-libs
~/.local/share/rex-mac/reims-ctl doctor                                # all "ok"
```

`reims-ctl update` does a `git pull` + this same script, but **run it inside `nix-shell`** (the script
installs nothing on NixOS and only warns), and **re-run the `nix-build … shell-gcroot` line first** and the
`runtime-libs` line after: otherwise a dotfiles nixpkgs bump leaves the new binaries' libs un-rooted and GC
can delete them.

GC roots for the helpers: `cd ~/.local/share/rex-mac && nix build -o rex https://pkgs.superlogical.com/rex/nix/stable.tar.gz && nix build -o socat nixpkgs#socat && nix build -o xclip nixpkgs#xclip`.

New VM (what was done 2026-12-05, all driven over QMP by `tools/rex-mac/step`; a human can just click):

1. `reims-ctl create rexmac --macos tahoe --cpus 6 --memory 6G --disk-size 80G --ssh-port 2242 --logs true`, `start`.
2. Recovery → Utilities › Terminal: `diskutil eraseDisk APFS "Macintosh HD" GPT disk0`, then
   `"/Install macOS Tahoe.app/Contents/Resources/startosinstall" --agreetolicense --volume "/Volumes/Macintosh HD" --nointeraction`
   (~35 min, 3 reboots; installed macOS 26.7.3).
3. Setup Assistant: UK, set up as new, account `df`, Apple Account skipped, location/analytics/Siri off,
   FileVault off, updates download-only.
4. Terminal: guest_ed25519.pub → `~/.ssh/authorized_keys`; `sudo launchctl enable system/com.openssh.sshd; sudo launchctl bootstrap system /System/Library/LaunchDaemons/ssh.plist`.
5. Over `rex-mac ssh`: timezone, `pmset` no sleep, auto-login (`autoLoginUser` + `/etc/kcpassword`; 
   `sysadminctl -autologin` fails with error 22 here), sshd key-only, Rex dmg
   (`https://blob.superlogical.com/download/rex-app/stable/latest.dmg`, universal) → `/Applications`,
   the LaunchAgent, Dock autohide.
6. `reims-ctl eject rexmac`; `reims-ctl set rexmac --extra-args "-netdev user,id=rexnet,ipv6=off,restrict=on,net=10.0.3.0/24,guestfwd=tcp:10.0.3.100:7297-cmd:$HOME/.local/share/rex-mac/bridge -device virtio-net-pci,netdev=rexnet,id=rexnet,mac=52:54:00:7e:00:01"`; restart.
7. Rex: File › Add Remote Host… `http://10.0.3.100:7297`, **Allow** the Local Network prompt (without it Rex
   gets `no route to host`), Ctrl+⌘+F for fullscreen (macOS remembers it).

## Gotchas

- `reims-ctl` must run via the wrapper (`tools/rex-mac/reims-ctl`): bare, it finds **no GPU** (ICDs live in
  `/run/opengl-driver/share`, which it only finds through `XDG_DATA_DIRS`) and QEMU can't dlopen libvulkan.
- `install-ctl.sh` builds QEMU with `--enable-spice`, which needs `spice-protocol` as well as `spice`.
- First `reims-ctl create` timed out talking to `osrecovery.apple.com`: OpenSnitch's 30 s prompt outlived
  its connect timeout. The unanswered prompt then allowed it forever; retry worked.
- Unattended QMP clicks are dropped unless the pointer moves first; `qmpctl.py` jiggles before each click.
- In the guest, macOS "Local Network" privacy blocks Rex (and `rex` CLI run from sshd) from `10.0.3.100`
  until allowed once; `curl` is not affected, which makes it look like a routing problem.
- `lipo` over ssh pops the Xcode CLT installer in the GUI; use `file` instead.
- Default route stays on `en0` (SLIRP `10.0.2.x`, internet); `en1` is `10.0.3.15`, service order 2.
- The `scoite-bbm` sandbox + this VM fill RAM+swap. Stop one before heavy work.

## Verified (2026-12-05)

- `reims-ctl doctor`: all ok (kernel 7.2, `/dev/kvm`, `/dev/udmabuf`, RX 9070 via RADV).
- Guest `system_profiler`: Metal 3 on the RX 9070; Rex renders (libghostty needs Metal).
- In Rex: `uname -sn` → `Linux abhaile`; host `rex ls` lists the session `gentle-willow`.
- Cold `rex-mac stop` → `gtk-launch rex-mac`: auto-login, Rex fullscreen, session restored, clip daemon up.
- Clipboard: host→guest and guest→host text both verified with xclip/pbpaste. **Not** verified: a native
  Wayland app pasting what the guest copied (relies on Mutter's X11↔Wayland bridge).
- Password ssh to the guest refused (`Permission denied (publickey)`).

Not checked: audio, multiple displays, HiDPI at 4K, borderless mode, sleep/resume of the host with the VM
running, macOS updates (download-only; an update may need `reims-ctl` to re-make the OpenCore image).
