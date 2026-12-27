#!/usr/bin/env bash
# usage: srv.sh start <backend> <model-file> <ctx> <kvtype> [extra llama-server args]  | stop
# Starts llama-server via the approved host command llm-bench (hc terminal "labsrv"), loopback port 18101, 1 slot.
P=18101; M=/var/lib/llm/models
case $1 in
stop) hc kill labsrv >/dev/null 2>&1; sleep 4; hc rm labsrv >/dev/null 2>&1; exit 0;;
start) b=$2; f=$3; c=$4; kv=$5; shift 5
  hc kill labsrv >/dev/null 2>&1; sleep 2; hc rm labsrv >/dev/null 2>&1
  case $b in vulkan) dev=Vulkan0;; rocm) dev=ROCm0;; *) echo "unknown backend $b"; exit 2;; esac
  hc run --bg --name labsrv -- llm-bench "$b" server -dev "$dev" -m "$M/$f" -c "$c" -ctk "$kv" -ctv "$kv" -fa on --jinja \
     --parallel 1 --host 127.0.0.1 --port "$P" --no-webui --metrics --alias lab "$@" >/dev/null || exit 90
  for _ in $(seq 1 90); do
    curl -sf "http://127.0.0.1:$P/health" >/dev/null && { echo UP; exit 0; }
    hc get labsrv 2>/dev/null | grep -q 'live' || { echo DIED; exit 91; }
    sleep 5
  done; echo TIMEOUT; exit 92;;
*) echo "usage: srv.sh start|stop ..." >&2; exit 2;;
esac
