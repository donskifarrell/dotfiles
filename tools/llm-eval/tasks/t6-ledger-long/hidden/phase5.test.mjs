import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fixture, svc, led } from "./common.mjs";
const orig = JSON.parse(fs.readFileSync(new URL("./fixtures/v1-ledger.json", import.meta.url), "utf8"));

test("void appends a reversing entry; history untouched", () => {
  const f = fixture();
  const r = f.call("void", "e3");
  assert.deepEqual([r.code, r.lines], [0, ["voided e3 as e7"]]);
  const d = f.read();
  assert.deepEqual(d.entries.slice(0, 6), orig.entries);
  assert.equal(d.entries.length, 7);
  assert.deepEqual(d.entries[6], {
    id: "e7",
    date: "2026-02-03",
    category: "Food",
    amountMinor: 7500,
    note: "void e3",
    voidOf: "e3",
  });
  assert.deepEqual(f.call("balance").lines, ["balance 243000"]);
  assert.equal(d.version, 1);
});
test("void errors leave the file unchanged", () => {
  const f = fixture();
  f.call("void", "e3");
  const before = fs.readFileSync(f.file, "utf8");
  for (const id of ["e3", "e7", "e99", ""]) {
    const r = f.call("void", id);
    assert.equal(r.code, 2, id);
    assert.ok(r.lines[0].startsWith("error: "));
  }
  assert.equal(f.call("void").code, 2);
  assert.equal(fs.readFileSync(f.file, "utf8"), before);
});
test("budgets, list and csv treat voids as normal entries", () => {
  const f = fixture();
  f.call("void", "e3");
  f.call("budget", "set", "Food", "5000");
  assert.deepEqual(f.call("budget", "status", "2026-02").lines, ["Food limit=5000 spent=0 remaining=5000"]);
  assert.equal(f.call("list", "2026-02").lines.at(-1), "e7 2026-02-03 Food 7500 void e3");
  assert.equal(f.call("export", "csv", "2026-02").lines.at(-1), "e7,2026-02-03,Food,7500,void e3");
});
test("service API and ids keep counting; tags still work after a void", () => {
  const l = led.loadLedger(fixture().file);
  const v = svc.voidEntry(l, "e1");
  assert.equal(v.id, "e7");
  assert.equal(svc.addEntry(l, { date: "2026-05-01", category: "X", amountMinor: -5 }).id, "e8");
  assert.throws(() => svc.voidEntry(l, "e1"));
});
test("invariant: nothing ever removes or edits entries (full history survives a long workflow)", () => {
  const f = fixture();
  f.call("add", "2026-04-01", "Food", "-500", "a,b", "--tag", "x");
  f.call("void", "e7");
  f.call("budget", "set", "Food", "100", "--rollover");
  f.call("export", "csv");
  f.call("list", "--tag", "x");
  const d = f.read();
  assert.deepEqual(d.entries.slice(0, 6), orig.entries);
  assert.deepEqual(
    d.entries.map((e) => e.id),
    ["e1", "e2", "e3", "e4", "e5", "e6", "e7", "e8"],
  );
  assert.equal(d.entries[6].tags.join(), "x");
});
