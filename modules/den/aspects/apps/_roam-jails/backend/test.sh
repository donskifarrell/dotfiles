#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
t=$(mktemp -d "$PWD/test.XXXXXXXX")
trap 'chmod -R u+rwX "$t"; rm -rf "$t"' EXIT
export HOME=$t
python3 -B test_manifest.py
python3 -B test_network.py
p=$t/project
mkdir "$p"
reject() { if "$@" 2>/dev/null; then echo 'expected rejection' >&2; exit 1; fi; }
inspect() { ./roam-jail inspect "$p" | jq -er .digest; }
build() { ./roam-jail build "$p" "$1" | jq -er .launcher; }
initial=$(inspect)
echo "{ pkgs, ... }: { packages = with pkgs; [ git ripgrep ]; }" > "$p/devenv.nix"
[[ $(inspect) != "$initial" ]]
echo "{ pkgs, ... }: { enterShell = false; }" > "$p/devenv.nix"
./roam-jail inspect "$p" | jq -e '.hasDevenv and (.config.devenv.enable | not)' >/dev/null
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
mkdir "$t/docs" "$t/out"
printf '{ mounts = [ {source = "~/docs";} {source = "~/out"; target = "/results"; readOnly = false;} ]; nix.enable = true; network.host = true; }' > "$p/jail.nix"
cat > "$p/flake.nix" <<'NIX'
{
  outputs = { self }: {
    checks.x86_64-linux.smoke = derivation {
      name = "jail-flake-check";
      system = "x86_64-linux";
      builder = "/bin/sh";
      args = [ "-c" "echo success > $out" ];
    };
  };
}
NIX
nb=$(build "$(inspect)")
# A replacement launcher must retain a private store across an approved refresh.
refreshed=$(build "$(inspect)")
for target in /nix/store /workspace/x /tmp /run /mnt/../run /mnt//a /; do
  printf '{ mounts = [ { source = "~/docs"; target = "%s"; } ]; }' "$target" > "$p/jail.nix"
  reject ./roam-jail inspect "$p"
done
printf '{ network.internet = "exit-node"; network.exitNode = "eachtrach"; }' > "$p/jail.nix"
reject ./roam-jail inspect "$p"
rm "$p/jail.nix"
old=$(./roam-jail inspect "$p" '{}' true | jq -r .digest)
echo '{}' > "$p/jail.nix"
reject ./roam-jail build "$p" "$old" '{}' true
edit=$(./roam-jail inspect "$p" '{"readOnly":false}' true | jq -r .digest)
reject ./roam-jail build "$p" "$edit" '{"readOnly":false}' true
grep -Fxq '{}' "$p/jail.nix"
./roam-jail build "$p" "$edit" '{"readOnly":false}' true --replace >/dev/null
grep -Fq 'readOnly = false;' "$p/jail.nix"
mode=$(stat -c %a "$t/docs")
chmod 711 "$t/docs"
reject "$nb"
chmod "$mode" "$t/docs"
export CLIENT
CLIENT=$(dirname "$(readlink -f "$(command -v pi-roam)")")/../node_modules/@earendil-works/pi-env/dist/index.js
node --input-type=module - "$nb" "$refreshed" <<'JS'
import assert from 'node:assert/strict';
const {Connection, RemoteExecutionEnv}=await import(process.env.CLIENT);
import {readFileSync} from "node:fs";
async function probe(id, launcher = process.argv[2]) {
 const connection=new Connection({command:[launcher]});
 try {
  await connection.info();
  const env=new RemoteExecutionEnv({connection,id,cwd:'/workspace'});
  const result=await env.exec(`exec >/results/${id}.log 2>&1; set -eux
    test ! -e /nix/var/nix/daemon-socket/socket
    test "$http_proxy" = http://127.0.0.1:3128
    if touch /mnt/docs/file; then exit 1; fi
    touch /results/file
    if test "${id}" = restart; then test "$(cat /nix/var/persistent)" = ok; else echo ok > /nix/var/persistent; fi
    test "$(nix eval --offline --expr '1 + 1')" = 2
    nix flake check --offline --no-write-lock-file path:/workspace
    nix-store --check-validity "$(dirname "$(dirname "$(command -v bash)")")"
    nix build --impure --offline --no-link --print-out-paths --expr 'derivation { name="roam-jail-probe"; system=builtins.currentSystem; builder="/bin/sh"; args=["-c" "echo success > $out"]; }'
  `,undefined,{});
  console.log(result);
  if (result.value.exitCode) console.log(readFileSync(process.env.HOME+"/out/"+id+".log","utf8"));
  assert.equal(result.value.exitCode,0);
 } finally { connection.close(); }
}
await Promise.all([probe('one'),probe('two')]);
await new Promise(r=>setTimeout(r,1500));
await probe('restart',process.argv[3]);
JS
if [[ $(uname -m) == x86_64 ]]; then
  test "$(cat "$t"/.roam-jails/*/upper/*-jail-flake-check)" = success
fi
test -f "$t/out/file"
test ! -e "$t/docs/file"
test "$(cat "$t"/.roam-jails/*/upper/*-roam-jail-probe)" = success
if compgen -G "$t/.roam-jails/*/upper/*-bash*" >/dev/null; then exit 1; fi
mv "$t/docs" "$t/old-docs"
mkdir "$t/docs"
reject "$nb"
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
