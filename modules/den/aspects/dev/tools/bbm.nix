# `bbm-deploy` / `bbm-restore-dev` on df's PATH, so they run from any directory
# (not only the dotfiles devshell). Same pkgs/by-name packages as the devshell.
{ inputs, ... }:
{
  den.aspects.dev.tools.bbm.homeManager =
    { pkgs, ... }:
    let
      p = inputs.self.packages.${pkgs.stdenv.hostPlatform.system};
    in
    {
      home.packages = [
        p.bbm-deploy
        p.bbm-restore-dev
        p.bbm-backup-now
      ];
    };
}
