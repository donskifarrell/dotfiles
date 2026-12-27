import test from "node:test";
import assert from "node:assert/strict";
import { createLoader } from "../src/loader.js";

test("loads and caches", async () => {
  let n = 0;
  const l = createLoader(async (k) => k + ":" + ++n);
  assert.equal(await l.load("a"), "a:1");
  assert.equal(await l.load("a"), "a:1");
});
test("retries a transient failure", async () => {
  let n = 0;
  const l = createLoader(
    async () => {
      if (++n < 2) throw new Error("boom");
      return "ok";
    },
    { sleep: async () => {} },
  );
  assert.equal(await l.load("k"), "ok");
});
