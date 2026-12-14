# Host `abhaile-cosmic-vm` — NOT a real machine. abhaile's software stack
# (same roles + df user) with COSMIC instead of GNOME, run as a throwaway
# `build-vm` QEMU guest to try the DE. Launch/stop: `cosmic-vm` (devshell).
#
# Deliberately absent: abhaile's hardware aspects, disko (LUKS root would
# block the guest's initrd), facter and sops (the guest has no host ssh key
# to decrypt with). Passwords come from `virtualisation.vm-login`
# (vmVariant only: df/df, root/root).
{ den, lib, ... }:
{
  den.hosts.x86_64-linux.abhaile-cosmic-vm.users.df = { };

  den.aspects.abhaile-cosmic-vm = {
    includes = with den.aspects; [
      roles.default
      roles.workstation
      roles.dev
      roles.desktop
      services.cosmic # instead of services.gnome (abhaile includes that itself)
      virtualisation.vm-login
      services.tailscale # df's user aspect includes it; the host side is needed too
    ];

    nixos = {
      nixpkgs.hostPlatform = lib.mkDefault "x86_64-linux";
      # Placeholder so `nix flake check` evaluates this host: build-vm's qemu-vm
      # module overrides the root with the real disk image.
      fileSystems."/" = lib.mkDefault {
        device = "/dev/disk/by-label/nixos";
        fsType = "ext4";
      };
    };
  };
}
