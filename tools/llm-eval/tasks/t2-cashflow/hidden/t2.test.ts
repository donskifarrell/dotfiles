import test from "node:test";
import assert from "node:assert/strict";
const R = process.env.REPO;
const { cashflow } = await import(R + "/src/report.ts");
const tx = (id: string, timestamp: string, amountMinor: number, kind: string, extra = {}) => ({
  id,
  accountId: "a",
  timestamp,
  amountMinor,
  kind,
  ...extra,
});
const row = (period: string, i: number, e: number) => ({ period, incomeMinor: i, expenseMinor: e, netMinor: i - e });

test("range boundaries: from inclusive, to exclusive, UTC default", () => {
  const txs = [
    tx("1", "2026-02-28T23:59:59Z", 100, "expense"),
    tx("2", "2026-03-01T00:00:00Z", 200, "expense"),
    tx("3", "2026-03-31T23:59:59Z", 300, "income"),
    tx("4", "2026-04-01T00:00:00Z", 400, "expense"),
  ];
  assert.deepEqual(cashflow(txs, { from: "2026-03-01", to: "2026-04-01" }), [row("2026-03", 300, 200)]);
});
test("local time zone decides the month", () => {
  const txs = [tx("1", "2026-03-31T23:30:00Z", 500, "expense"), tx("2", "2026-03-31T22:30:00Z", 100, "expense")];
  assert.deepEqual(cashflow(txs, { from: "2026-03-01", to: "2026-05-01", timeZone: "Europe/Belfast" }), [
    row("2026-03", 0, 100),
    row("2026-04", 0, 500),
  ]);
  assert.deepEqual(cashflow(txs, { from: "2026-03-01", to: "2026-05-01", timeZone: "UTC" }), [
    row("2026-03", 0, 600),
    row("2026-04", 0, 0),
  ]);
  assert.deepEqual(
    cashflow([tx("9", "2026-03-01T03:00:00Z", 70, "expense")], {
      from: "2026-03-01",
      to: "2026-04-01",
      timeZone: "America/Los_Angeles",
    }),
    [row("2026-03", 0, 0)],
  );
});
test("transfers ignored, refunds reduce expenses in their own month", () => {
  const txs = [
    tx("1", "2026-03-05T10:00:00Z", 5000, "expense"),
    tx("2", "2026-03-06T10:00:00Z", 9000, "transfer", { transferGroup: "g" }),
    tx("3", "2026-03-06T10:00:00Z", 9000, "transfer", { transferGroup: "g" }),
    tx("4", "2026-04-02T10:00:00Z", 1200, "refund"),
    tx("5", "2026-04-03T10:00:00Z", 20000, "income"),
  ];
  assert.deepEqual(cashflow(txs, { from: "2026-03-01", to: "2026-05-01" }), [
    row("2026-03", 0, 5000),
    row("2026-04", 20000, -1200),
  ]);
});
test("duplicate ids count once (first wins); empty months present", () => {
  const txs = [
    tx("1", "2026-01-10T10:00:00Z", 100, "expense"),
    tx("1", "2026-01-10T10:00:00Z", 100, "expense"),
    tx("1", "2026-03-10T10:00:00Z", 999, "expense"),
  ];
  assert.deepEqual(cashflow(txs, { from: "2026-01-01", to: "2026-04-01" }), [
    row("2026-01", 0, 100),
    row("2026-02", 0, 0),
    row("2026-03", 0, 0),
  ]);
});
test("year wrap and short range", () => {
  const r = cashflow([], { from: "2025-11-15", to: "2026-01-02" });
  assert.deepEqual(
    r.map((x: any) => x.period),
    ["2025-11", "2025-12", "2026-01"],
  );
  assert.deepEqual(cashflow([tx("1", "2025-12-31T12:00:00Z", 1, "income")], { from: "2025-12-31", to: "2026-01-01" }), [
    row("2025-12", 1, 0),
  ]);
  assert.deepEqual(cashflow([], { from: "2026-03-01", to: "2026-03-01" }), []);
});
test("input is not mutated or reordered; order does not matter", () => {
  const a = Object.freeze(
    [tx("2", "2026-03-12T10:00:00Z", 5, "expense"), tx("1", "2026-03-02T10:00:00Z", 7, "income")].map((t) =>
      Object.freeze(t),
    ),
  );
  const copy = JSON.stringify(a);
  const r1 = cashflow(a as any, { from: "2026-03-01", to: "2026-04-01" });
  assert.equal(JSON.stringify(a), copy);
  const r2 = cashflow([...a].reverse() as any, { from: "2026-03-01", to: "2026-04-01" });
  assert.deepEqual(r1, r2);
});
test("machine TZ does not leak in", () => {
  const txs = [tx("1", "2026-03-01T00:30:00Z", 100, "expense"), tx("2", "2026-03-31T23:30:00Z", 100, "expense")];
  assert.deepEqual(cashflow(txs, { from: "2026-03-01", to: "2026-04-01" }), [row("2026-03", 0, 200)]);
});
