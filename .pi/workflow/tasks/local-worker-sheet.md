# Task: local-worker intelligence test (spreadsheet engine + UI)
User away 1 h; no questions. Worktree .worktrees/localgame (branch localgame-test), dir sheet/.
## Scope
Phase 1: sheet/sheet.js engine (spec in prompt). Phase 2: sheet/index.html UI. Served by /tmp/serve.js on :8765.
## Scenarios
Hidden acceptance: /tmp/hidden/sheet-hidden.test.js (worker never sees it). Browser check for UI.
## Decisions
- Spreadsheet chosen: parser precedence (-2^2=4), lazy IF, cycles, memoised diamond deps, error propagation test reasoning.
- Hidden tests kept outside repo so worker cannot overfit. Revert: delete sheet/.
## Evidence
(see below)
- Phase 1 DONE: engine passes own 45 tests and hidden 61/61 (1 hidden test was my bug, fixed). First worker attempt returned only a progress line, no files; retry with "write files, do not reply with a plan" worked.
- Server: `node /tmp/serve.js <dir>` on 127.0.0.1:8765 (no python in jail). Start with ( ... &) in a bash call. Never pkill/pgrep -f with the script name inside the same command (kills own shell).
- Phase 2 DONE: sheet/index.html. My browser checks: demo, formula bar, ref-click insertion, cycle, #ERR!, persistence, flash animation, 0 console errors. Flaws: column C very wide (auto table layout from a long note), `flash` class never removed (animation still fires once), direct =EMPTYREF shows blank not 0.
## Next
User plays at http://127.0.0.1:8765/ (server running). Cleanup when done: kill node serve, `git worktree remove .worktrees/localgame`, `git branch -D localgame-test`, rm shot.png.
