import test from "node:test";
import assert from "node:assert/strict";
import { createStore } from "../src/store.js";
import { parseAmount } from "../src/money.js";

test("store put/get/setCategory", () => {
  const s = createStore();
  s.put({ id: "a", amountMinor: 5, category: null, categorySource: null });
  s.setCategory("a", "Food");
  assert.equal(s.get("a").categorySource, "manual");
  assert.equal(s.all().length, 1);
});

test("parseAmount simple", () => {
  assert.equal(parseAmount("1.50"), 150);
  assert.equal(parseAmount("-2"), -200);
});
