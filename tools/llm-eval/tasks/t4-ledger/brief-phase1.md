# Task: monthly category budgets (persistence + service + CLI)

Repo: Node 24, ES modules, no dependencies. Run tests with `npm test`. Read `src/` first.

Add monthly spending budgets per category.

## Data
- The ledger file keeps `version: 1` and gets a new optional field `budgets`: `{ "<category>": { "limitMinor": <positive integer> } }`.
- INVARIANTS (must hold now and after later changes): money is integer minor units, never floats; existing `entries` are never rewritten, reordered or removed by any budget operation; ledger files written before this change (no `budgets` field) must still load, and `loadLedger` must return `budgets: {}` for them; the file stays valid for `list` and `balance`, and their output must not change.

## Service (`src/service.js`, exported)
- `setBudget(ledger, category, limitMinor)`: `limitMinor` must be a positive safe integer and `category` a non-empty string, else throw `Error`. Overwrites an existing budget for that category.
- `budgetStatus(ledger, month)`: `month` is `YYYY-MM` (else throw). Returns an array sorted by category name of `{ category, limitMinor, spentMinor, remainingMinor }` for every budgeted category. `spentMinor = max(0, -(sum of amountMinor of that category's entries whose date starts with month))` (refunds, which are positive, reduce spending). `remainingMinor = limitMinor - spentMinor` (may be negative).

## CLI (`src/cli.js`, same `run(argv, { ledgerPath, out })` contract)
- `budget set <category> <limitMinor>`: saves the ledger, prints `budget <category> set to <limitMinor>`, returns 0. Invalid input prints `error: <message>` and returns 2 without changing the file. `limitMinor` must be a plain integer string.
- `budget status <YYYY-MM>`: prints one line per budgeted category (sorted): `<category> limit=<limitMinor> spent=<spentMinor> remaining=<remainingMinor>`. Returns 0. No budgets: prints nothing and returns 0.
- Unknown `budget` subcommand: prints `error: unknown budget command` and returns 2.

Add tests under `test/`. Existing tests must keep passing. Do not delete or weaken tests.
