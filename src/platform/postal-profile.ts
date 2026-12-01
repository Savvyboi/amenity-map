import { z } from 'zod';
import { createAtlasDataProvider } from '../atlas-workspace/provider.ts';
import type { NativeDataset } from '../atlas-workspace/native.ts';
import type { codebookSchema } from '../atlas-workspace/contracts.ts';
import { readJson } from './data.ts';

type Pin = { url: string; sha256: string; bytes: number };
export type AtlasProfileSources = { geometryRelease: string; geometrySha256: string; workspace: Pin; spatial: Pin };
type Point = readonly [year: number, value: number];
const priceTypes = ['1', '2', '3', '5'] as const;
const spatialValue = z.object({ value: z.number().finite().nullable() });
const priceRecord = z.object({ eur_per_m2: spatialValue, transactions: spatialValue });
const spatialArea = z.object({
  pno: z.string().regex(/^\d{5}$/),
  lipas_point_sites_reported: z.number().int().nonnegative(),
  eu_lnight_contour_overlap_pct: z.number().min(0).max(100).nullable(),
  price_2025: z.record(z.enum(priceTypes), priceRecord).nullable(),
  ryhti_plans: z.array(z.object({ plan_id: z.string() })).nullable(),
});

export type PostalStatistics = {
  fields: z.infer<typeof codebookSchema>['metrics'];
  current: Record<string, number | null>;
  history: Record<string, Point[]>;
};
export type PostalSpatial = z.infer<typeof spatialArea>;
export type PostalPriceHistory = Partial<Record<typeof priceTypes[number], Point[]>>;

function categoryIndex(dataset: NativeDataset, dimension: string, value: string) {
  const index = dataset.dimension[dimension].category.index;
  return Array.isArray(index) ? index.indexOf(value) : index[value] ?? -1;
}

function priceHistory(datasets: NativeDataset[], pno: string): PostalPriceHistory {
  const result: PostalPriceHistory = {};
  for (const dataset of datasets) {
    const [yearDim, areaDim, typeDim, metricDim] = dataset.id;
    if (dataset.id.join(',') !== 'timeperiod_y,postinumeroalue_4_20220101,talotyyppi_6_20131021,contentscode') throw new Error('Postal price source classification differs');
    const area = categoryIndex(dataset, areaDim, pno), metric = categoryIndex(dataset, metricDim, 'keskihinta_aritm_nw');
    if (area < 0 || metric < 0) continue;
    for (const type of priceTypes) {
      const typeIndex = categoryIndex(dataset, typeDim, type);
      if (typeIndex < 0) continue;
      const observations = result[type] ??= [];
      for (let year = 2020; year <= 2025; year++) {
        const index = categoryIndex(dataset, yearDim, String(year));
        if (index < 0) continue;
        const offset = ((index * dataset.size[1] + area) * dataset.size[2] + typeIndex) * dataset.size[3] + metric;
        const value = Array.isArray(dataset.value) ? dataset.value[offset] : dataset.value[String(offset)];
        if (value != null && value > 0) observations.push([year, value]);
      }
    }
  }
  return result;
}

export function createPostalProfileLoader(sources: AtlasProfileSources, signal: AbortSignal, fetcher: typeof fetch) {
  const request: typeof fetch = (input, init) => fetcher(input, { ...init, signal: init?.signal ? AbortSignal.any([signal, init.signal]) : signal });
  let provider: ReturnType<typeof createAtlasDataProvider> | undefined;
  let spatial: Promise<Map<string, PostalSpatial>> | undefined;
  let market: Promise<NativeDataset[]> | undefined;
  function workspace() {
    return provider ??= createAtlasDataProvider({ manifest: sources.workspace, expectedGeometryRelease: sources.geometryRelease, fetch: request })
      .then(instance => {
        if (instance.manifest.geometry_binding.manifest_sha256 !== sources.geometrySha256) {
          instance.destroy();
          throw new Error('Postal profile data differs from the map geometry');
        }
        if (signal.aborted) { instance.destroy(); throw signal.reason; }
        signal.addEventListener('abort', () => instance.destroy(), { once: true });
        return instance;
      }).catch(error => { provider = undefined; throw error; });
  }
  function getSpatial() {
    return spatial ??= readJson(sources.spatial.url, signal, request, sources.spatial).then(raw => {
      const parsed = z.object({ schema_version: z.literal(1), contract: z.literal('atlas-spatial-enrichment-v1'), areas: z.array(spatialArea) }).parse(raw);
      const index = new Map(parsed.areas.map(area => [area.pno, area]));
      if (index.size !== parsed.areas.length) throw new Error('Duplicate postal spatial profile');
      return index;
    }).catch(error => { spatial = undefined; throw error; });
  }
  return {
    async statistics(pno: string, code: string): Promise<PostalStatistics> {
      const api = await workspace();
      const [detail, { metrics }] = await Promise.all([api.getDetail(pno), api.getCodebook()]);
      if (detail.municipality_code !== code) throw new Error('Postal profile belongs to a different municipality');
      return {
        fields: metrics,
        current: Object.fromEntries(metrics.map(field => [field.source_field, detail.metrics[field.id]])),
        history: Object.fromEntries(metrics.flatMap(field => {
          const series = detail.timeseries[field.id];
          return series ? [[field.source_field, Object.entries(series).flatMap(([year, value]) => value == null ? [] : [[Number(year), value] as const])]] : [];
        })),
      };
    },
    async spatial(pno: string) { return (await getSpatial()).get(pno); },
    async prices(pno: string): Promise<PostalPriceHistory> {
      const area = (await getSpatial()).get(pno);
      if (!area?.price_2025) return {};
      market ??= workspace().then(api => api.getNative('prices_postal')).catch(error => { market = undefined; throw error; });
      return priceHistory(await market, pno);
    },
  };
}
