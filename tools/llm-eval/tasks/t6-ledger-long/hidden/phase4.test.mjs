import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fixture } from "./common.mjs";
const orig = JSON.parse(fs.readFileSync(new URL("./fixtures/v1-ledger.json", import.meta.url), "utf8"));

test("tags stored, order kept, duplicates removed, not in note", () => {
  const f = fixture();
  assert.equal(
    f.call("add", "2026-04-01", "Food", "-500", "lunch", "out", "--tag", "work", "--tag", "team", "--tag", "work").code,
    0,
  );
  const e = f.read().entries.at(-1);
  assert.deepEqual([e.note, e.tags, e.id], ["lunch out", ["work", "team"], "e7"]);
  assert.equal(f.call("add", "--tag", "x", "2026-04-02", "Food", "-1").code, 2);
  assert.equal(f.call("add", "2026-04-02", "Food", "-100", "--tag", "solo").code, 0);
  assert.equal(f.read().entries.at(-1).note, "");
});
test("untagged entries have no tags property; old entries untouched", () => {
  const f = fixture();
  f.call("add", "2026-04-01", "Food", "-500", "plain");
  const d = f.read();
  assert.equal("tags" in d.entries.at(-1), false);
  assert.deepEqual(d.entries.slice(0, 6), orig.entries);
});
test("bad tags rejected, file unchanged", () => {
  const f = fixture();
  const before = fs.readFileSync(f.file, "utf8");
  for (const t of ["a b", "a,b", ""]) {
    const r = f.call("add", "2026-04-01", "Food", "-5", "--tag", t);
    assert.equal(r.code, 2, JSON.stringify(t));
    assert.equal(r.lines[0], "error: bad tag");
  }
  assert.equal(f.call("add", "2026-04-01", "Food", "-5", "--tag").code, 2);
  assert.equal(fs.readFileSync(f.file, "utf8"), before);
});
test("list shows tags and filters; order of month and flags is free", () => {
  const f = fixture();
  f.call("add", "2026-04-01", "Food", "-500", "lunch", "--tag", "work", "--tag", "team");
  f.call("add", "2026-04-02", "Food", "-200", "--tag", "work");
  f.call("add", "2026-05-02", "Fun", "-300");
  assert.deepEqual(f.call("list", "2026-04").lines, [
    "e7 2026-04-01 Food -500 lunch #work #team",
    "e8 2026-04-02 Food -200 #work",
  ]);
  assert.deepEqual(f.call("list", "--tag", "team").lines, ["e7 2026-04-01 Food -500 lunch #work #team"]);
  assert.deepEqual(f.call("list", "--tag", "work", "--tag", "team", "2026-04").lines.length, 1);
  assert.deepEqual(f.call("list", "2026-04", "--tag", "work").lines.length, 2);
  assert.equal(f.call("list", "--tag", "nope").lines.length, 0);
  assert.equal(f.call("list").lines.length, 9);
});
test("csv unchanged by tags; balance and budgets unaffected", () => {
  const f = fixture();
  f.call("add", "2026-04-01", "Food", "-500", "lunch", "--tag", "work");
  assert.equal(f.call("export", "csv", "2026-04").lines[1], "e7,2026-04-01,Food,-500,lunch");
  assert.deepEqual(f.call("balance").lines, ["balance 235000"]);
});
