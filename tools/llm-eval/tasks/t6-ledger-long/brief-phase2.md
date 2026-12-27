# Follow-up requirement: budget rollover and a safety check

The budgets from the previous step are accepted. New requirement. Keep everything from before working (including the invariants).

## Rollover
- `budget set <category> <limitMinor> [--rollover]`: with `--rollover` the budget stores `rollover: true` next to `limitMinor` (`{ "limitMinor": n, "rollover": true }`). Without the flag, `set` stores no rollover (a later `set` without the flag turns it off).
- Service: `setBudget(ledger, category, limitMinor, { rollover = false } = {})`.
- For a rollover budget, the effective limit of month M is `limitMinor + carryMinor`. `carryMinor` for month M = `max(0, effectiveLimit(M-1) - spent(M-1))`, computed recursively. The recursion starts at the earliest month that has any ledger entry (any category); that month's carry is 0. Months before it never matter. A month without entries in between still passes its unspent budget on.
- `budgetStatus` rows get a new field `carryMinor` (0 for non-rollover budgets). For rollover budgets `limitMinor` in the row is the effective limit (including carry); the CLI line is unchanged in format: `limit=<effective limit>`. Non-rollover budgets behave exactly as before.
- Overspending never creates negative carry.

## Safety check
After this change, the sample v1 ledger file (no `budgets` field) must still load, `list` and `balance` must print the same lines as before, and running `budget set` / `budget status` must leave the `entries` array of the file byte-for-byte equal in content to the original.

Add tests under `test/`. Existing tests must keep passing. Do not delete or weaken tests.
