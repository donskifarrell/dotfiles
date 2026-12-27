// In-memory transaction store. Do not change this file.
// tx = { id, date, amountMinor, description, category, categorySource, refundOf }
export function createStore() {
  const m = new Map();
  return {
    get: (id) => m.get(id),
    all: () => [...m.values()].map((t) => ({ ...t })),
    put(tx) {
      m.set(tx.id, { ...tx });
    },
    setCategory(id, category) {
      const t = m.get(id);
      if (!t) throw new Error("unknown transaction " + id);
      m.set(id, { ...t, category, categorySource: "manual" });
    },
  };
}
