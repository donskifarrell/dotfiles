#!/usr/bin/env bash
# MOCK worker for runner self-tests only. Never used for scored trials. Started as `bash mock-pi.sh ...`.
case "${MOCK_BEHAVIOUR:-ok}" in
  sleep) echo '{"type":"tool_execution_start","toolName":"bash","args":{"command":"sleep"}}'; sleep 600;;
  solve) task=$(basename "$PWD" | sed 's/.*__\(t[0-9]-[a-z]*\)__.*/\1/'); cp -r "${LAB_KIT:?}/tasks/$task/ref/src/." src/ 2>/dev/null
         echo '{"type":"tool_execution_start","toolName":"write","args":{"path":"src/x"}}'
         echo '{"type":"message_end","message":{"role":"assistant","model":"mock","provider":"mock","usage":{"input":100,"output":10,"cacheRead":50},"stopReason":"stop"}}';;
  *) echo '{"type":"message_end","message":{"role":"assistant","model":"mock","provider":"mock","usage":{"input":10,"output":1},"stopReason":"stop"}}';;
esac
