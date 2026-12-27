import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { run } from "../src/cli.js";

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ledger-"));
  const lines = [];
  const call = (...argv) => run(argv, { ledgerPath: path.join(dir, "l.json"), out: (l) => lines.push(l) });
  return { call, lines, file: path.join(dir, "l.json") };
}

test("add, list, balance", () => {
  const { call, lines } = setup();
  assert.equal(call("add", "2026-03-01", "Food", "-1250", "lunch"), 0);
  assert.equal(call("add", "2026-03-02", "Pay", "300000"), 0);
  lines.length = 0;
  call("list");
  assert.deepEqual(lines, ["e1 2026-03-01 Food -1250 lunch", "e2 2026-03-02 Pay 300000"]);
  lines.length = 0;
  call("balance");
  assert.deepEqual(lines, ["balance 298750"]);
});
test("bad input gives exit 2", () => {
  const { call } = setup();
  assert.equal(call("add", "2026-03-01", "Food", "1.5"), 2);
  assert.equal(call("nope"), 2);
});
