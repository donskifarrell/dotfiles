// quote(order) -> price breakdown. See docs/ for the pricing rules (start at docs/INDEX.md).
export function quote(order) {
  if (order.lines.length === 0)
    return { lines: [], subtotalMinor: 0, discountMinor: 0, netMinor: 0, taxMinor: 0, shippingMinor: 0, totalMinor: 0 };
  throw new Error("not implemented");
}
