/** Round to `digits` decimal places; non-finite/non-number input becomes null. */
export function round(value: unknown, digits = 1): number | null {
  return typeof value === "number" && Number.isFinite(value) ? Math.round(value * 10 ** digits) / 10 ** digits : null;
}
