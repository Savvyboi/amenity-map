import type { PlatformRow } from './data.ts';
import type { DetailArea } from '../atlas-workspace/contracts.ts';

/** Explicit identity join; historical absence never inherits current observations. */
export function applyAtlasHistory(row: PlatformRow, detail: DetailArea): void {
  if (row.domain !== 'atlas' || row.pno !== detail.pno || row.municipality_code !== detail.municipality_code) throw new Error('Atlas history identity differs from map geometry');
  const years: NonNullable<PlatformRow['years']> = {};
  for (const [metric, series] of Object.entries(detail.timeseries)) {
    if (!Object.hasOwn(row.metrics, metric)) continue;
    for (const [year, value] of Object.entries(series)) (years[year] ??= {})[metric] = value;
  }
  row.years = years;
}
