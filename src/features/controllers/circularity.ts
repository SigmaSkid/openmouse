/** Equal angular sectors, retaining the largest radius actually sampled in
 * each sector. No interpolation or invented samples. The result is a mean
 * absolute radial deviation from the unit circle, not an area estimate. */
export const CIRCULARITY_SECTORS = 72;
export function newCircularity(): number[] { return Array<number>(CIRCULARITY_SECTORS).fill(-1); }
export function recordCircularity(bins: number[], x: number, y: number): void {
  if (bins.length !== CIRCULARITY_SECTORS || !Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 1 || Math.abs(y) > 1) return;
  const radius = Math.hypot(x, y);
  // Ignore center noise and movement near the center. A very restricted
  // stick cannot complete the test; do not score unobserved directions.
  if (radius < 0.25) return;
  const angle = (Math.atan2(y, x) + 2 * Math.PI) % (2 * Math.PI);
  const index = Math.min(CIRCULARITY_SECTORS - 1, Math.floor(angle / (2 * Math.PI) * CIRCULARITY_SECTORS));
  bins[index] = Math.max(bins[index], radius);
}
export function circularityStats(bins: readonly number[]) {
  const values = bins.filter(n => n >= 0);
  const complete = values.length === CIRCULARITY_SECTORS;
  return { covered: values.length, coverage: values.length / CIRCULARITY_SECTORS,
    errorPercent: complete ? values.reduce((sum, n) => sum + Math.abs(n - 1), 0) / CIRCULARITY_SECTORS * 100 : null };
}

/** The diagnostic report uses unsigned 8-bit stick axes. Normalize around
 * 127.5 so both ends are exactly +/-1; the two central codes straddle zero. */
export function normalizeDiagnosticAxis(raw: number): number {
  return Number.isInteger(raw) && raw >= 0 && raw <= 255 ? (raw - 127.5) / 127.5 : NaN;
}
