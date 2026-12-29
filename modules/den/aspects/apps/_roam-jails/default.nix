# Trusted host inputs. A project can select names, never host paths or Nix code.
{
  pkgs,
  tools ? {
    inherit (pkgs)
      git
      python3
      nodejs
      ripgrep
      jq
      fd
      go
      gnutar
      gzip
      file
      nix
      nixfmt
      statix
      nil
      prek
      treefmt
      chromium
      playwright-test
      playwright-mcp
      ;
  },
  helpers ? [ ],
  profile ? null,
  piRoam ? null,
}:
let
  catalog = builtins.mapAttrs (_: pkg: "${pkg}/bin") (
    tools
    // {
      inherit (pkgs)
        bash
        coreutils
        findutils
        gnused
        gnugrep
        gawk
        diffutils
        ;
    }
  );
  runtime = {
    helpers = map toString helpers;
    bwrap = "${pkgs.bubblewrap}/bin/bwrap";
    nixStore = "${pkgs.nix}/bin/nix-store";
  }
  // pkgs.lib.optionalAttrs (profile != null) { profile = "${profile}"; }
  // pkgs.lib.optionalAttrs (piRoam != null) { piRoam = "${piRoam}/bin/pi-roam"; };
  source =
    builtins.replaceStrings
      [ "#!/usr/bin/env -S python3 -I" "CATALOG = {}" "RUNTIME_PATHS = {}" ]
      [
        "#!${pkgs.python3}/bin/python3 -I"
        "CATALOG = ${builtins.toJSON catalog}"
        "RUNTIME_PATHS = ${builtins.toJSON runtime}"
      ]
      (builtins.readFile ./backend/roam-jail);
in
pkgs.writeTextFile {
  name = "roam-jail";
  destination = "/bin/roam-jail";
  executable = true;
  text = source;
}
