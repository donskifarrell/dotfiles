# Follow-up requirement: CSV export

Everything from the earlier steps must keep working (budgets, rollover, invariants: integer minor units, entries append-only and never rewritten, v1 files without `budgets` still load).

Add `export csv [YYYY-MM]` to the CLI and `exportCsv(ledger, month?)` to `src/service.js`.
- `exportCsv` returns an array of lines (no trailing newline characters): first the header `id,date,category,amountMinor,note`, then one line per entry in ledger order (filtered to the month if given; an invalid month string throws).
- RFC 4180 quoting: a field containing a comma, a double quote, a CR or an LF is wrapped in double quotes and inner quotes are doubled. Other fields are written as is. (Notes may contain commas and quotes; embedded newlines stay inside the quoted field, so one entry can span several physical lines when printed.)
- CLI: `export csv [YYYY-MM]` prints each element of the returned array with one `out(line)` call per element, returns 0. Any other `export` subcommand: `error: unknown export command`, return 2. A bad month: `error: ...`, return 2.
- Reading the ledger for export must not change the ledger file.
Add tests under `test/`. Existing tests must keep passing. Do not delete or weaken tests.
