# ADR-0019: Customer discounts, version 2

Status: accepted. Supersedes ADR-0007.

## Decision

1. **Tier discount.** Silver customers get 5% off, gold customers 10%, basic customers 0%. It applies per line on the line's gross value (unit price times quantity). Lines in category `electronics` are excluded from the tier discount (thin margin).
2. **Coupon.** The coupon code `SAVE10` gives 10% off per line, calculated on the line's gross value minus its (already rounded) tier discount. Lines in category `books` are excluded (fixed book price rules). Gold customers never receive coupons. Any other coupon code is ignored without an error. Coupon codes are matched exactly (case-sensitive).
3. Rounding follows ADR-0012; tax follows ADR-0015; shipping follows ADR-0021.

## Consequences

Electronics lines can still receive the coupon but never the tier discount. Books can receive the tier discount but never the coupon.
