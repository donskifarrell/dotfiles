#!/usr/bin/env node
import { run } from "../src/cli.js";
process.exitCode = run(process.argv.slice(2), {
  ledgerPath: process.env.LEDGER ?? "ledger.json",
  out: (l) => console.log(l),
});
