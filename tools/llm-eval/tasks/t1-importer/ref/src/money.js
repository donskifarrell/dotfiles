export function parseAmount(s) {
  if (typeof s !== "string") throw new RangeError("amount must be a string");
  const m = /^(-)?(\d+)(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) throw new RangeError("malformed amount: " + s);
  const minor = Number(m[2]) * 100 + Number((m[3] ?? "").padEnd(2, "0"));
  if (!Number.isSafeInteger(minor)) throw new RangeError("amount too large");
  return m[1] && minor ? -minor : minor;
}
