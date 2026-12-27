# ADR-0012: Money rounding

Status: accepted

## Context

Totals drifted by one minor unit between the storefront and the ledger because different layers rounded at different points.

## Decision

- All money is integer minor units. Never use floating-point for money.
- A percentage amount is computed per order line as `base * percent / 100` and rounded **half to even** (banker's rounding) to a whole minor unit. Exactly .5 goes to the nearest even integer: 2.5 -> 2, 3.5 -> 4, 0.5 -> 0.
- Round each percentage amount on its own (a tier discount, a coupon discount, a tax amount are three separate roundings). Later steps use the rounded values of earlier steps.
- Never round an order total; totals are sums of already-rounded integers.

## Consequences

Services that compute prices must reproduce this order of operations exactly.
