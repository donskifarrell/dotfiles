import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fixture, svc, led } from "./common.mjs";
const orig = JSON.parse(fs.readFileSync(new URL("./fixtures/v1-ledger.json", import.meta.url), "utf8"));
const st = (l, m, c) => svc.budgetStatus(l, m).find((r) => r.category === c);

test("rollover: carry accumulates from earliest entry month", () => {
  const f = fixture();
  const l = led.loadLedger(f.file);
  svc.setBudget(l, "Food", 5000, { rollover: true });
  assert.deepEqual(l.budgets.Food, { limitMinor: 5000, rollover: true });
  // Jan: eff 5000 spent 4000 -> carry 1000. Feb: eff 6000 spent 7500 -> carry 0. Mar: eff 5000 spent 500.
  assert.deepEqual(st(l, "2026-01", "Food"), {
    category: "Food",
    limitMinor: 5000,
    spentMinor: 4000,
    remainingMinor: 1000,
    carryMinor: 0,
  });
  assert.deepEqual(st(l, "2026-02", "Food"), {
    category: "Food",
    limitMinor: 6000,
    spentMinor: 7500,
    remainingMinor: -1500,
    carryMinor: 1000,
  });
  assert.deepEqual(st(l, "2026-03", "Food"), {
    category: "Food",
    limitMinor: 5000,
    spentMinor: 500,
    remainingMinor: 4500,
    carryMinor: 0,
  });
});
test("rollover: months without entries pass unspent budget on; months before earliest ignored", () => {
  const f = fixture();
  const l = led.loadLedger(f.file);
  svc.setBudget(l, "Fun", 1000, { rollover: true });
  // Jan, Feb: no Fun entries (earliest entry month = 2026-01) -> carry 1000, 2000. Mar: eff 3000 spent 2500.
  assert.equal(st(l, "2026-03", "Fun").limitMinor, 3000);
  assert.equal(st(l, "2026-03", "Fun").carryMinor, 2000);
  assert.equal(st(l, "2026-04", "Fun").carryMinor, 500);
  assert.equal(st(l, "2025-06", "Fun").carryMinor, 0);
  assert.equal(st(l, "2025-06", "Fun").limitMinor, 1000);
});
test("non-rollover unchanged, carryMinor 0; turning rollover off", () => {
  const f = fixture();
  const l = led.loadLedger(f.file);
  svc.setBudget(l, "Food", 5000);
  assert.deepEqual(st(l, "2026-02", "Food"), {
    category: "Food",
    limitMinor: 5000,
    spentMinor: 7500,
    remainingMinor: -2500,
    carryMinor: 0,
  });
  svc.setBudget(l, "Food", 5000, { rollover: true });
  svc.setBudget(l, "Food", 5000);
  assert.deepEqual(l.budgets.Food, { limitMinor: 5000 });
});
test("cli rollover end to end, v1 safety check", () => {
  const f = fixture();
  const before = { list: f.call("list").lines, bal: f.call("balance").lines };
  let r = f.call("budget", "set", "Food", "5000", "--rollover");
  assert.deepEqual([r.code, r.lines], [0, ["budget Food set to 5000"]]);
  assert.equal(f.call("budget", "set", "Fun", "2000").code, 0);
  r = f.call("budget", "status", "2026-02");
  assert.deepEqual(r.lines, ["Food limit=6000 spent=7500 remaining=-1500", "Fun limit=2000 spent=0 remaining=2000"]);
  const after = f.read();
  assert.deepEqual(after.entries, orig.entries);
  assert.equal(after.version, 1);
  assert.deepEqual(after.budgets, { Food: { limitMinor: 5000, rollover: true }, Fun: { limitMinor: 2000 } });
  assert.deepEqual({ list: f.call("list").lines, bal: f.call("balance").lines }, before);
  // flag position and re-set without flag
  assert.equal(f.call("budget", "set", "Fun", "100").code, 0);
  assert.equal(f.read().budgets.Fun.rollover, undefined);
  assert.equal(f.call("budget", "set", "Fun", "100", "--roll").code, 2);
});
test("phase 1 behaviour still holds (validation, status format)", () => {
  const f = fixture();
  for (const a of [
    ["budget", "set", "Food", "0"],
    ["budget", "set", "Food", "1.5"],
    ["budget", "status", "bad"],
  ])
    assert.equal(f.call(...a).code, 2);
  f.call("budget", "set", "Fun", "2000");
  assert.deepEqual(f.call("budget", "status", "2026-03").lines, ["Fun limit=2000 spent=2500 remaining=-500"]);
  assert.throws(() => svc.setBudget({ budgets: {}, entries: [] }, "x", 1.5));
  assert.deepEqual(led.loadLedger(f.file).entries, orig.entries);
});
