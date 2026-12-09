/** Two decimal places round-trip all representable stick and trigger steps. */
export function formatRangePercent(raw: number, max: number): string {
  return String(Math.round(raw * 10000 / max) / 100) + "%";
}
/** Accept a decimal percentage (optional % and decimal comma). */
export function parseRangePercent(text: string, max: number): number | null {
  const clean = text.trim().replace(/\s*%$/, "").replace(",", ".");
  if (!/^\d+(?:\.\d*)?$|^\.\d+$/.test(clean)) return null;
  const percent = Number(clean);
  if (!Number.isFinite(percent) || percent < 0 || percent > 100 || !Number.isInteger(max) || max <= 0) return null;
  return Math.round(percent * max / 100);
}
