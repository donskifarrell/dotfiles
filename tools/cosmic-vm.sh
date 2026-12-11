#!/usr/bin/env bash
# Launch/stop the abhaile-cosmic-vm test VM (modules/den/hosts/abhaile-cosmic-vm.nix).
# Needs host nix + KVM: run on abhaile, not in the pi jail.
# State: ${XDG_STATE_HOME:-~/.local/state}/cosmic-vm/{disk.qcow2,pid,log,result}
set -euo pipefail

root=${PRJ_ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}
dir=${XDG_STATE_HOME:-$HOME/.local/state}/cosmic-vm
pidfile=$dir/pid

running() { [[ -s $pidfile ]] && kill -0 "$(cat "$pidfile")" 2>/dev/null; }

case "${1:-}" in
start)
  if running; then echo "already running (pid $(cat "$pidfile"))"; exit 0; fi
  mkdir -p "$dir"
  nix build "$root#nixosConfigurations.abhaile-cosmic-vm.config.system.build.vm" -o "$dir/result"
  runner=("$dir"/result/bin/run-*-vm)
  NIX_DISK_IMAGE=$dir/disk.qcow2 QEMU_OPTS="-pidfile $pidfile" \
    nohup "${runner[0]}" >"$dir/log" 2>&1 &
  echo "started; login df/df (or root/root); ssh -p 2222 df@localhost; log: $dir/log"
  ;;
stop)
  if ! running; then echo "not running"; exit 0; fi
  pid=$(cat "$pidfile")
  kill "$pid"
  for _ in $(seq 20); do kill -0 "$pid" 2>/dev/null || break; sleep 0.5; done
  kill -9 "$pid" 2>/dev/null || true
  echo stopped
  ;;
status)
  if running; then echo "running (pid $(cat "$pidfile"))"; else echo "stopped"; fi
  ;;
reset)
  if running; then echo "stop the VM first"; exit 1; fi
  rm -f "$dir/disk.qcow2"
  echo "disk removed; next start boots a fresh system"
  ;;
*)
  echo "usage: cosmic-vm start|stop|status|reset" >&2
  exit 2
  ;;
esac
