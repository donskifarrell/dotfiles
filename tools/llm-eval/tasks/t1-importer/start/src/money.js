// Parse a decimal amount string such as "-12.50" into integer minor units (pence).
export function parseAmount(s) {
  return Math.round(Number(s) * 100);
}
