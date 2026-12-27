# Task: fix the cash-flow report (TypeScript)

Repo: Node 24 runs `.ts` directly (type stripping); no dependencies, no build step. Run tests with `npm test`. Imports use the `.ts` extension. Use only erasable TypeScript syntax (no enums, no parameter properties).
`src/report.ts` has `cashflow(txs, { from, to, timeZone? })`. It has several bugs. Fix them without changing the exported types or the function signature.

Specification:
- `from` (inclusive) and `to` (exclusive) are calendar dates `YYYY-MM-DD` in `timeZone` (an IANA name; default `'UTC'`). A transaction is in range when its local date in `timeZone` is `>= from` and `< to`.
- Result: one row per calendar month (in `timeZone`) that the range touches, in ascending order, including months with no transactions (all zeros). `period` is `"YYYY-MM"`. If `to <= from`, return `[]`.
- `income` adds to `incomeMinor`. `expense` adds to `expenseMinor`. `refund` subtracts from `expenseMinor` in the month (in `timeZone`) in which the refund itself happens. It may make `expenseMinor` negative. `transfer` is ignored entirely (both legs).
- `netMinor = incomeMinor - expenseMinor`.
- A transaction `id` that appears more than once counts once (the first one in input order).
- Results must not depend on the machine's time zone (`TZ`) or on input order. The input array and its objects must not be mutated or reordered (they may be frozen).

Add tests under `test/` for the behaviour you fix. Existing tests must keep passing. Do not delete or weaken tests.
