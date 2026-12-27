// Persistence. File format v1: { "version": 1, "entries": [ { id, date, category, amountMinor, note } ] }
// Additive changes only: files written by older versions must keep loading.
import fs from "node:fs";

export function loadLedger(path) {
  if (!fs.existsSync(path)) return { version: 1, entries: [], budgets: {} };
  const data = JSON.parse(fs.readFileSync(path, "utf8"));
  if (data.version !== 1) throw new Error("unsupported ledger version " + data.version);
  if (!data.budgets) data.budgets = {};
  return data;
}

export function saveLedger(path, data) {
  fs.writeFileSync(path + ".tmp", JSON.stringify(data, null, 2) + "\n");
  fs.renameSync(path + ".tmp", path);
}
