# Task: idempotent bank-transaction importer

Repo: Node 24, ES modules, no dependencies. Run tests with `npm test`.
`src/store.js` is fixed (do not edit it). Implement `src/importer.js` and fix `src/money.js`.

## `parseAmount(str)` in `src/money.js`
- Decimal string, optional leading `-`, digits, optional `.` and 1 or 2 decimals. Examples: `"19.99"` -> 1999, `"-0.05"` -> -5, `"12"` -> 1200, `"12.5"` -> 1250.
- Result is an integer number of minor units. Never use floating-point arithmetic for the result (`19.99 * 100` is wrong).
- Anything else throws `RangeError`: empty, thousands separators (`"1,234.50"`), 3+ decimals, letters, a leading `+`, non-strings, unsafe integers. `"-0.00"` gives `0` (not `-0`).

## `importTransactions(store, rows)` in `src/importer.js`
`rows` is an array of `{ externalId, date, amount, description, category?, type?, refundOf? }`. `amount` is a string for `parseAmount`.
Returns `{ added, updated, duplicates, rejected }`: three counts and `rejected = [{ index, reason }]` (index into `rows`, reason a non-empty string). Never throw for bad rows. Never mutate `rows`.
Stored tx: `{ id: externalId, date, amountMinor, description, category, categorySource, refundOf }`.

Rules:
1. A row is rejected (not stored, other rows still processed) when: `externalId` is missing or not a non-blank string; `date` is not a real calendar date `YYYY-MM-DD` (reject `2026-02-30`, `2026-13-01`, `03/04/2026`); `amount` is malformed; `description` is not a string.
2. New `externalId` -> store it, `added++`. `category` from the row (if a non-empty string) is stored with `categorySource: 'import'`; otherwise `category: null, categorySource: null`.
3. Same `externalId` again with identical content -> `duplicates++`, store untouched. This includes a repeat inside the same batch.
4. Same `externalId` with changed `date`, `amount`, `description` or `refundOf` -> correction: update the stored tx, `updated++`. A repeat inside the same batch with different content is also a correction of the first.
5. Manual categories win. If the stored tx has `categorySource === 'manual'`, a row never changes its category or categorySource. If the stored category is not manual, a row with a non-empty `category` replaces it (`categorySource: 'import'`). A row without a category never clears an existing category. A row whose only difference is ignored by these rules counts as a duplicate.
6. Refunds: `type: 'refund'` rows need `refundOf` = the `externalId` of an existing stored tx (stored earlier, or earlier in the same batch). The refund `amount` must be > 0. Stored with `refundOf` set and positive `amountMinor`. Reject: unknown `refundOf`; non-positive amount; refunding a refund; when the total of all refunds for that original (excluding this row's own previous version) would exceed the absolute amount of the original. Non-refund rows store `refundOf: null`.

Add tests under `test/` for the behaviour you implement. Existing tests must keep passing. Do not delete or weaken tests.
