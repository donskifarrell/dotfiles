import { parseAmount } from "./money.js";

function validDate(s) {
  const m = typeof s === "string" && /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

export function importTransactions(store, rows) {
  const res = { added: 0, updated: 0, duplicates: 0, rejected: [] };
  rows.forEach((row, index) => {
    const rej = (reason) => void res.rejected.push({ index, reason });
    if (!row || typeof row.externalId !== "string" || !row.externalId.trim()) return rej("missing externalId");
    if (!validDate(row.date)) return rej("bad date");
    let amountMinor;
    try {
      amountMinor = parseAmount(row.amount);
    } catch {
      return rej("bad amount");
    }
    if (typeof row.description !== "string") return rej("bad description");
    const id = row.externalId;
    let refundOf = null;
    if (row.type === "refund") {
      if (amountMinor <= 0) return rej("refund must be positive");
      const orig = store.get(row.refundOf);
      if (!orig) return rej("unknown refundOf");
      if (orig.refundOf) return rej("cannot refund a refund");
      const refunded = store
        .all()
        .filter((t) => t.refundOf === orig.id && t.id !== id)
        .reduce((s, t) => s + t.amountMinor, 0);
      if (refunded + amountMinor > Math.abs(orig.amountMinor)) return rej("refund exceeds original");
      refundOf = orig.id;
    }
    const category = typeof row.category === "string" && row.category ? row.category : null;
    const cur = store.get(id);
    if (!cur) {
      store.put({
        id,
        date: row.date,
        amountMinor,
        description: row.description,
        category,
        categorySource: category ? "import" : null,
        refundOf,
      });
      res.added++;
      return;
    }
    const next = { ...cur, date: row.date, amountMinor, description: row.description, refundOf };
    if (cur.categorySource !== "manual" && category !== null) {
      next.category = category;
      next.categorySource = "import";
    }
    const same = Object.keys(next).every((k) => next[k] === cur[k]);
    if (same) res.duplicates++;
    else {
      store.put(next);
      res.updated++;
    }
  });
  return res;
}
