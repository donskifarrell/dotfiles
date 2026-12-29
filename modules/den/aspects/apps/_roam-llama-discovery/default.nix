{ pkgs }:
pkgs.runCommand "pi-roam-llama-discovery" { } ''
  mkdir "$out"
  cp ${./plugin}/*.{ts,tsx,css,json,md} "$out/"
''
