# COSMIC test VM

Host `abhaile-cosmic-vm` (`modules/den/hosts/abhaile-cosmic-vm.nix`): abhaile's roles and df user, with `services.cosmic`
(COSMIC, cosmic-greeter) instead of `services.gnome`. A `nixos-rebuild build-vm` QEMU guest, not a real machine.

Run on abhaile (needs host nix and KVM, not the pi jail), from the dotfiles devshell:

```bash
cosmic-vm start   # build + boot in the background (GTK window, virtio-gl)
cosmic-vm status
cosmic-vm stop    # SIGTERM, then SIGKILL after 10 s
cosmic-vm reset   # delete the disk (stopped VM only)
```

- Login: `df`/`df` or `root`/`root` (vmVariant only, `virtualisation/vm-login.nix`). SSH: `ssh -p 2222 df@localhost`.
- State: `~/.local/state/cosmic-vm/` (`disk.qcow2` 64 GiB sparse, `pid`, `log`, `result`). The disk persists across starts.
- Not in the VM: disko/LUKS, facter, sops, abhaile hardware aspects, kernel pin. No secrets or tailnet auth.
- The DE is per host: `roles.desktop` has none. abhaile includes `services.gnome`. df includes only
  `services.gnome.pop-shell` (HM side): including `services.gnome` from the user leaks GDM into other hosts.
- `*-vm` hosts are excluded from deploy-rs nodes (`modules/flake-parts/deploy.nix`).
- Switching a COSMIC-created home to GNOME is not needed; the VM is disposable (`reset`).
