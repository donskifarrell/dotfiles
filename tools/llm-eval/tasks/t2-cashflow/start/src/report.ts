export type Kind = "income" | "expense" | "transfer" | "refund";
export interface Tx {
  id: string;
  accountId: string;
  timestamp: string; // ISO-8601 instant, always UTC ("...Z")
  amountMinor: number; // positive integer magnitude, direction comes from `kind`
  kind: Kind;
  transferGroup?: string;
}
export interface Row {
  period: string; // "YYYY-MM"
  incomeMinor: number;
  expenseMinor: number;
  netMinor: number;
}

export function cashflow(txs: Tx[], opts: { from: string; to: string; timeZone?: string }): Row[] {
  const rows = new Map<string, Row>();
  txs.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  for (const t of txs) {
    const d = new Date(t.timestamp);
    const iso =
      d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    if (iso < opts.from || iso > opts.to) continue;
    const period = iso.slice(0, 7);
    const r = rows.get(period) ?? { period, incomeMinor: 0, expenseMinor: 0, netMinor: 0 };
    if (t.kind === "income") r.incomeMinor += t.amountMinor;
    else r.expenseMinor += t.amountMinor;
    r.netMinor = r.incomeMinor - r.expenseMinor;
    rows.set(period, r);
  }
  return [...rows.values()];
}
