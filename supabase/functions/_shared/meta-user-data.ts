export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function normalizePhone(value: string, defaultCountryCode = "55"): string {
  let digits = value.replace(/\D/g, "").replace(/^0+/, "");
  if ((digits.length === 10 || digits.length === 11) && defaultCountryCode) {
    digits = `${defaultCountryCode}${digits}`;
  }
  return digits;
}

export function paymentEventTime(value: unknown, fallback = Date.now()): number {
  const parsed = typeof value === "string" || value instanceof Date
    ? new Date(value).getTime()
    : Number.NaN;
  return Math.floor((Number.isFinite(parsed) ? parsed : fallback) / 1000);
}
