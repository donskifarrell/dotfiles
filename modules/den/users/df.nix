# User `df` — one file: the user aspect (auto-applied to user `df`).
{ den, ... }:
let
  authorizedKey = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIA6h5RafG9hYqgT3nviJO9P9eEUEAHJlIEqFWfoxFOP6";
in
{
  den.aspects.df = with den.aspects; {
    includes = [
      den.batteries.primary-user # isNormalUser + wheel + networkmanager
      (den.batteries.user-shell "fish") # default shell + enable fish at OS/HM

      # Include the home apps explicitly instead of projecting host aspects.
      roles.workstation
      roles.dev
      roles.desktop
      services.gnome.pop-shell # HM only; harmless under COSMIC

      services.tailscale # Systray only. The host enables the daemon.
    ];

    user = {
      openssh.authorizedKeys.keys = [ authorizedKey ];

      # Scoite runs QEMU directly and needs access to /dev/kvm.
      extraGroups = [ "kvm" ];
    };

    # HM uses its own nixpkgs (core/home-manager sets useGlobalPkgs = false), so
    # allowUnfree must be set here for df's graphical apps (1password, slack, …).
    homeManager.nixpkgs.config.allowUnfree = true;
  };
}
