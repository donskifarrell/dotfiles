# Follow-up requirement: tags

Keep everything from the earlier steps working (including CSV export and all invariants).

- `add <date> <category> <amountMinor> [note words...] [--tag <t>]...`: zero or more `--tag <t>` pairs may appear anywhere after the amount; they are not part of the note. A tag is a non-empty string without whitespace or commas; otherwise `error: bad tag`, exit 2, file unchanged.
- An entry with tags gets `tags: [...]` (in the order given, duplicates removed). An entry without tags has NO `tags` property (existing entries and the file format for untagged entries must not change).
- `list [YYYY-MM] [--tag <t>]`: lines look as before; a tagged entry gets ` #tag1 #tag2` appended after the note. `--tag <t>` keeps only entries having that tag (repeatable: entry must have all of them). The month and flags may appear in any order.
- CSV export gets no tags column (header and rows are unchanged).
Add tests under `test/`. Existing tests must keep passing. Do not delete or weaken tests.
