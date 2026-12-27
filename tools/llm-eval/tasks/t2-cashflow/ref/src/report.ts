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
  if (opts.to <= opts.from) return [];
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: opts.timeZone ?? "UTC",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const rows = new Map<string, Row>();
  const [fy, fm] = opts.from.split("-").map(Number);
  const [ty, tm, td] = opts.to.split("-").map(Number);
  const last = new Date(Date.UTC(ty, tm - 1, td - 1));
  for (
    let y = fy, m = fm;
    y < last.getUTCFullYear() || (y === last.getUTCFullYear() && m <= last.getUTCMonth() + 1);
    m === 12 ? (y++, (m = 1)) : m++
  ) {
    const period = y + "-" + String(m).padStart(2, "0");
    rows.set(period, { period, incomeMinor: 0, expenseMinor: 0, netMinor: 0 });
  }
  const seen = new Set<string>();
  for (const t of txs) {
    if (seen.has(t.id)) continue;
    seen.add(t.id);
    if (t.kind === "transfer") continue;
    const d = fmt.format(new Date(t.timestamp));
    if (d < opts.from || d >= opts.to) continue;
    const r = rows.get(d.slice(0, 7))!;
    if (t.kind === "income") r.incomeMinor += t.amountMinor;
    else if (t.kind === "expense") r.expenseMinor += t.amountMinor;
    else r.expenseMinor -= t.amountMinor;
  }
  for (const r of rows.values()) r.netMinor = r.incomeMinor - r.expenseMinor;
  return [...rows.values()];
}
