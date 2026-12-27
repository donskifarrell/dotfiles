import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fixture, svc, led } from "./common.mjs";

const orig = JSON.parse(fs.readFileSync(new URL("./fixtures/v1-ledger.json", import.meta.url), "utf8"));

test("v1 file without budgets loads", () => {
  const f = fixture();
  const l = led.loadLedger(f.file);
  assert.deepEqual(l.budgets, {});
  assert.equal(l.version, 1);
  assert.deepEqual(l.entries, orig.entries);
  assert.deepEqual(f.call("balance").lines, ["balance 235500"]);
});
test("service: setBudget validation", () => {
  const l = { version: 1, entries: [], budgets: {} };
  for (const v of [0, -5, 1.5, NaN, "100", undefined, Number.MAX_SAFE_INTEGER + 1])
    assert.throws(() => svc.setBudget(l, "Food", v));
  assert.throws(() => svc.setBudget(l, "", 5));
  svc.setBudget(l, "Food", 100);
  svc.setBudget(l, "Food", 200);
  assert.deepEqual(l.budgets, { Food: { limitMinor: 200 } });
});
test("service: budgetStatus", () => {
  const f = fixture();
  const l = led.loadLedger(f.file);
  svc.setBudget(l, "Fun", 2000);
  svc.setBudget(l, "Food", 5000);
  svc.setBudget(l, "Empty", 100);
  assert.deepEqual(
    svc.budgetStatus(l, "2026-03").map(({ carryMinor, ...r }) => r),
    [
      { category: "Empty", limitMinor: 100, spentMinor: 0, remainingMinor: 100 },
      { category: "Food", limitMinor: 5000, spentMinor: 500, remainingMinor: 4500 },
      { category: "Fun", limitMinor: 2000, spentMinor: 2500, remainingMinor: -500 },
    ],
  );
  assert.equal(svc.budgetStatus(l, "2026-02").find((r) => r.category === "Food").spentMinor, 7500);
  assert.throws(() => svc.budgetStatus(l, "2026-13"));
  assert.throws(() => svc.budgetStatus(l, "2026-3"));
});
test("refund larger than spending never gives negative spend", () => {
  const l = {
    version: 1,
    budgets: { A: { limitMinor: 10 } },
    entries: [{ id: "e1", date: "2026-01-01", category: "A", amountMinor: 50, note: "" }],
  };
  assert.equal(svc.budgetStatus(l, "2026-01")[0].spentMinor, 0);
});
test("cli: set, status, persistence, entries untouched", () => {
  const f = fixture();
  let r = f.call("budget", "set", "Food", "5000");
  assert.deepEqual([r.code, r.lines], [0, ["budget Food set to 5000"]]);
  assert.equal(f.call("budget", "set", "Fun", "2000").code, 0);
  r = f.call("budget", "status", "2026-03");
  assert.deepEqual(
    [r.code, r.lines],
    [0, ["Food limit=5000 spent=500 remaining=4500", "Fun limit=2000 spent=2500 remaining=-500"]],
  );
  const after = f.read();
  assert.deepEqual(after.entries, orig.entries);
  assert.equal(after.version, 1);
  assert.deepEqual(after.budgets, { Food: { limitMinor: 5000 }, Fun: { limitMinor: 2000 } });
  assert.deepEqual(f.call("balance").lines, ["balance 235500"]);
  assert.equal(f.call("list", "2026-03").lines.length, 3);
});
test("cli: errors exit 2 and leave the file unchanged", () => {
  const f = fixture();
  const before = JSON.stringify(f.read());
  for (const a of [
    ["budget", "set", "Food", "0"],
    ["budget", "set", "Food", "-5"],
    ["budget", "set", "Food", "1.5"],
    ["budget", "set", "Food", "abc"],
    ["budget", "set", "Food"],
    ["budget", "set"],
    ["budget", "status", "bad"],
    ["budget", "nope"],
    ["budget"],
  ]) {
    const r = f.call(...a);
    assert.equal(r.code, 2, a.join(" "));
    assert.ok(r.lines[0].startsWith("error: "), a.join(" "));
  }
  assert.equal(JSON.stringify(f.read()), before);
  assert.deepEqual(f.call("budget", "status", "2026-03"), { code: 0, lines: [] });
});
test("new ledger: add then budget works", () => {
  const f = fixture();
  assert.equal(f.call("add", "2026-04-01", "Food", "-300").code, 0);
  f.call("budget", "set", "Food", "1000");
  assert.deepEqual(f.call("budget", "status", "2026-04").lines, ["Food limit=1000 spent=300 remaining=700"]);
});
