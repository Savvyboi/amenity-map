import type { Metric, SimilarityModel, SummaryArea } from './contracts.ts';

type ScoringMetric = Pick<Metric, 'id' | 'direction' | 'default_weight' | 'p05' | 'p95'>;
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
export function normalize(value: number | null | undefined, metric: ScoringMetric): number | null {
  const { p05: lo, p95: hi } = metric;
  if (!finite(value) || !finite(lo) || !finite(hi) || hi < lo || metric.direction === 'neutral') return null;
  const raw = hi === lo ? .5 : (Math.min(hi, Math.max(lo, value)) - lo) / (hi - lo);
  return (metric.direction === 'lower_is_better' ? 1 - raw : raw) * 100;
}
export function quality(values: Record<string, number | null>, metrics: readonly ScoringMetric[], weights: Record<string, number> = {}): { score: number | null; coverage: number } {
  let configured = 0, available = 0, total = 0;
  for (const metric of metrics) {
    if (metric.direction === 'neutral') continue;
    const weight = weights[metric.id] ?? metric.default_weight;
    if (!finite(weight) || weight < 0 || weight > 1) throw new Error('Atlas weights must be finite fractions in 0..1');
    configured += weight;
    const score = normalize(values[metric.id], metric);
    if (score !== null && weight > 0) { available += weight; total += score * weight; }
  }
  const coverage = configured ? available / configured : 0;
  return { score: available && coverage >= .5 ? Math.round(total / available * 10) / 10 : null, coverage };
}
export function compare(a: number | null | undefined, b: number | null | undefined, direction: Metric['direction']): 'a' | 'b' | 'tie' {
  if (!finite(a) || !finite(b) || direction === 'neutral' || Math.abs(a - b) <= Math.max(Math.abs(a), Math.abs(b)) * .005) return 'tie';
  return (direction === 'higher_is_better' ? a > b : a < b) ? 'a' : 'b';
}
export type Filters = Record<string, { min?: number; max?: number }>;
export function filterAreas<T extends SummaryArea>(areas: readonly T[], filters: Filters): T[] {
  for (const [key, { min, max }] of Object.entries(filters)) {
    if (min !== undefined && !finite(min) || max !== undefined && !finite(max) || min !== undefined && max !== undefined && min > max) throw new Error(`Invalid filter ${key}`);
  }
  return areas.filter(area => Object.entries(filters).every(([key, { min, max }]) => {
    const value = area.metrics[key];
    return finite(value) && (min === undefined || value >= min) && (max === undefined || value <= max);
  }));
}
/** Neutral metrics can be ordered by raw value; the result never implies better. */
export function rankAreas<T extends SummaryArea>(areas: readonly T[], metric: Pick<Metric, 'id' | 'direction'>, order?: 'ascending' | 'descending'): Array<{ area: T; rank: number }> {
  const ascending = order ? order === 'ascending' : metric.direction === 'lower_is_better';
  const valid = areas.filter(a => finite(a.metrics[metric.id])).slice().sort((a, b) => (ascending ? 1 : -1) * (a.metrics[metric.id]! - b.metrics[metric.id]!) || a.pno.localeCompare(b.pno));
  let rank = 0, previous: number | undefined;
  return valid.map((area, i) => { const value = area.metrics[metric.id]!; if (value !== previous) rank = i + 1; previous = value; return { area, rank }; });
}
export function similarityPair(a: Record<string, number | null>, b: Record<string, number | null>, model: SimilarityModel): { score: number; shared_metrics: number; distance: number } | null {
  const entries = Object.entries(model.metrics), k = entries.length;
  const shared = entries.filter(([key]) => finite(a[key]) && finite(b[key])).length;
  if (!k || shared / k < model.min_coverage) return null;
  const squared = entries.reduce((sum, [key, s]) => sum + ((finite(a[key]) ? a[key] : s.median) - (finite(b[key]) ? b[key] : s.median)) ** 2 / s.std ** 2, 0);
  return { score: Math.round(1 / (1 + Math.sqrt(squared / k)) * 1000) / 1000, shared_metrics: shared, distance: Math.sqrt(squared) };
}
export function compareAreas(a: SummaryArea, b: SummaryArea, metrics: readonly Metric[]) {
  return metrics.map(metric => ({ metric, a: a.metrics[metric.id] ?? null, b: b.metrics[metric.id] ?? null, winner: compare(a.metrics[metric.id], b.metrics[metric.id], metric.direction) }));
}
export function profile(area: SummaryArea, metrics: readonly Metric[]) {
  return metrics.map(metric => ({ metric, value: area.metrics[metric.id] ?? null, quality_eligible: metric.direction !== 'neutral' }));
}

/** Historical absence stays null; current values never fill a missing year. */
export function valuesAtYear(area: { metrics: Record<string, number | null>; timeseries: Record<string, Record<string, number | null>> }, year: number, metrics: readonly Metric[]): Record<string, number | null> {
  if (!Number.isInteger(year)) throw new Error('Statistical year must be an integer');
  return Object.fromEntries(metrics.map(metric => [metric.id, !metric.years_available.includes(year) ? null : year === metric.statistical_year ? area.metrics[metric.id] ?? null : area.timeseries[metric.id]?.[String(year)] ?? null]));
}
/** Source major-industry sections only; never subtract suppressed job counts. */
export function industryProfile(area: SummaryArea, metrics: readonly Metric[]) {
  const totalMetric = metrics.find(m => m.source_field === 'tp_tyopy');
  const total = totalMetric ? area.metrics[totalMetric.id] : null;
  return metrics.filter(m => /^tp_[a-ux]_/.test(m.source_field)).map(metric => {
    const jobs = area.metrics[metric.id] ?? null;
    return { source_field: metric.source_field, labels: metric.labels, jobs, share_pct: finite(jobs) && finite(total) && total > 0 ? jobs / total * 100 : null };
  });
}

export function quantile(values: readonly (number | null)[], fraction: number): number | null {
  const sorted = values.filter(finite).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const position = (sorted.length - 1) * fraction, lower = Math.floor(position);
  return sorted[lower] + (sorted[Math.min(lower + 1, sorted.length - 1)] - sorted[lower]) * (position - lower);
}
export function metricPercentiles(areas: readonly SummaryArea[], id: string) {
  const values = areas.map(a => a.metrics[id]).filter(finite).sort((a, b) => a - b);
  return Object.fromEntries(areas.map(area => {
    const value = area.metrics[id];
    if (!finite(value)) return [area.pno, { percentile: null, rank: null, total: values.length }];
    const lower = values.filter(v => v < value).length, upper = values.filter(v => v <= value).length;
    return [area.pno, { percentile: (lower + (upper - lower) / 2) / values.length * 100, rank: values.length - upper + 1, total: values.length }];
  }));
}
export function fitSimilarityModel(areas: readonly SummaryArea[], ids: readonly string[]): SimilarityModel {
  if (!ids.length || ids.length > 12 || new Set(ids).size !== ids.length) throw new Error('Similarity uses 1..12 unique configured indicators');
  const metrics: SimilarityModel['metrics'] = {};
  for (const id of ids) {
    const values = areas.map(a => a.metrics[id]).filter(finite);
    if (!values.length) continue;
    const mean = values.reduce((s, v) => s + v, 0) / values.length;
    const std = Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length);
    if (std > 0) metrics[id] = { mean, std, median: quantile(values, .5)! };
  }
  return { metrics, min_coverage: .5, method: 'median-imputed-population-z-euclidean-v1' };
}
