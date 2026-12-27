import test from "node:test";
import assert from "node:assert/strict";
import { cashflow, type Tx } from "../src/report.ts";

test("sums income and expenses for one month", () => {
  const txs: Tx[] = [
    { id: "1", accountId: "a", timestamp: "2026-03-10T12:00:00Z", amountMinor: 100000, kind: "income" },
    { id: "2", accountId: "a", timestamp: "2026-03-12T12:00:00Z", amountMinor: 2550, kind: "expense" },
  ];
  const rows = cashflow(txs, { from: "2026-03-01", to: "2026-04-01", timeZone: "UTC" });
  assert.deepEqual(rows, [{ period: "2026-03", incomeMinor: 100000, expenseMinor: 2550, netMinor: 97450 }]);
});
