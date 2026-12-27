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

export function setBudget(ledger, category, limitMinor, { rollover = false } = {}) {
  if (typeof category !== "string" || !category) throw new Error("category required");
  if (!Number.isSafeInteger(limitMinor) || limitMinor <= 0) throw new Error("limitMinor must be a positive integer");
  ledger.budgets[category] = rollover ? { limitMinor, rollover: true } : { limitMinor };
}

const nextMonth = (m) => {
  const [y, mo] = m.split("-").map(Number);
  return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, "0")}`;
};

function spent(ledger, category, month) {
  const net = ledger.entries
    .filter((e) => e.category === category && e.date.startsWith(month))
    .reduce((s, e) => s + e.amountMinor, 0);
  return Math.max(0, -net);
}

export function budgetStatus(ledger, month) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error("bad month");
  const earliest = ledger.entries.map((e) => e.date.slice(0, 7)).sort()[0];
  return Object.keys(ledger.budgets)
    .sort()
    .map((category) => {
      const b = ledger.budgets[category];
      let carryMinor = 0;
      if (b.rollover && earliest && earliest < month) {
        for (let cur = earliest; cur < month; cur = nextMonth(cur))
          carryMinor = Math.max(0, b.limitMinor + carryMinor - spent(ledger, category, cur));
      }
      const limitMinor = b.limitMinor + carryMinor;
      const spentMinor = spent(ledger, category, month);
      return { category, limitMinor, spentMinor, remainingMinor: limitMinor - spentMinor, carryMinor };
    });
}
