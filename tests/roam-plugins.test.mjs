import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile, symlink } from "node:fs/promises";
import { reports } from "../modules/den/aspects/apps/_roam-vulnix/plugin/reports.ts";
import { own, previous } from "../modules/den/aspects/apps/_roam-messages/plugin/history.ts";

test("Only my committed messages count, across page boundaries", async () => {
  const entry = (id, person, kind = "input") => ({
    id,
    kind,
    data: { author: { kind: "person", person } },
  });
  const select = (items) => own(items, "me", ["input", "chat"]);
  const pages = [[entry(6, "other")], [entry(4, "me", "assistant")], [entry(1, "me"), entry(2, "me", "chat")]];
  const ends = [];
  assert.equal(
    await previous(7, select, async (end) => {
      ends.push(end);
      return { items: pages.shift(), more: true };
    }),
    2,
  );
  assert.deepEqual(ends, [6, 5, 3]);
  assert.equal(await previous(1, select, assert.fail), undefined);
  assert.equal(await previous(2, select, async () => ({ items: [], more: false })), undefined);
  await assert.rejects(
    previous(5, select, async () => {
      throw Error("offline");
    }),
    /offline/,
  );
});

const pkg = {
  pname: "example",
  version: "1",
  affected_by: ["CVE-2025-1234", "CVE-2025-4321"],
  cvssv3_basescore: { "CVE-2025-4321": 9 },
};
const scan = {
  scanned_at: "2025-01-01T00:00:00Z",
  skipped_paths: 2,
  packages: [pkg, pkg],
};
async function fixture(t) {
  const dir = await mkdtemp("./.roam-fixture-");
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test("Failure preserves the last completed scan, without exposing raw diagnostics", async (t) => {
  const dir = await fixture(t);
  await writeFile(`${dir}/abhaile.json`, JSON.stringify({ ...scan, closure: "private" }));
  await writeFile(`${dir}/abhaile.error.json`, "private");
  await symlink("abhaile.json", `${dir}/eachtrach.json`);
  const [a, e] = await reports(dir);
  assert.deepEqual(
    a.findings.map((f) => f.score),
    [9, null],
  );
  assert.equal(a.warnings.length, 3);
  assert.doesNotMatch(JSON.stringify(a), /private/);
  assert.equal(e.time, null);
});
test("Bad or absent reports do not suppress a second valid empty scan", async (t) => {
  const dir = await fixture(t);
  await writeFile(
    `${dir}/eachtrach.json`,
    JSON.stringify({
      ...scan,
      scanned_at: new Date().toISOString(),
      skipped_paths: 0,
      packages: [],
    }),
  );
  for (const row of [
    undefined,
    "invalid",
    ...["bad", [], { "CVE-2025-4321": 11 }].map((scores) =>
      JSON.stringify({
        ...scan,
        packages: [{ ...pkg, cvssv3_basescore: scores }],
      }),
    ),
  ]) {
    if (row) await writeFile(`${dir}/abhaile.json`, row);
    const [a, e] = await reports(dir);
    assert.equal(a.time, null);
    assert.ok(a.warnings.length);
    assert.ok(e.time);
    assert.deepEqual(e.warnings, []);
    assert.deepEqual(e.findings, []);
  }
});
