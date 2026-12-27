{ inputs, ... }:
{
  den.aspects.apps.bundles.media = {
    homeManager =
      { pkgs, ... }:
      {
        home.packages = [
          pkgs.ffmpeg
          pkgs.flameshot
          pkgs.imagemagick
          pkgs.krita
          pkgs.maestral-gui
          # Manifold engine (2021.01 stable lacks it); same build as the pi-cad jail.
          inputs.self.packages.${pkgs.stdenv.hostPlatform.system}.openscad-nocheck
          pkgs.pinta
          pkgs.transmission_4-gtk
          pkgs.vlc
        ];

        # obsidian moved to the dedicated apps.obsidian aspect (vault wiring).
        # onlyoffice dropped: its FHS env needs gtk2, marked broken in nixpkgs.
      };
  };
}
