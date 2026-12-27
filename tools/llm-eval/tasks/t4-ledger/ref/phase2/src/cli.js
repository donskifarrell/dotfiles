// run(argv, { ledgerPath, out }) -> exit code. `out(line)` receives each output line.
import { loadLedger, saveLedger } from "./ledger.js";
import { addEntry, balance, listEntries, setBudget, budgetStatus } from "./service.js";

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
      case "budget": {
        if (args[0] === "set") {
          const rest0 = args.slice(1);
          const rollover = rest0.includes("--rollover");
          const [category, limit, ...rest] = rest0.filter((a) => a !== "--rollover");
          if (rest.length) throw new Error("unexpected arguments");
          if (!/^\d+$/.test(limit ?? "")) throw new Error("limitMinor must be an integer");
          setBudget(ledger, category, Number(limit), { rollover });
          saveLedger(ledgerPath, ledger);
          out(`budget ${category} set to ${limit}`);
          return 0;
        }
        if (args[0] === "status") {
          for (const r of budgetStatus(ledger, args[1] ?? ""))
            out(`${r.category} limit=${r.limitMinor} spent=${r.spentMinor} remaining=${r.remainingMinor}`);
          return 0;
        }
        out("error: unknown budget command");
        return 2;
      }
      default:
        out("usage: ledger add|list|balance");
        return 2;
    }
  } catch (err) {
    out("error: " + err.message);
    return 2;
  }
}
