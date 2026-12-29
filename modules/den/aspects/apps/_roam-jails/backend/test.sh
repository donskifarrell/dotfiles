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
