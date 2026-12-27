import test from "node:test";
import assert from "node:assert/strict";
const { quote } = await import(process.env.REPO + "/src/pricing.js");
const L = (sku, category, unitMinor, qty = 1) => ({ sku, category, unitMinor, qty });

test("worked example: silver + coupon, mixed categories, GB", () => {
  const o = {
    country: "GB",
    tier: "silver",
    coupon: "SAVE10",
    lines: [L("f", "food", 1999, 2), L("b", "books", 1250), L("e", "electronics", 10000)],
  };
  const q = quote(o);
  // food: gross 3998, tier 5% = 199.9 -> 200, coupon 10% of 3798 = 379.8 -> 380, net 3418, tax 0
  // books: gross 1250, tier 62.5 -> 62 (half-even), no coupon, net 1188
  // electronics: gross 10000, no tier, coupon 1000, net 9000, tax 1800
  assert.deepEqual(q.lines, [
    { sku: "f", grossMinor: 3998, tierDiscountMinor: 200, couponDiscountMinor: 380, netMinor: 3418, taxMinor: 0 },
    { sku: "b", grossMinor: 1250, tierDiscountMinor: 62, couponDiscountMinor: 0, netMinor: 1188, taxMinor: 0 },
    { sku: "e", grossMinor: 10000, tierDiscountMinor: 0, couponDiscountMinor: 1000, netMinor: 9000, taxMinor: 1800 },
  ]);
  assert.deepEqual(
    [q.subtotalMinor, q.discountMinor, q.netMinor, q.taxMinor, q.shippingMinor, q.totalMinor],
    [15248, 1642, 13606, 1800, 0, 15406],
  );
});
test("half-even rounding: 2.5 -> 2, 3.5 -> 4", () => {
  assert.equal(quote({ country: "GB", tier: "silver", lines: [L("a", "food", 50)] }).lines[0].tierDiscountMinor, 2); // 2.5
  assert.equal(quote({ country: "GB", tier: "silver", lines: [L("a", "food", 70)] }).lines[0].tierDiscountMinor, 4); // 3.5
  assert.equal(quote({ country: "GB", tier: "gold", lines: [L("a", "food", 5)] }).lines[0].tierDiscountMinor, 0); // 0.5
});
test("gold never gets coupon; unknown or lowercase coupon ignored", () => {
  const lines = [L("a", "food", 10000)];
  assert.equal(quote({ country: "GB", tier: "gold", coupon: "SAVE10", lines }).lines[0].couponDiscountMinor, 0);
  assert.equal(quote({ country: "GB", tier: "basic", coupon: "save10", lines }).lines[0].couponDiscountMinor, 0);
  assert.equal(quote({ country: "GB", tier: "basic", coupon: "NOPE", lines }).lines[0].couponDiscountMinor, 0);
  assert.equal(quote({ country: "GB", tier: "basic", coupon: "SAVE10", lines }).lines[0].couponDiscountMinor, 1000);
});
test("shipping: threshold on net subtotal (not gross), by country, none for empty", () => {
  assert.equal(quote({ country: "GB", tier: "silver", lines: [L("a", "food", 5200)] }).shippingMinor, 499); // net 4940
  assert.equal(quote({ country: "IE", tier: "silver", lines: [L("a", "food", 5200)] }).shippingMinor, 899);
  assert.equal(quote({ country: "GB", tier: "basic", lines: [L("a", "food", 5000)] }).shippingMinor, 0);
  assert.equal(quote({ country: "GB", tier: "basic", lines: [L("a", "food", 4999)] }).shippingMinor, 499);
  assert.equal(quote({ country: "IE", tier: "basic", lines: [] }).shippingMinor, 0);
});
test("IE electronics tax 23%, tax on net, shipping untaxed", () => {
  const q = quote({ country: "IE", tier: "basic", coupon: "SAVE10", lines: [L("e", "electronics", 1000)] });
  assert.equal(q.lines[0].netMinor, 900);
  assert.equal(q.lines[0].taxMinor, 207);
  assert.equal(q.shippingMinor, 899);
  assert.equal(q.totalMinor, 900 + 207 + 899);
});
test("validation and immutability", () => {
  for (const o of [
    { country: "FR", tier: "basic", lines: [] },
    { country: "GB", tier: "vip", lines: [] },
    { country: "GB", tier: "basic", lines: [L("a", "toys", 1)] },
    { country: "GB", tier: "basic", lines: [L("a", "food", 1.5)] },
    { country: "GB", tier: "basic", lines: [L("a", "food", -1)] },
    { country: "GB", tier: "basic", lines: [L("a", "food", 1, 0)] },
  ])
    assert.throws(() => quote(o), RangeError);
  const o = Object.freeze({
    country: "GB",
    tier: "silver",
    coupon: "SAVE10",
    lines: Object.freeze([Object.freeze(L("a", "food", 123, 3))]),
  });
  assert.doesNotThrow(() => quote(o));
});
// differential test against an independent oracle (seeded)
function oracle(o) {
  const he = (n, d) => {
    const q = Math.floor(n / d),
      r = n - q * d;
    return 2 * r === d ? (q % 2 ? q + 1 : q) : 2 * r > d ? q + 1 : q;
  };
  let net = 0,
    tax = 0,
    gross = 0,
    disc = 0;
  for (const l of o.lines) {
    const g = l.unitMinor * l.qty;
    const t = l.category === "electronics" ? 0 : he(g * { basic: 0, silver: 5, gold: 10 }[o.tier], 100);
    const c = o.coupon === "SAVE10" && o.tier !== "gold" && l.category !== "books" ? he((g - t) * 10, 100) : 0;
    const n = g - t - c;
    const rate = l.category === "electronics" ? (o.country === "GB" ? 20 : 23) : 0;
    gross += g;
    disc += t + c;
    net += n;
    tax += he(n * rate, 100);
  }
  const ship = o.lines.length === 0 || net >= 5000 ? 0 : o.country === "GB" ? 499 : 899;
  return [gross, disc, net, tax, ship, net + tax + ship];
}
test("random orders match oracle", () => {
  let s = 12345;
  const r = (n) => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s % n;
  };
  for (let i = 0; i < 400; i++) {
    const o = {
      country: ["GB", "IE"][r(2)],
      tier: ["basic", "silver", "gold"][r(3)],
      coupon: [undefined, "SAVE10", "save10", "X"][r(4)],
      lines: Array.from({ length: r(5) }, (_, k) =>
        L("s" + k, ["food", "books", "electronics"][r(3)], [0, 5, 50, 70, 99, 1999, 12345][r(7)] + r(3) * 10, 1 + r(4)),
      ),
    };
    const q = quote(o);
    assert.deepEqual(
      [q.subtotalMinor, q.discountMinor, q.netMinor, q.taxMinor, q.shippingMinor, q.totalMinor],
      oracle(o),
      JSON.stringify(o),
    );
  }
});
