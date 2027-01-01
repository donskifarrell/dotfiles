# Restore abhaile from the public repository

Keep an encrypted backup of the SOPS editor identity and personal data off the machine. Keep the LUKS recovery material separately. A Git clone contains neither the decryption identity nor personal files.

1. Boot a trusted NixOS installer. Clone the public repository over HTTPS. Work as root from its top level. Use a temporary private directory outside the clone for recovery keys. Never put plaintext keys in the flake.
2. Compare `lsblk -o NAME,SIZE,MODEL,MOUNTPOINTS` with `hosts/abhaile/disko.nix`. On replacement hardware, update the disk selector and regenerate the hardware report. Review the network interface names too. Keep hardware identifiers out of published changes.
3. For an existing installation, unlock LUKS and mount the root at `/mnt` and the EFI partition at `/mnt/boot`. Do **not** repartition it. For a blank disk, prepare and mount the documented layout only after checking the target and backups. Verify both mounts with `findmnt -R /mnt`.
4. Preserve the existing SSH host key if the system is intact. On a replacement, create the host key on the mounted root. Update only the desktop recipient in `.sops.yaml` with the public recipient below. Use the editor identity for `sops updatekeys`. Keep the VPS out of the shared file. Do not remove the editor recipient.

```sh
nix shell nixpkgs#sops nixpkgs#ssh-to-age nixpkgs#openssh
```

Run the next block only for a replacement. Set `SOPS_AGE_KEY_FILE` to the restored editor identity outside the checkout first.

```bash
(
  set -eu
  : "${SOPS_AGE_KEY_FILE:?Set the editor key path first}"
  mountpoint -q /mnt
  mountpoint -q /mnt/boot
  key=/mnt/etc/ssh/ssh_host_ed25519_key
  install -d -m 0755 /mnt/etc/ssh
  if [ ! -e "$key" ]; then ssh-keygen -q -t ed25519 -N '' -f "$key"; fi
  ssh-to-age < "$key.pub"
)
```

After editing `.sops.yaml`:

```bash
sops updatekeys secrets/abhaile.yaml
sops updatekeys secrets/shared.yaml
```

5. Check that the Tailscale join key is valid for a new machine. Update it if necessary. Check the Pi proxy address after joining. Use the local override below if private Git access is unavailable. It omits the private dashboard provider and disables the BBM CLI profile. It does not replace SOPS or restore application data. Never use this override for the VPS. The normal desktop build restores those integrations.

```bash
nix build --no-link --no-write-lock-file --override-input bbm "path:$PWD/tools/recovery" .#nixosConfigurations.abhaile.config.system.build.toplevel
```

6. After the build succeeds, verify the mounts again. Install from the same checkout. Keep the configured root password instead of setting a new one in the installer.

```bash
nixos-install --no-root-passwd --no-write-lock-file --flake .#abhaile --override-input bbm "path:$PWD/tools/recovery"
```

7. Reboot with the installer available. Verify LUKS unlock, local login, sudo and Tailscale before relying on remote access. Restore personal data from backup. Confirm the new SSH host key before changing any clients. Review recipient changes before publishing. Replace compromised secrets separately: rewrapping a SOPS file does not revoke access to older copies.
