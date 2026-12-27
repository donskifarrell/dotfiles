# ADR-0021: Shipping charges

Status: accepted

## Decision

- Shipping depends on the order's net subtotal: the sum of all line net values (after tier and coupon discounts, before tax).
- A net subtotal of 5000 minor units or more ships free.
- Below that, shipping is 499 for country GB and 899 for country IE.
- An order with no lines has no shipping charge.
- Shipping is not taxed and not discounted.
