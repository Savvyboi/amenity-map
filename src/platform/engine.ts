import type { LivabilityIndex, MetricDirection, PlatformMetric } from './contracts.ts';

export function bindLivabilityIndex(metrics: PlatformMetric[], model: LivabilityIndex, resolution: 'h3_r8' | 'h3_r9'): PlatformMetric[] {
  const inputs = new Map(model.inputs.map(input => [input.id, input]));
  for (const id of inputs.keys()) {
    if (!metrics.some(metric => metric.id === id && metric.domain === 'livability' && !metric.enriched_only && metric.coverage_pct !== 0)) {
      throw new Error(`Livability index input is unavailable: ${id}`);
    }
  }
  return metrics.map(metric => {
    const input = inputs.get(metric.id);
    if (!input) return { ...metric, default_weight: 0 };
    const [p05, p95] = input[resolution];
    return { ...metric, default_weight: input.weight, direction: 'higher_is_better', index_required: true, p05, p95, normalization: undefined };
  });
}

/** Metadata controls units, normalization and direction in both presentations. */
export function normalizeMetric(value: number | null | undefined, metric: PlatformMetric): number | null {
  if (value == null || !Number.isFinite(value) || metric.direction === 'neutral' || metric.p05 === null || metric.p95 === null) return null;
  const { p05, p95 } = metric;
  if (!Number.isFinite(p05) || !Number.isFinite(p95) || p95 < p05) return null;
  const raw = p95 === p05 ? 0.5 : (Math.min(p95, Math.max(p05, value)) - p05) / (p95 - p05);
  return (metric.direction === 'lower_is_better' ? 1 - raw : raw) * 100;
}

/** Only explicitly weighted, calibrated Livability inputs can enter a composite. */
function indexInput(metric: PlatformMetric): boolean {
  return metric.domain !== 'livability' || (
    Number.isFinite(metric.default_weight) && metric.default_weight > 0 &&
    metric.coverage_pct !== 0 && normalizeMetric(0, metric) !== null
  );
}

export function qualityIndexMetrics(metrics: readonly PlatformMetric[]): PlatformMetric[] {
  return metrics.filter(indexInput);
}

export function hasQualityIndex(metrics: readonly PlatformMetric[]): boolean {
  return metrics.some(metric => metric.direction !== 'neutral' && metric.default_weight > 0 && indexInput(metric));
}

/** Omitted overrides keep metadata defaults. Filter unavailable tier metrics before calling. */
export function qualityIndex(values: Record<string, number | null>, metrics: readonly PlatformMetric[], weights: Record<string, number> = {}): number | null {
  let configured = 0, available = 0, sum = 0;
  for (const metric of metrics) {
    if (metric.direction === 'neutral' || !indexInput(metric)) continue;
    const weight = weights[metric.id] ?? metric.default_weight;
    const score = normalizeMetric(values[metric.id], metric);
    if (metric.index_required && score === null) return null;
    if (!Number.isFinite(weight) || weight <= 0) continue;
    configured += weight;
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
