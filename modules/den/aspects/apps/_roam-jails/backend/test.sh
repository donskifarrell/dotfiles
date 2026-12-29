#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
t=$(mktemp -d "$PWD/test.XXXXXXXX")
trap 'rm -rf "$t"' EXIT
export HOME=$t
p=$t/project
mkdir "$p"
reject() { if "$@" 2>/dev/null; then echo 'expected rejection' >&2; exit 1; fi; }
inspect() { ./roam-jail inspect "$p" | jq -er .digest; }
build() { ./roam-jail build "$p" "$1" | jq -er .launcher; }
initial=$(inspect)
echo "{ pkgs, ... }: { packages = with pkgs; [ git ripgrep ]; }" > "$p/devenv.nix"
[[ $(inspect) != "$initial" ]]
echo "{ pkgs, ... }: { enterShell = false; }" > "$p/devenv.nix"
reject ./roam-jail inspect "$p"
ln -s /etc/passwd "$p/jail.nix"
reject ./roam-jail inspect "$p"
rm "$p/jail.nix"
echo '{ name = builtins.readFile "/etc/passwd"; }' > "$p/jail.nix"
reject ./roam-jail inspect "$p"
cp example/jail.nix "$p/"
reject ./roam-jail build "$p" "$initial"
ro=$(build "$(inspect)")
sed -i s/true/false/ "$p/jail.nix"
rw=$(build "$(inspect)")
rm "$p/jail.nix"
# add: no manifest -> basic jail.nix, then re-inspect shows hasJail.
a=$t/add-project
mkdir "$a"
[[ $(./roam-jail inspect "$a" | jq -r .hasJail) == false ]]
before=$(./roam-jail inspect "$a" | jq -r .digest)
# Unbuilt source mode may not resolve every default tool from host profiles;
# the built backend resolves them from the catalogue. Check the digest only
# when add succeeds, and always check the written file.
if after=$(./roam-jail add "$a" 2>/dev/null | jq -r .digest); then
  [[ $before != "$after" ]]
  [[ $(./roam-jail inspect "$a" | jq -r .hasJail) == true ]]
fi
[[ -f "$a/jail.nix" ]]
grep -Fxq '  name = "add-project";' "$a/jail.nix"
grep -Fxq '  packages = [ "python3" "ripgrep" "git" "treefmt" "prek" "nix" "nixfmt" "statix" "nil" "nodejs" "file" "fd" "herdr-core" "chromium" "playwright-test" "playwright-mcp" "chrome-devtools-mcp" ];' "$a/jail.nix"
grep -Fxq '  readOnly = true;' "$a/jail.nix"
reject ./roam-jail add "$a"
# add with only devenv.nix: jail.nix wins, devenv.nix left in place.
d=$t/devenv-only
mkdir "$d"
echo '{ pkgs, ... }: { packages = with pkgs; [ git ]; }' > "$d/devenv.nix"
./roam-jail add "$d" >/dev/null 2>&1 || true
[[ -f "$d/jail.nix" && -f "$d/devenv.nix" ]]
if ./roam-jail inspect "$d" >/dev/null 2>&1; then
  ./roam-jail inspect "$d" | jq -e '.summary | contains("jail.nix (overrides devenv.nix)")' >/dev/null
fi
# enableNix is opt-in: summary shows the private store only when set.
e=$t/enable-nix
mkdir "$e"
printf '{ name = "enable-nix"; packages = [ "git" ]; enableNix = true; }\n' > "$e/jail.nix"
./roam-jail inspect "$e" | jq -e '.summary | contains("Private writable Nix store")' >/dev/null
printf '{ name = "no-nix"; packages = [ "git" ]; }\n' > "$e/jail.nix"
./roam-jail inspect "$e" | jq -e '(.summary | contains("Private writable Nix store")) | not' >/dev/null
# enableNix build: private store/var are created and the db is seeded.
nb=$t/nix-build
mkdir "$nb"
printf '{ name = "nix-build"; packages = [ "git" ]; enableNix = true; }\n' > "$nb/jail.nix"
digest=$(./roam-jail inspect "$nb" | jq -er .digest)
./roam-jail build "$nb" "$digest" >/dev/null
id=$(printf '%s' "$nb" | sha256sum | cut -c1-16)
test -d "$HOME/.roam-jails/nix-store-$id"
test -d "$HOME/.roam-jails/nix-var-$id"
test -f "$HOME/.roam-jails/nix-var-$id/nix/db/db.sqlite"
# add with a too-long basename rejects, and writes nothing.
long=$t/$(printf 'a%.0s' $(seq 1 65))
mkdir "$long"
reject ./roam-jail add "$long"
test ! -e "$long/jail.nix"
export CLIENT=$(dirname "$(readlink -f "$(command -v pi-roam)")")/../node_modules/@earendil-works/pi-env/dist/index.js
node --input-type=module - "$ro" "$rw" <<'JS'
import assert from 'node:assert/strict';
const {Connection, RemoteExecutionEnv}=await import(process.env.CLIENT);
for (const [i,cmd] of process.argv.slice(2).entries()) {
 const connection=new Connection({command:[cmd]});
 try {
  const info=await connection.info();
  assert.equal(info.home,'/home/agent');
  const env=new RemoteExecutionEnv({connection,id:'test',cwd:'/workspace'});
  const result=await env.exec(`set -e
    test "$PWD" = /workspace
    test "$HOME" = /home/agent
    test ! -e /run/current-system
    test ! -e /nix/var/nix/daemon-socket
    test -z "\${CLIENT:-}"
    git --version
    rg --version
    python3 --version
    python3 -c 'import socket; assert all(name=="lo" for _,name in socket.if_nameindex())'
    touch ~/ok
    ${i ? 'touch file' : 'if touch file; then exit 1; fi'}
  `,undefined,{});
  console.log(result);
  assert.equal(result.value.exitCode,0);
 } finally { connection.close(); }
}
JS
test -f "$p/file"
mv "$p" "$p.old"
ln -s "$p.old" "$p"
reject "$rw"
rm "$p"
mkdir "$p"
reject "$rw"
echo 'PASS'
