# User `iosta` — the scoite guest user (no real host carries it). Deliberately
# NOT df: it carries none of df's workstation/desktop identity and no key
# material of its own.
#
# Which sandbox tier iosta gets is decided per guest host, not here:
# modules/den/hosts/scoite.nix adds `roles.sandbox.<tier>` to `users.iosta`.
# This aspect is only the parts every tier shares.
{ den, ... }:
let
  # Same public key as modules/den/users/df.nix — it's public, safe to
  # duplicate. It's how df (the only human) ssh'es into a sandbox as iosta.
  authorizedKey = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIA6h5RafG9hYqgT3nviJO9P9eEUEAHJlIEqFWfoxFOP6";
in
{
  den.aspects.iosta = {
    includes = [
      den.batteries.primary-user # isNormalUser + wheel + networkmanager
      (den.batteries.user-shell "fish") # default shell + enable fish at OS/HM
    ];

    user = {
      # Match df's UID so iosta can write to the virtiofs workspace.
      uid = 1000;
      openssh.authorizedKeys.keys = [ authorizedKey ];
    };

    # HM uses its own nixpkgs (core/home-manager sets useGlobalPkgs = false),
    # so unfree HM packages need this here, same as df.nix.
    homeManager.nixpkgs.config.allowUnfree = true;
  };
}
