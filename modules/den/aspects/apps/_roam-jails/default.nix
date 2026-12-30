# Trusted host inputs. A project can select names, never host paths or Nix code.
{
  pkgs,
  tools ? { },
  helpers ? [ ],
  profile ? null,
  piRoam ? null,
}:
let
  catalog = builtins.mapAttrs (_: pkg: "${pkg}/bin") (
    tools
    // {
      inherit (pkgs)
        nix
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
    nixpkgs = "${pkgs.path}";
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
pkgs.runCommand "roam-jail" { } ''
  mkdir -p "$out/bin"
  cp ${pkgs.writeText "roam-jail.py" source} "$out/bin/roam-jail"
  chmod +x "$out/bin/roam-jail"
  cp ${./backend/manifest.py} "$out/bin/manifest.py"
  cp ${./backend/network.py} "$out/bin/network.py"
  cp ${./backend/runtime.py} "$out/bin/runtime.py"
  cp ${./backend/overlay.py} "$out/bin/overlay.py"
  cp ${./backend/init_store.py} "$out/bin/init_store.py"
''
