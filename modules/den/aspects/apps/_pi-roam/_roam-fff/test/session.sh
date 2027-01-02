#!/usr/bin/env bash
# Packages: Pi Roam, df.fff, df.jails (with the same helper). No live Pi or provider.
set -euo pipefail
umask 077
roam=$(realpath "$1")/lib/pi-roam
FFF_PLUGIN=$(realpath "$2")
JAIL_PLUGIN=$(realpath "$3")
export FFF_PLUGIN JAIL_PLUGIN
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export HOME="$tmp/home"
mkdir "$HOME" "$tmp/project"
ln -s "$roam/node_modules" "$tmp/node_modules"
cp "$(dirname "$0")/session.mjs" "$tmp/"
cp "$JAIL_PLUGIN"/{contract,plugin,backend}.ts "$tmp/"
cp "$FFF_PLUGIN"/{executable,client}.ts "$tmp/"
cd "$tmp"
"$roam/node/bin/node" --import @earendil-works/pi-roam/v1/testing/register session.mjs
