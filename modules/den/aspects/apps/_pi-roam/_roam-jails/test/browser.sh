#!/usr/bin/env bash
set -euo pipefail
umask 077
cd -P -- "$(dirname "$0")/.."
export CHROMIUM=${CHROMIUM:-$(command -v chromium)}
# Keep paths short enough for Chromium's Unix sockets.
root=$(git rev-parse --show-toplevel 2>/dev/null || pwd -P)
t=$(mktemp -d "$root/.roam-test.XXXXXXXX")
export HOME="$t/home" TMPDIR="$t/tmp"
export XDG_CONFIG_HOME="$HOME/.config" XDG_DATA_HOME="$HOME/.local/share"
export XDG_CACHE_HOME="$HOME/.cache" XDG_STATE_HOME="$HOME/.local/state" XDG_RUNTIME_DIR="$t/run"
cleanup() {
  pi-roam --dir "$t/pi" stop >/dev/null && rm -rf -- "$t"
}
mkdir -p "$t/pi/plugins" "$HOME" "$TMPDIR" "$XDG_RUNTIME_DIR" "$t/sample" "$t/plain" "$t/saved" "$t/documents"
if [[ $# == 1 ]]; then
  # Mirror Home Manager: symlink the entire packaged plugin, not its children.
  ln -s "$(realpath "$1")" "$t/pi/plugins/df.jails"
else
  mkdir "$t/pi/plugins/df.jails"
  cp plugin/*.{ts,tsx,json,md} "$t/pi/plugins/df.jails/"
fi
cp backend/example/* "$t/sample/"
printf '{ ... }: {}\n' > "$t/plain/devenv.nix"
printf '#!/usr/bin/env bash\nexport HOME=%q\nexec %q "$@"\n' "$HOME" "$PWD/backend/roam-jail" > "$t/backend"
chmod +x "$t/backend"
trap cleanup EXIT
ROAM_JAIL_BACKEND="$t/backend" pi-roam --dir "$t/pi" start --port 0 --host 127.0.0.1 > "$t/link"
node test/browser.cjs "$t/link" "$t/sample" "$t/plain" "$t/saved" "$t/documents"
