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
  const coverage = values.length / CIRCULARITY_SECTORS;
  // All metrics use the same equal-angle, maximum-observed-radius samples.
  const mean = complete ? values.reduce((sum, n) => sum + n, 0) / values.length : 0;
  const average = (fn: (radius: number) => number) => complete
    ? values.reduce((sum, radius) => sum + fn(radius), 0) / values.length * 100 : null;
  return {
    covered: values.length, coverage,
    errorPercent: average(n => Math.abs(n - 1)),
    overshootPercent: average(n => Math.max(0, n - 1)),
    undershootPercent: average(n => Math.max(0, 1 - n)),
    // Radial clamp removes overshoot, not missing travel.
    clampedErrorPercent: average(n => Math.abs(Math.min(n, 1) - 1)),
    // A single scale factor removes global gain but preserves directional distortion.
    normalizedErrorPercent: mean > 0 ? average(n => Math.abs(n / mean - 1)) : null,
    meanRadius: complete ? mean : null,
  };
}

/** The diagnostic report uses unsigned 8-bit stick axes. Normalize around
 * 127.5 so both ends are exactly +/-1; the two central codes straddle zero. */
export function normalizeDiagnosticAxis(raw: number): number {
  return Number.isInteger(raw) && raw >= 0 && raw <= 255 ? (raw - 127.5) / 127.5 : NaN;
}
