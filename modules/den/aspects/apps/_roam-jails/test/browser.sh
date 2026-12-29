#!/usr/bin/env bash
set -euo pipefail
umask 077
cd -P -- "$(dirname "$0")/.."
export CHROMIUM=${CHROMIUM:-$(command -v chromium)}
t=$(mktemp -d)
cleanup(){ pi-roam stop --dir "$t/pi" >/dev/null && rm -rf "$t"; }
trap cleanup EXIT
mkdir -p "$t/pi/plugins" "$t/home" "$t/sample" "$t/plain"
if [[ $# == 1 ]]; then
  # Mirror Home Manager: symlink the entire packaged plugin, not its children.
  ln -s "$(realpath "$1")" "$t/pi/plugins/df.jails"
  export HOME="$t/home"
else
  mkdir "$t/pi/plugins/df.jails"
  cp plugin/*.{ts,tsx,json,md} "$t/pi/plugins/df.jails/"
fi
cp backend/example/* "$t/sample/"
printf '#!/usr/bin/env bash\nexport HOME=%q\nexec %q "$@"\n' "$t/home" "$PWD/backend/roam-jail" > "$t/backend"
chmod +x "$t/backend"
ROAM_JAIL_BACKEND="$t/backend" pi-roam start --dir "$t/pi" --port 0 --host 127.0.0.1 > "$t/link"
node test/browser.cjs "$t/link" "$t/sample" "$t/plain"
