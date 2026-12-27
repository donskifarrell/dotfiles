import test from "node:test";
import assert from "node:assert/strict";
import { quote } from "../src/pricing.js";

test("empty order costs nothing", () => {
  assert.equal(quote({ country: "GB", tier: "basic", lines: [] }).totalMinor, 0);
});
