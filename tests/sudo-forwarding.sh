#!/usr/bin/env bash
# Pass the built scoite and scoite-lan executable paths. No VM or real firewall.
set -euo pipefail
work=$(mktemp -d ./.forward-test.XXXXXXXX)
trap 'rm -rf -- "$work"' EXIT
export HOME="$PWD/$work" XDG_STATE_HOME="$PWD/$work"
mkdir -p "$HOME/scoite/test"
config="$HOME/scoite/test/config"
printf '%s\n' 'TYPE=dev' 'ADDR=127.1.1.1' 'LAN_PORTS=3000:4000' >"$config"

sudo() { return 1; }
systemctl() { touch "$HOME/stopped"; }
iptables() {
  if [[ $* == *' -D '* ]]; then
    echo "${!#}"
    return "${DELETE_RC:-0}"
  fi
  echo "${RULES:-}"
  return "${LIST_RC:-0}"
}
export -f sudo systemctl iptables
for cmd in 'stop test' 'rm test' 'unexpose test --lan 3000'; do
  read -ra args <<<"$cmd"
  if "$1" "${args[@]}" >"$HOME/output" 2>&1; then exit 1; fi
  grep -q 'could not remove LAN forward 4000' "$HOME/output"
  grep -q 'LAN_PORTS=3000:4000' "$config"
  test ! -e "$HOME/stopped"
done
"$2" del 4000
if LIST_RC=1 "$2" del 4000; then exit 1; fi
export RULES='Chain SCOITE_LAN (1 references)
1 test /* scoite:4000:10.0.0.1:3000 */
2 test /* scoite:4001:10.0.0.1:3001 */
3 test /* scoite:4000:10.0.0.1:3000 */
Chain OTHER (1 references)
4 test /* scoite:4000:10.0.0.1:3000 */'
[[ $("$2" del 4000) == $'3\n1' ]]
if DELETE_RC=1 "$2" del 4000 >/dev/null; then exit 1; fi
echo 'Forward cleanup checks passed'
