# ADR-0015: Sales tax (VAT)

Status: accepted

## Decision

- Tax is calculated per order line on the line's net value (gross minus all discounts of that line), using ADR-0012 rounding.
- Rates by category and country:

| category    | GB  | IE  |
|-------------|-----|-----|
| food        | 0%  | 0%  |
| books       | 0%  | 0%  |
| electronics | 20% | 23% |

- Shipping is not taxed.
- Prices are tax-exclusive: tax is added on top.
