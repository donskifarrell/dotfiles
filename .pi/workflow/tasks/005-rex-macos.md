# 005 Rex for Mac in a macOS VM

- Owner/status: parent; **built + verified 2026-12-05, awaiting df acceptance test**.
- Scope: run Rex.app on abhaile via a reims-vgpu macOS VM (`rexmac`), sessions on host Rex server.
- Evidence: docs/rex-macos.md "Verified" (doctor ok, Metal 3 in guest, `uname` → abhaile in Rex, cold relaunch,
  clipboard both ways after flock fix, password ssh refused).
- Review: openai-codex/gpt-5.6-sol adversary (session `rexmac-review-20261205`, tab closed); 4 mediums fixed
  (shot tmp file, `step` eval, clip race → flock -o, gcroot doc). No reachability blockers.
- Known-good: VM stopped (host RAM tight), 4 GiB, `rex-mac` starts it.
- Next: df runs `rex-mac`; TODO.md item 20 (password rotation, Nix aspect, default server).
- Hazards: guest = df shell on host; macOS licence; nothing committed (tools/, docs/rex-macos.md untracked).
