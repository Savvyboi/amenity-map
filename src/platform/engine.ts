import type { MetricDirection, PlatformMetric } from './contracts.ts';

/** Metadata controls units, normalization and direction in both presentations. */
export function normalizeMetric(value: number | null | undefined, metric: PlatformMetric): number | null {
  if (value == null || !Number.isFinite(value) || metric.direction === 'neutral' || metric.p05 === null || metric.p95 === null) return null;
  const { p05, p95 } = metric;
  if (!Number.isFinite(p05) || !Number.isFinite(p95) || p95 < p05) return null;
  const raw = p95 === p05 ? 0.5 : (Math.min(p95, Math.max(p05, value)) - p05) / (p95 - p05);
  return (metric.direction === 'lower_is_better' ? 1 - raw : raw) * 100;
}

/** Omitted overrides keep metadata defaults. Filter unavailable tier metrics before calling. */
export function qualityIndex(values: Record<string, number | null>, metrics: readonly PlatformMetric[], weights: Record<string, number> = {}): number | null {
  let configured = 0, available = 0, sum = 0;
  for (const metric of metrics) {
    if (metric.direction === 'neutral') continue;
    const weight = weights[metric.id] ?? metric.default_weight;
    if (!Number.isFinite(weight) || weight <= 0) continue;
    configured += weight;
    const score = normalizeMetric(values[metric.id], metric);
    if (score === null) continue;
    available += weight;
    sum += score * weight;
  }
  if (!configured || !available || available / configured < 0.5) return null;
  return Math.round(sum / available * 10) / 10;
}

export function compareValues(a: number | null | undefined, b: number | null | undefined, direction: MetricDirection): 'a' | 'b' | 'tie' {
  if (a == null || b == null || !Number.isFinite(a) || !Number.isFinite(b) || direction === 'neutral') return 'tie';
  if (Math.abs(a - b) <= Math.max(Math.abs(a), Math.abs(b)) * 0.005) return 'tie';
  return (direction === 'higher_is_better' ? a > b : a < b) ? 'a' : 'b';
}
