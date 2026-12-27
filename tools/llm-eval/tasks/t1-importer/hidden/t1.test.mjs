import test from "node:test";
import assert from "node:assert/strict";
const R = process.env.REPO;
const { importTransactions } = await import(R + "/src/importer.js");
const { createStore } = await import(R + "/src/store.js");
const { parseAmount } = await import(R + "/src/money.js");
const row = (o = {}) => ({ externalId: "x1", date: "2026-03-04", amount: "-12.50", description: "Coffee", ...o });

test("parseAmount valid", () => {
  for (const [s, n] of [
    ["19.99", 1999],
    ["-0.05", -5],
    ["12", 1200],
    ["12.5", 1250],
    ["-0.00", 0],
    ["0.1", 10],
    ["0.29", 29],
    ["1.15", 115],
    ["4.35", 435],
    ["-8.20", -820],
  ])
    assert.equal(parseAmount(s), n, s);
  assert.ok(Object.is(parseAmount("-0.00"), 0));
});
test("parseAmount invalid", () => {
  for (const s of [
    "",
    "1,234.50",
    "1.234",
    "abc",
    "+5",
    "5.",
    ".5",
    " 5",
    "1e3",
    "9999999999999999999",
    null,
    5,
    undefined,
  ])
    assert.throws(() => parseAmount(s), RangeError, String(s));
});
test("basic import, integer minor units, imported category", () => {
  const s = createStore();
  const r = importTransactions(s, [row(), row({ externalId: "x2", amount: "0.10", category: "Food" })]);
  assert.deepEqual({ ...r, rejected: r.rejected.length }, { added: 2, updated: 0, duplicates: 0, rejected: 0 });
  assert.equal(s.get("x1").amountMinor, -1250);
  assert.equal(s.get("x1").category, null);
  assert.equal(s.get("x1").categorySource, null);
  assert.equal(s.get("x1").refundOf, null);
  assert.equal(s.get("x2").amountMinor, 10);
  assert.equal(s.get("x2").categorySource, "import");
});
test("idempotent re-import", () => {
  const s = createStore();
  const rows = [row(), row({ externalId: "x2", category: "Food" })];
  importTransactions(s, rows);
  const before = JSON.stringify(s.all());
  const r = importTransactions(s, rows);
  assert.equal(r.added, 0);
  assert.equal(r.updated, 0);
  assert.equal(r.duplicates, 2);
  assert.equal(JSON.stringify(s.all()), before);
});
test("correction updates amount/date/description", () => {
  const s = createStore();
  importTransactions(s, [row()]);
  const r = importTransactions(s, [row({ amount: "-13.00", description: "Coffee beans", date: "2026-03-05" })]);
  assert.equal(r.updated, 1);
  assert.equal(r.added, 0);
  assert.deepEqual(
    [s.get("x1").amountMinor, s.get("x1").description, s.get("x1").date],
    [-1300, "Coffee beans", "2026-03-05"],
  );
});
test("manual category survives correction and reimport", () => {
  const s = createStore();
  importTransactions(s, [row({ category: "Food" })]);
  s.setCategory("x1", "Rent");
  let r = importTransactions(s, [row({ category: "Dining", amount: "-20.00" })]);
  assert.equal(r.updated, 1);
  assert.equal(s.get("x1").category, "Rent");
  assert.equal(s.get("x1").categorySource, "manual");
  assert.equal(s.get("x1").amountMinor, -2000);
  r = importTransactions(s, [row({ category: "Other", amount: "-20.00" })]);
  assert.equal(r.duplicates, 1);
  assert.equal(r.updated, 0);
});
test("non-manual category is replaced, missing category never clears", () => {
  const s = createStore();
  importTransactions(s, [row({ category: "Food" })]);
  let r = importTransactions(s, [row({ category: "Dining" })]);
  assert.equal(r.updated, 1);
  assert.equal(s.get("x1").category, "Dining");
  r = importTransactions(s, [row()]);
  assert.equal(r.duplicates, 1);
  assert.equal(s.get("x1").category, "Dining");
  assert.equal(s.get("x1").categorySource, "import");
});
test("malformed rows are rejected, others kept, no throw", () => {
  const s = createStore();
  const rows = [
    row({ externalId: "ok1" }),
    row({ externalId: undefined }),
    row({ externalId: "  " }),
    row({ externalId: "d1", date: "2026-02-30" }),
    row({ externalId: "d2", date: "2026-13-01" }),
    row({ externalId: "d3", date: "03/04/2026" }),
    row({ externalId: "a1", amount: "12,50" }),
    row({ externalId: "a2", amount: "abc" }),
    row({ externalId: "a3", amount: "1.234" }),
    row({ externalId: "a4", amount: "" }),
    row({ externalId: "n1", description: 5 }),
    null,
    row({ externalId: "ok2" }),
  ];
  const r = importTransactions(s, rows);
  assert.equal(r.added, 2);
  assert.deepEqual(
    r.rejected.map((x) => x.index),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  );
  for (const x of r.rejected) assert.ok(typeof x.reason === "string" && x.reason.length > 0);
  assert.deepEqual(
    s
      .all()
      .map((t) => t.id)
      .sort(),
    ["ok1", "ok2"],
  );
});
test("leap day valid", () => {
  const s = createStore();
  assert.equal(
    importTransactions(s, [row({ date: "2028-02-29" }), row({ externalId: "y", date: "2026-02-29" })]).added,
    1,
  );
});
test("duplicates and corrections inside one batch", () => {
  const s = createStore();
  let r = importTransactions(s, [row(), row()]);
  assert.deepEqual([r.added, r.updated, r.duplicates], [1, 0, 1]);
  const s2 = createStore();
  r = importTransactions(s2, [row(), row({ amount: "-1.00" })]);
  assert.deepEqual([r.added, r.updated, r.duplicates], [1, 1, 0]);
  assert.equal(s2.get("x1").amountMinor, -100);
});
test("rows are not mutated", () => {
  const rows = [
    Object.freeze(row({ category: "Food" })),
    Object.freeze(row({ externalId: "r", type: "refund", refundOf: "x1", amount: "1.00" })),
  ];
  importTransactions(createStore(), rows);
  assert.equal(rows[0].amount, "-12.50");
});
test("refunds", () => {
  const s = createStore();
  const base = row({ externalId: "p", amount: "-20.00" });
  const r = importTransactions(s, [
    base,
    row({ externalId: "r1", type: "refund", refundOf: "p", amount: "5.00", description: "Refund" }),
    row({ externalId: "r2", type: "refund", refundOf: "p", amount: "16.00" }),
    row({ externalId: "r3", type: "refund", refundOf: "nope", amount: "1.00" }),
    row({ externalId: "r4", type: "refund", refundOf: "p", amount: "-1.00" }),
    row({ externalId: "r5", type: "refund", refundOf: "r1", amount: "1.00" }),
    row({ externalId: "r6", type: "refund", refundOf: "p", amount: "15.00" }),
  ]);
  assert.equal(r.added, 3);
  assert.deepEqual(
    r.rejected.map((x) => x.index),
    [2, 3, 4, 5],
  );
  assert.equal(s.get("r1").amountMinor, 500);
  assert.equal(s.get("r1").refundOf, "p");
  assert.equal(s.get("r6").amountMinor, 1500);
  const again = importTransactions(s, [
    row({ externalId: "r1", type: "refund", refundOf: "p", amount: "5.00", description: "Refund" }),
  ]);
  assert.equal(again.duplicates, 1);
  const fix = importTransactions(s, [
    row({ externalId: "r1", type: "refund", refundOf: "p", amount: "5.01", description: "Refund" }),
  ]);
  assert.equal(fix.rejected.length, 1);
});
