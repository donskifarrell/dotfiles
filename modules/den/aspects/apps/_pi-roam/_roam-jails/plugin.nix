# No Den or Home Manager dependencies. Output is a Roam plugin directory.
{ pkgs, ... }@args:
let
  backend = import ./default.nix args;
in
pkgs.runCommand "pi-roam-local-jails" { } ''
  mkdir "$out"
  cp ${./plugin}/*.{ts,tsx,json,md} "$out/"
  chmod u+w "$out/backend.ts"
  echo 'export const backend = "${backend}/bin/roam-jail";' > "$out/backend.ts"
''
