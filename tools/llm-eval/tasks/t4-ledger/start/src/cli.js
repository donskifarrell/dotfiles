// run(argv, { ledgerPath, out }) -> exit code. `out(line)` receives each output line.
import { loadLedger, saveLedger } from "./ledger.js";
import { addEntry, balance, listEntries } from "./service.js";

export function run(argv, { ledgerPath, out }) {
  const [cmd, ...args] = argv;
  try {
    const ledger = loadLedger(ledgerPath);
    switch (cmd) {
      case "add": {
        const [date, category, amount, ...note] = args;
        const e = addEntry(ledger, { date, category, amountMinor: Number(amount), note: note.join(" ") });
        saveLedger(ledgerPath, ledger);
        out(`added ${e.id}`);
        return 0;
      }
      case "list":
        for (const e of listEntries(ledger, args[0]))
          out(`${e.id} ${e.date} ${e.category} ${e.amountMinor}${e.note ? " " + e.note : ""}`);
        return 0;
      case "balance":
        out(`balance ${balance(ledger)}`);
        return 0;
      default:
        out("usage: ledger add|list|balance");
        return 2;
    }
  } catch (err) {
    out("error: " + err.message);
    return 2;
  }
}
