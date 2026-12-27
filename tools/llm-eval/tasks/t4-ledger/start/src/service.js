// Money is always an integer number of minor units. Negative = spending, positive = income/refund.
// Entries are append-only: never edit or remove an existing entry.
export function addEntry(ledger, { date, category, amountMinor, note = "" }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("bad date");
  if (!category) throw new Error("category required");
  if (!Number.isSafeInteger(amountMinor) || amountMinor === 0)
    throw new Error("amountMinor must be a non-zero integer");
  const entry = { id: "e" + (ledger.entries.length + 1), date, category, amountMinor, note };
  ledger.entries.push(entry);
  return entry;
}

export function balance(ledger) {
  return ledger.entries.reduce((s, e) => s + e.amountMinor, 0);
}

export function listEntries(ledger, month) {
  return ledger.entries.filter((e) => !month || e.date.startsWith(month));
}
