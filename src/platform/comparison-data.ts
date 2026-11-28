import type { Category, Dataset, Locale } from '../contracts.ts';
import { CATEGORIES } from '../contracts.ts';
import { categoryNames } from '../locales.ts';
import type { PlatformMetric } from './contracts.ts';
import type { PlatformRow } from './data.ts';
import { qualityIndex } from './engine.ts';

export type ComparisonMeasure = { id: string; label: string; unit: string; metric?: PlatformMetric };
export type ComparisonRange = [number, number];
type AmenityCell = Dataset['cells']['features'][number];

export function amenityComparisonMeasures(locale: Locale, overallLabel: string): ComparisonMeasure[] {
  return [{ id: '', label: overallLabel, unit: '/100' }, ...CATEGORIES.map(id => ({ id, label: categoryNames[locale][id], unit: '/100' }))];
}

export function platformComparisonMeasures(metrics: readonly PlatformMetric[], rows: readonly PlatformRow[], locale: Locale, qualityLabel: string): ComparisonMeasure[] {
  const enriched = rows.some(row => row.tier === 'enriched');
  const eligible = metrics.filter(metric => !metric.enriched_only || enriched);
  const measures = eligible.map(metric => ({ id: metric.id, label: metric.labels[locale], unit: metric.unit, metric }));
  return eligible.some(metric => metric.direction !== 'neutral' && metric.default_weight > 0)
    ? [{ id: '', label: qualityLabel, unit: '/100' }, ...measures]
    : measures;
}

export function matchingComparisonMeasures(left: ComparisonMeasure, right: readonly ComparisonMeasure[]): ComparisonMeasure[] {
  return right.filter(measure => measure.unit === left.unit && (measure.id === left.id || left.unit !== ''));
}

export function amenityComparisonValue(cell: AmenityCell, dataset: Dataset, measureId: string): number | null {
  if (cell.properties.land_context !== 'residential_mixed') return null;
  if (!measureId) return cell.properties.score;
  const category = measureId as Category;
  const value = cell.properties.category_scores?.[category] ?? dataset.details[cell.properties.cell_id]?.categories[category]?.score;
  return value === undefined ? null : value * 100;
}

export function platformComparisonValue(row: PlatformRow, measure: ComparisonMeasure | undefined, year: number | null, metrics: readonly PlatformMetric[], weights: Record<string, number>): number | null {
  if (!measure) return null;
  const values = row.domain === 'atlas' && year !== null ? row.years?.[String(year)] ?? {} : row.metrics;
  if (measure.metric) return values[measure.metric.id] ?? null;
  return qualityIndex(values, metrics.filter(metric => row.tier !== 'core' || !metric.enriched_only), weights);
}

export function comparisonYears(rows: readonly PlatformRow[], measure: ComparisonMeasure | undefined): number[] {
  const years = new Set<number>();
  for (const row of rows) for (const [year, values] of Object.entries(row.years ?? {})) {
    if (!measure?.metric || Object.hasOwn(values, measure.id)) years.add(Number(year));
  }
  return [...years].sort((a, b) => b - a);
}

export function comparisonRange(values: Iterable<number | null>): ComparisonRange | null {
  let min = Infinity, max = -Infinity;
  for (const value of values) if (value !== null && Number.isFinite(value)) {
    min = Math.min(min, value); max = Math.max(max, value);
  }
  return max === -Infinity ? null : [min, max];
}

export function comparisonScale(left: ComparisonRange | null, right: ComparisonRange | null, unit: string): ComparisonRange | null {
  if (!left && !right) return null;
  const min = Math.min(left?.[0] ?? Infinity, right?.[0] ?? Infinity);
  const max = Math.max(left?.[1] ?? -Infinity, right?.[1] ?? -Infinity);
  return unit === '/100' || unit === '%' ? [Math.min(0, min), Math.max(100, max)] : [min, max];
}
