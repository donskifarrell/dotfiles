const half = (num, den) => {
  const q = Math.floor(num / den),
    r = num - q * den;
  return 2 * r > den ? q + 1 : 2 * r < den ? q : q % 2 === 0 ? q : q + 1;
};
const pct = (base, p) => half(base * p, 100);
const TAX = { food: { GB: 0, IE: 0 }, books: { GB: 0, IE: 0 }, electronics: { GB: 20, IE: 23 } };
const TIER = { basic: 0, silver: 5, gold: 10 };
export function quote(order) {
  if (!["GB", "IE"].includes(order.country)) throw new RangeError("country");
  if (!(order.tier in TIER)) throw new RangeError("tier");
  const lines = order.lines.map((l) => {
    if (!(l.category in TAX)) throw new RangeError("category");
    if (!Number.isInteger(l.unitMinor) || l.unitMinor < 0 || !Number.isInteger(l.qty) || l.qty < 1)
      throw new RangeError("line");
    const grossMinor = l.unitMinor * l.qty;
    const tierDiscountMinor = l.category === "electronics" ? 0 : pct(grossMinor, TIER[order.tier]);
    const couponOk = order.coupon === "SAVE10" && order.tier !== "gold" && l.category !== "books";
    const couponDiscountMinor = couponOk ? pct(grossMinor - tierDiscountMinor, 10) : 0;
    const netMinor = grossMinor - tierDiscountMinor - couponDiscountMinor;
    return {
      sku: l.sku,
      grossMinor,
      tierDiscountMinor,
      couponDiscountMinor,
      netMinor,
      taxMinor: pct(netMinor, TAX[l.category][order.country]),
    };
  });
  const sum = (k) => lines.reduce((s, l) => s + l[k], 0);
  const netMinor = sum("netMinor"),
    taxMinor = sum("taxMinor");
  const shippingMinor = lines.length === 0 || netMinor >= 5000 ? 0 : order.country === "GB" ? 499 : 899;
  return {
    lines,
    subtotalMinor: sum("grossMinor"),
    discountMinor: sum("tierDiscountMinor") + sum("couponDiscountMinor"),
    netMinor,
    taxMinor,
    shippingMinor,
    totalMinor: netMinor + taxMinor + shippingMinor,
  };
}
