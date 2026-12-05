import { z } from 'zod';
import type { MultiPolygon, Polygon } from 'geojson';

export const PLATFORM_DOMAINS = ['atlas', 'livability'] as const;
export type PlatformDomain = typeof PLATFORM_DOMAINS[number];
export type MetricDirection = 'higher_is_better' | 'lower_is_better' | 'neutral';
const localized = z.object({ fi: z.string().min(1), en: z.string().min(1), sv: z.string().min(1) }).strict();
const finiteNullable = z.number().finite().nullable();
const position = z.tuple([z.number().finite().min(19).max(31.6), z.number().finite().min(59.4).max(70.2)]);
const ring = z.array(position).min(4).refine(points => points[0][0] === points.at(-1)![0] && points[0][1] === points.at(-1)![1], 'Polygon ring must close');
const polygonCoordinates = z.array(ring).min(1);
const geometry: z.ZodType<Polygon | MultiPolygon> = z.discriminatedUnion('type', [
  z.object({ type: z.literal('Polygon'), coordinates: polygonCoordinates }).strict(),
  z.object({ type: z.literal('MultiPolygon'), coordinates: z.array(polygonCoordinates).min(1) }).strict(),
]);

export const platformMetricSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9_]{1,63}$/),
  domain: z.enum(PLATFORM_DOMAINS),
  labels: localized,
  unit: z.string(),
  direction: z.enum(['higher_is_better', 'lower_is_better', 'neutral']),
  default_weight: z.number().finite().nonnegative(),
  index_required: z.literal(true).optional(),
  p05: finiteNullable,
  p95: finiteNullable,
  source: z.object({ name: z.string().min(1), url: z.url().refine(url => /^https?:\/\//.test(url), 'Expected HTTP(S) source'), license: z.string().min(1) }).strict(),
  enriched_only: z.boolean().optional(),
  vintage: z.string().regex(/^\d{4}(?:-\d{2}-\d{2}|-\d{4})?$/).optional(),
  resolution: z.enum(['postal_code', 'municipality', 'grid_1km', 'h3_r8', 'h3_r9']).optional(),
  measurement_type: z.enum(['measured', 'estimated', 'derived']).optional(),
  coverage_pct: z.number().finite().min(0).max(100).optional(),
  years_available: z.array(z.number().int().min(1900).max(2200)).optional(),
  description: localized.optional(),
  normalization: z.object({ lower_percentile: z.number(), upper_percentile: z.number(), footprint: z.array(z.string()), method: z.string() }).strict().optional(),
}).strict().refine(metric => metric.p05 === null || metric.p95 === null || metric.p05 <= metric.p95, 'Normalization bounds must be ordered');

export const platformFeatureSchema = z.object({
  id: z.string().min(1),
  domain: z.enum(PLATFORM_DOMAINS),
  municipality_code: z.string().regex(/^\d{3}$/),
  names: localized,
  geometry,
  metrics: z.record(z.string(), finiteNullable),
  tier: z.enum(['core', 'enriched']).optional(),
  pno: z.string().regex(/^\d{5}$/).optional(),
  confidence: z.object({ image_count: z.number().int().nonnegative(), season: z.string().nullable() }).strict().optional(),
  years: z.record(z.string().regex(/^\d{4}$/), z.record(z.string(), finiteNullable)).optional(),
  spatial_resolution: z.enum(['postal_code', 'municipality', 'grid_1km', 'h3_r8', 'h3_r9']).optional(),
}).strict();

export const platformDatasetSchema = z.object({
  schema_version: z.literal(1),
  publication_state: z.enum(['fixture', 'development', 'published']),
  generated_at: z.iso.datetime(),
  metrics: z.array(platformMetricSchema).min(1),
  features: z.array(platformFeatureSchema),
  limitations: z.array(z.string().min(1)),
  attribution: z.array(z.object({ name: z.string().min(1), url: z.url().refine(url => /^https?:\/\//.test(url)), license: z.string().min(1) }).strict()).optional(),
}).strict().superRefine((data, context) => {
  const metrics = new Map(data.metrics.map(metric => [metric.id, metric]));
  if (data.publication_state !== 'fixture') data.metrics.forEach((metric, index) => {
    for (const key of ['vintage', 'resolution', 'measurement_type', 'coverage_pct', 'years_available'] as const) {
      if (metric[key] === undefined) context.addIssue({ code: 'custom', message: `Observed datasets require metric ${key}`, path: ['metrics', index, key] });
    }
  });
  if (metrics.size !== data.metrics.length) context.addIssue({ code: 'custom', message: 'Duplicate metric identifiers', path: ['metrics'] });
  if (new Set(data.features.map(feature => feature.id)).size !== data.features.length) context.addIssue({ code: 'custom', message: 'Duplicate feature identifiers', path: ['features'] });
  data.features.forEach((feature, index) => {
    for (const values of [feature.metrics, ...Object.values(feature.years ?? {})]) {
      for (const [id, value] of Object.entries(values)) {
        const metric = metrics.get(id);
        if (!metric || metric.domain !== feature.domain) context.addIssue({ code: 'custom', message: `Unknown metric or incompatible domain: ${id}`, path: ['features', index, 'metrics', id] });
        if (metric?.enriched_only && feature.tier === 'core' && value !== null) context.addIssue({ code: 'custom', message: 'Core cells cannot contain enriched measurements', path: ['features', index, 'metrics', id] });
      }
    }
    if (feature.domain === 'atlas' && !feature.pno) context.addIssue({ code: 'custom', message: 'Atlas areas require a postal code', path: ['features', index, 'pno'] });
    if (feature.domain === 'livability' && !feature.tier) context.addIssue({ code: 'custom', message: 'Livability cells require a coverage tier', path: ['features', index, 'tier'] });
  });
});

export type PlatformMetric = z.infer<typeof platformMetricSchema>;
export type PlatformFeature = z.infer<typeof platformFeatureSchema>;
export type PlatformDataset = z.infer<typeof platformDatasetSchema>;

const artifactReference = z.object({
  url: z.string().min(1), sha256: z.string().regex(/^[a-f0-9]{64}$/),
  bytes: z.number().int().positive().max(5_000_000),
  municipality_codes: z.array(z.string().regex(/^\d{3}$/)).max(400).optional(),
  spatial_resolution: z.enum(['h3_r8', 'h3_r9']).optional(),
}).strict();
export const platformVectorSourceSchema = z.object({
  url: z.string().min(1), sha256: z.string().regex(/^[a-f0-9]{64}$/),
  bytes: z.number().int().positive().lt(15_000_000),
  municipality_code: z.string().regex(/^\d{3}$/), source_layer: z.literal('livability'),
  minzoom: z.literal(8), maxzoom: z.literal(14),
  bounds: z.tuple([z.number().finite(), z.number().finite(), z.number().finite(), z.number().finite()]),
  indexes: z.array(artifactReference).min(2).max(80),
  evidence_index: z.record(z.string().regex(/^\d{1,2}$/), artifactReference).optional(),
}).strict().superRefine((source, ctx) => {
  if (new Set(source.indexes.map(i => i.spatial_resolution)).size !== 2 || source.indexes.some(i => !i.spatial_resolution)) ctx.addIssue({ code: 'custom', message: 'Vector source needs both native resolution indexes' });
  const [w, s, e, n] = source.bounds;
  if (!(w >= 19 && e <= 31.6 && s >= 59.4 && n <= 70.2 && w < e && s < n)) ctx.addIssue({ code: 'custom', message: 'Invalid vector bounds' });
});
export type PlatformVectorSource = z.infer<typeof platformVectorSourceSchema>;
export const platformVectorIndexSchema = z.object({
  schema_version: z.literal(1), kind: z.literal('platform_vector_index'), domain: z.literal('livability'),
  municipality_code: z.string().regex(/^\d{3}$/), names: localized, tier: z.enum(['core', 'enriched']),
  spatial_resolution: z.enum(['h3_r8', 'h3_r9']), generated_at: z.iso.datetime(), publication_state: z.literal('development'),
  metrics: z.array(platformMetricSchema).min(1), limitations: z.array(z.string()),
  attribution: platformDatasetSchema.shape.attribution,
  rows: z.array(z.tuple([z.string().min(1), position, z.record(z.string(), z.number().finite())])),
}).strict().superRefine((index, ctx) => {
  if (new Set(index.rows.map(r => r[0])).size !== index.rows.length) ctx.addIssue({ code: 'custom', message: 'Duplicate vector index identity' });
  const ids = new Set(index.metrics.map(m => m.id));
  if (index.metrics.some(m => m.domain !== 'livability') || index.rows.some(row => !row[0].startsWith(`${index.municipality_code}:`) || Object.keys(row[2]).some(id => !ids.has(id)))) ctx.addIssue({ code: 'custom', message: 'Vector index escapes declared domain/municipality/metrics' });
  if (index.tier === 'core' && index.rows.some(row => index.metrics.some(m => m.enriched_only && row[2][m.id] !== undefined))) ctx.addIssue({ code: 'custom', message: 'Core index cannot contain enrichment' });
});
export const platformSearchIndexSchema = z.object({
  schema_version: z.literal(1),
  areas: z.array(z.object({ id: z.string().min(1), pno: z.string().regex(/^\d{5}$/), names: localized, municipality_code: z.string().regex(/^\d{3}$/) }).strict()),
  municipalities: z.array(z.object({ code: z.string().regex(/^\d{3}$/), names: localized }).strict()).optional(),
}).strict().superRefine((data, context) => {
  if (new Set(data.areas.map(a => a.id)).size !== data.areas.length || new Set(data.areas.map(a => a.pno)).size !== data.areas.length) context.addIssue({ code: 'custom', message: 'Duplicate postal search identity' });
  if (data.municipalities && new Set(data.municipalities.map(m => m.code)).size !== data.municipalities.length) context.addIssue({ code: 'custom', message: 'Duplicate municipality identity' });
});
export type PlatformSearchIndex = z.infer<typeof platformSearchIndexSchema>;
const livabilityIndexBounds = z.tuple([z.number().finite().nonnegative(), z.number().finite().positive()])
  .refine(([lower, upper]) => lower < upper, 'Livability index bounds must span a positive range');
export const livabilityIndexSchema = z.object({
  version: z.literal('beta-1'),
  inputs: z.array(z.object({
    id: platformMetricSchema.shape.id,
    weight: z.number().positive().max(1),
    h3_r8: livabilityIndexBounds,
    h3_r9: livabilityIndexBounds,
  }).strict()).min(2).max(10),
}).strict().refine(({ inputs }) => new Set(inputs.map(input => input.id)).size === inputs.length &&
  Math.abs(inputs.reduce((sum, input) => sum + input.weight, 0) - 1) < 1e-8, 'Index inputs must be unique and weights must sum to one');
export type LivabilityIndex = z.infer<typeof livabilityIndexSchema>;
export const platformReleaseSchema = z.object({
  schema_version: z.literal(1), kind: z.literal('platform_release'),
  release_id: z.string().regex(/^[a-z0-9][a-z0-9-]{1,100}$/),
  generated_at: z.iso.datetime(),
  search_index: artifactReference.optional(),
  evidence: z.array(artifactReference).optional(),
  atlas_workspace: z.object({ manifest: artifactReference, geometry_release_id: z.string().min(1) }).strict().optional(),
  livability_index: livabilityIndexSchema.optional(),
  domains: z.array(z.object({
    domain: z.enum(PLATFORM_DOMAINS),
    publication_state: z.enum(['fixture', 'development', 'published', 'unavailable']),
    feature_count: z.number().int().nonnegative(),
    municipality_codes: z.array(z.string().regex(/^\d{3}$/)).max(400),
    artifacts: z.array(artifactReference).max(800),
    vector_tiles: z.array(platformVectorSourceSchema).max(20).optional(),
    limitations: z.array(z.string()),
  }).strict()).min(1).max(2),
}).strict().superRefine((value, context) => {
  if (new Set(value.domains.map(d => d.domain)).size !== value.domains.length) context.addIssue({ code: 'custom', message: 'Duplicate platform domain' });
  if (value.livability_index && !value.domains.some(d => d.domain === 'livability' && d.vector_tiles?.length === d.municipality_codes.length && d.vector_tiles.length > 0)) {
    context.addIssue({ code: 'custom', message: 'A Livability index requires vector data for the full release footprint', path: ['livability_index'] });
  }
  value.domains.forEach((domain, index) => {
    if (domain.vector_tiles?.length && (domain.domain !== 'livability' || new Set(domain.vector_tiles.map(v => v.municipality_code)).size !== domain.vector_tiles.length || domain.vector_tiles.some(v => !domain.municipality_codes.includes(v.municipality_code)))) context.addIssue({ code: 'custom', message: 'Invalid vector domain/municipality coverage', path: ['domains', index] });
    if (domain.publication_state === 'unavailable' && (domain.artifacts.length || domain.feature_count)) context.addIssue({ code: 'custom', message: 'Unavailable domains cannot have artifacts', path: ['domains', index] });
    if (domain.publication_state !== 'unavailable' && !domain.artifacts.length) context.addIssue({ code: 'custom', message: 'Available domains need pinned artifacts', path: ['domains', index] });
    if (new Set(domain.municipality_codes).size !== domain.municipality_codes.length || domain.artifacts.some(a => a.municipality_codes?.some(code => !domain.municipality_codes.includes(code)))) context.addIssue({ code: 'custom', message: 'Invalid domain municipality coverage', path: ['domains', index] });
  });
});
export const platformReleasePointerSchema = z.object({
  schema_version: z.literal(1), manifest_url: z.string().min(1),
  sha256: z.string().regex(/^[a-f0-9]{64}$/), bytes: z.number().int().positive().max(5_000_000),
}).strict();
export type PlatformRelease = z.infer<typeof platformReleaseSchema>;
export type DomainCoverage = { publication_state: PlatformRelease['domains'][number]['publication_state']; feature_count: number; municipality_codes: string[]; limitations: string[] };
