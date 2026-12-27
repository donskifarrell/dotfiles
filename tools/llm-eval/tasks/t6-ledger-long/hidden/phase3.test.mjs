import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fixture, svc } from "./common.mjs";
const orig = JSON.parse(fs.readFileSync(new URL("./fixtures/v1-ledger.json", import.meta.url), "utf8"));

test("csv header and rows for the fixture; month filter", () => {
  const f = fixture();
  const r = f.call("export", "csv");
  assert.equal(r.code, 0);
  assert.equal(r.lines[0], "id,date,category,amountMinor,note");
  assert.equal(r.lines.length, 7);
  assert.equal(r.lines[1], "e1,2026-01-05,Food,-4000,shop");
  assert.equal(r.lines[2], "e2,2026-01-20,Pay,250000,");
  assert.deepEqual(
    f.call("export", "csv", "2026-03").lines.map((l) => l.split(",")[0]),
    ["id", "e4", "e5", "e6"],
  );
});
test("csv quoting", () => {
  const l = {
    version: 1,
    budgets: {},
    entries: [
      { id: "e1", date: "2026-01-01", category: "A", amountMinor: -1, note: "a,b" },
      { id: "e2", date: "2026-01-01", category: "A", amountMinor: -1, note: 'say "hi"' },
      { id: "e3", date: "2026-01-01", category: "A", amountMinor: -1, note: "two\nlines" },
      { id: "e4", date: "2026-01-01", category: "A,B", amountMinor: -1, note: "plain" },
      { id: "e5", date: "2026-01-01", category: "A", amountMinor: -1, note: "cr\rx" },
    ],
  };
  assert.deepEqual(svc.exportCsv(l), [
    "id,date,category,amountMinor,note",
    'e1,2026-01-01,A,-1,"a,b"',
    'e2,2026-01-01,A,-1,"say ""hi"""',
    'e3,2026-01-01,A,-1,"two\nlines"',
    'e4,2026-01-01,"A,B",-1,plain',
    'e5,2026-01-01,A,-1,"cr\rx"',
  ]);
});
test("csv errors, export does not write", () => {
  const f = fixture();
  const before = fs.readFileSync(f.file, "utf8");
  for (const a of [["export"], ["export", "json"], ["export", "csv", "bad"], ["export", "csv", "2026-13"]]) {
    const r = f.call(...a);
    assert.equal(r.code, 2, a.join(" "));
    assert.ok(r.lines[0].startsWith("error: "));
  }
  f.call("export", "csv");
  assert.equal(fs.readFileSync(f.file, "utf8"), before);
  assert.throws(() => svc.exportCsv({ entries: [] }, "2026-1"));
  assert.deepEqual(svc.exportCsv({ entries: [] }), ["id,date,category,amountMinor,note"]);
});
test("earlier behaviour intact", () => {
  const f = fixture();
  f.call("budget", "set", "Food", "5000", "--rollover");
  assert.deepEqual(f.call("budget", "status", "2026-02").lines[0], "Food limit=6000 spent=7500 remaining=-1500");
  assert.deepEqual(f.read().entries, orig.entries);
});
