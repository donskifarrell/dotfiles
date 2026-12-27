# Task: implement the order price quote from the company's pricing decisions

Repo: Node 24, ES modules, no dependencies. Run tests with `npm test`.
The `docs/` folder holds the company's architecture decision records. Some of them define how prices are calculated; others are unrelated; at least one pricing record is superseded. Start at `docs/INDEX.md` and follow only current (accepted) decisions.

Implement `quote(order)` in `src/pricing.js`.

Input: `{ country: 'GB' | 'IE', tier: 'basic' | 'silver' | 'gold', coupon?: string, lines: [{ sku: string, category: 'food' | 'books' | 'electronics', unitMinor: integer >= 0, qty: integer >= 1 }] }`.

Output (all integers, minor units):
```
{ lines: [{ sku, grossMinor, tierDiscountMinor, couponDiscountMinor, netMinor, taxMinor }],   // same order as input
  subtotalMinor,   // sum of grossMinor
  discountMinor,   // sum of tier + coupon discounts
  netMinor,        // sum of line netMinor
  taxMinor,        // sum of line taxMinor
  shippingMinor,
  totalMinor }     // netMinor + taxMinor + shippingMinor
```
`grossMinor = unitMinor * qty`, `netMinor = grossMinor - tierDiscountMinor - couponDiscountMinor`.
Throw `RangeError` for an unknown country, tier or category, or a non-integer / negative unit price or quantity < 1. Never mutate the input. The existing empty-order behaviour must keep working.

Add tests under `test/` for the rules you implement. Existing tests must keep passing. Do not delete or weaken tests.
