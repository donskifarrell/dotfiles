#!/usr/bin/env bash
# Run from the dotfiles root. No provider, real Pi profile or live BBM data needed.
set -euo pipefail
pi=$(nix build --no-link --print-out-paths .#pi-jailed)/bin/pi
home=$(mktemp -d "$PWD/.jail-test.XXXXXXXX")
trap 'rm -rf -- "$home"' EXIT
export HOME="$home"
mkdir -p "$HOME"/{.pi,.dotfiles/sub,dev/bbm/sub,dev/glasses-case/sub,third-party,.ssh,.config/app}
touch "$HOME/.ssh/host-only"
cp -P .pre-commit-config.yaml "$HOME/.dotfiles/"
cat > "$HOME/.pi/probe.mjs" <<'JS'
import { execFileSync } from 'node:child_process';
export default function () {
  execFileSync('bash', ['-eu', 'probe.sh'], { stdio: 'inherit' });
  process.exit(0);
}
JS
mkdir -p "$HOME/.pi/agent/fff/slot-0"
exec 8>"$HOME/.pi/agent/fff/slot-0/.jail-lock"
flock -n 8
for project in .dotfiles dev/bbm dev/glasses-case third-party .config/app; do
  root="$HOME/$project"
  cat > "$root/probe.sh" <<'SH'
test ! -e "$HOME/.ssh/host-only"
test ! -e /nix/var/nix/daemon-socket/socket
test -z "${SSH_AUTH_SOCK-}"
if command -v bbm-deploy; then exit 1; fi
printf '%s\n' "$PWD" >> "$HOME/.pi/seen"
SH
  case $project in
    .dotfiles)
      git -C "$root" init -q
      echo '{ x = 1; }' > "$root/example.nix"
      git -C "$root" add example.nix
      echo 'nix-instantiate --store dummy:// --parse example.nix >/dev/null; treefmt example.nix; prek run --all-files' >> "$root/probe.sh" ;;
    dev/bbm)
      echo 'package main; func main() {}' > "$root/main.go"
      cat >> "$root/probe.sh" <<'SH'
go run main.go
pnpm --version
bun --version
sqlc version
gradle --version >/dev/null
test -x "$ANDROID_HOME/build-tools/35.0.0/aapt2"
test "$CGO_ENABLED" = 0
SH
      ;;
    dev/glasses-case)
      cat >> "$root/probe.sh" <<'SH'
openscad --version
prusa-slicer --help >/dev/null
make --version >/dev/null
# The uv wrapper must give wheels the manylinux libs without nix-ld.
uv run --no-project python -c 'import ctypes; ctypes.CDLL("libGL.so.1"); ctypes.CDLL("libstdc++.so.6")'
if command -v go; then exit 1; fi
SH
      ;;
    # Slot 0 is held below, so this jail must get its own pi-fff database slot.
    third-party)
      cat >> "$root/probe.sh" <<'SH'
git --version
if command -v go; then exit 1; fi
test "$FFF_FRECENCY_DB" = "$HOME/.pi/agent/fff/slot-1/frecency" || { echo "FFF_FRECENCY_DB=$FFF_FRECENCY_DB"; exit 1; }
SH
      ;;
    .config/app)
      cat >> "$root/probe.sh" <<'SH'
hc --version
git -C "$PWD" --version
# Env store paths are not mounted unless their package is in the jail closure.
test -r "$FONTCONFIG_FILE"
test -d "$PLAYWRIGHT_BROWSERS_PATH"
chromium --headless=new --disable-gpu --dump-dom 'data:text/html,<p>jail-ok</p>' 2>/dev/null | grep -q jail-ok
playwright-mcp --help >/dev/null
SH
      ;;
  esac
  (cd "${root}/$(case $project in third-party | .config/*) ;; *) echo sub ;; esac)" && "$pi" --offline -ne -e "$HOME/.pi/probe.mjs" --no-session -p test)
done
test "$(wc -l < "$HOME/.pi/seen")" -eq 5
for refused in "$HOME" "$HOME/.ssh" "$HOME/.config"; do
  if (cd "$refused" && "$pi" --version); then exit 1; fi
done
