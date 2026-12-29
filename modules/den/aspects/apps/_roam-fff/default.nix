{
  pkgs,
  runtime ? import ./runtime { inherit pkgs; },
}:
pkgs.runCommand "pi-roam-fff" { } ''
  mkdir "$out"
  cp ${./plugin}/*.{ts,tsx,json,md} "$out/"
  chmod u+w "$out/executable.ts"
  echo 'export const executable = "${runtime}/bin/roam-fff";' > "$out/executable.ts"
''
