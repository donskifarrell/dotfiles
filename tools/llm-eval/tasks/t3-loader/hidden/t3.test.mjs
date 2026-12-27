import test from "node:test";
import assert from "node:assert/strict";
const { createLoader } = await import(process.env.REPO + "/src/loader.js");
const tick = () => new Promise((r) => setImmediate(r));
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((a, b) => {
    resolve = a;
    reject = b;
  });
  return { promise, resolve, reject };
};

test("API shape", () => {
  const l = createLoader(async () => 1);
  assert.deepEqual(Object.keys(l).sort(), ["clear", "load"]);
  assert.equal(typeof l.load("x").then, "function");
});
test("concurrent loads share one fetch", async () => {
  let calls = 0;
  const d = deferred();
  const l = createLoader(() => {
    calls++;
    return d.promise;
  });
  const ps = Array.from({ length: 10 }, () => l.load("k"));
  await tick();
  d.resolve(42);
  assert.deepEqual(await Promise.all(ps), Array(10).fill(42));
  assert.equal(calls, 1);
  assert.equal(await l.load("k"), 42);
  assert.equal(calls, 1);
});
test("concurrent loads share the rejection; failure is not cached", async () => {
  let calls = 0;
  const err = new Error("nope");
  const l = createLoader(
    async () => {
      calls++;
      throw err;
    },
    { retries: 1, sleep: async () => {} },
  );
  const rs = await Promise.allSettled([l.load("k"), l.load("k"), l.load("k")]);
  assert.ok(rs.every((r) => r.status === "rejected" && r.reason === err));
  assert.equal(calls, 2);
  await assert.rejects(l.load("k"), err);
  assert.equal(calls, 4);
});
test("retry with exponential backoff, success on last attempt", async () => {
  const sleeps = [];
  let n = 0;
  const l = createLoader(
    async () => {
      if (++n <= 2) throw new Error("t" + n);
      return "ok";
    },
    {
      retries: 2,
      backoffMs: 10,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    },
  );
  assert.equal(await l.load("k"), "ok");
  assert.deepEqual(sleeps, [10, 20]);
  assert.equal(n, 3);
});
test("exhausted retries throw the last error after 1+retries calls", async () => {
  let n = 0;
  const l = createLoader(
    async () => {
      throw new Error("e" + ++n);
    },
    { retries: 2, sleep: async () => {} },
  );
  await assert.rejects(l.load("k"), { message: "e3" });
  assert.equal(n, 3);
});
test("retry budgets are independent across keys", async () => {
  const seen = {};
  const l = createLoader(
    async (k) => {
      seen[k] = (seen[k] ?? 0) + 1;
      if (seen[k] <= 2) throw new Error("x");
      return k;
    },
    { retries: 2, sleep: tick },
  );
  assert.deepEqual(await Promise.all([l.load("a"), l.load("b"), l.load("c")]), ["a", "b", "c"]);
  assert.deepEqual(seen, { a: 3, b: 3, c: 3 });
});
test("retry budget is fresh for each separate load", async () => {
  let n = 0;
  const l = createLoader(
    async () => {
      n++;
      if (n === 1 || n === 2 || n === 4 || n === 5) throw new Error("x");
      return n;
    },
    { retries: 2, sleep: async () => {} },
  );
  assert.equal(await l.load("a"), 3);
  assert.equal(await l.load("b"), 6);
});
test("clear(key) during flight: waiters get the value, cache is not populated", async () => {
  let calls = 0;
  const ds = [deferred(), deferred()];
  const l = createLoader(() => ds[calls++].promise);
  const p1 = l.load("k");
  await tick();
  l.clear("k");
  ds[0].resolve("old");
  assert.equal(await p1, "old");
  const p2 = l.load("k");
  await tick();
  assert.equal(calls, 2);
  ds[1].resolve("new");
  assert.equal(await p2, "new");
  assert.equal(await l.load("k"), "new");
  assert.equal(calls, 2);
});
test("clear() during flight does not repopulate; clear(key) leaves other keys", async () => {
  let calls = 0;
  const d = deferred();
  const l = createLoader((k) => {
    calls++;
    return k === "slow" ? d.promise : Promise.resolve(k);
  });
  await l.load("fast");
  const p = l.load("slow");
  await tick();
  l.clear();
  d.resolve("s");
  await p;
  await l.load("slow");
  await l.load("fast");
  assert.equal(calls, 4);
  l.clear("slow");
  await l.load("fast");
  assert.equal(calls, 4);
});
