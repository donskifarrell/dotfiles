# Follow-up requirement: voiding entries

Keep everything from the earlier steps working.

A mistaken entry must be reversible without ever editing or deleting history.
- `void <entryId>`: appends a new entry that reverses the original: same category and date as the original, `amountMinor` negated, `note` = `void <entryId>`, plus the property `voidOf: "<entryId>"`. It gets the next id as usual. Prints `voided <entryId> as <newId>`, returns 0, saves.
- Errors (`error: ...`, exit 2, file unchanged): unknown id; the entry was already voided; the entry is itself a void entry.
- Service: `voidEntry(ledger, entryId)` returns the new entry.
- All existing entries stay exactly as they were. Balance, budgets, status and CSV export treat the void entry like any other entry (so spending nets out).
- `list` prints void entries like normal ones. CSV export is unchanged in format.
Add tests under `test/`. Existing tests must keep passing. Do not delete or weaken tests.
