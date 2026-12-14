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
          pkgs.pinta
          pkgs.transmission_4-gtk
          pkgs.vlc
        ];

        # obsidian moved to the dedicated apps.obsidian aspect (vault wiring).
        # onlyoffice dropped: its FHS env needs gtk2, marked broken in nixpkgs.
      };
  };
}
