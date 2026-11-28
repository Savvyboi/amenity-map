import { z } from 'zod';

export const localeSchema = z.enum(['fi', 'en', 'sv']);
export type Locale = z.infer<typeof localeSchema>;
export const pnoSchema = z.string().regex(/^[0-9]{5}$/);
export const metricIdSchema = z.string().regex(/^[a-z][a-z0-9_]{1,63}$/).refine(s => !['constructor', 'prototype', '__proto__'].includes(s));
export const finiteNullable = z.number().finite().nullable();
export const localizedSchema = z.object({ fi: z.string().min(1), en: z.string().min(1), sv: z.string().min(1) }).strict();
export const directionSchema = z.enum(['neutral', 'higher_is_better', 'lower_is_better']);
export const metricSchema = z.object({
  id: metricIdSchema, source_field: z.string().min(1), labels: localizedSchema,
  category: z.enum(['demographics', 'education', 'income', 'households', 'housing', 'employment']),
  unit: z.string().min(1), format: z.enum(['integer', 'decimal_1']), source_unit: z.string().min(1), source_decimals: z.number().int().min(0).max(6),
  direction: directionSchema, default_weight: z.number().finite().min(0).max(1), include_in_summary: z.boolean(),
  measurement_type: z.enum(['measured', 'estimated', 'derived']), resolution: z.literal('postal_code'),
  statistical_year: z.literal(2024), boundary_year: z.literal(2026), years_available: z.array(z.number().int().min(2010).max(2024)).min(1),
  source: z.object({ name: z.string().min(1), url: z.url().regex(/^https?:\/\//), license: z.string().min(1), dataset_id: z.string().min(1) }).strict(),
  notes: z.array(z.string()), coverage_pct: z.number().finite().min(0).max(100), p05: finiteNullable, p95: finiteNullable,
}).strict().refine(m => m.p05 === null || m.p95 === null || m.p05 <= m.p95);
export type Metric = z.infer<typeof metricSchema>;
export const codebookSchema = z.object({ schema_version: z.literal(1), metrics: z.array(metricSchema).min(1), quality_policy: z.string() }).strict();
export const valuesSchema = z.record(metricIdSchema, finiteNullable);
export const summaryAreaSchema = z.object({
  pno: pnoSchema, names: localizedSchema, municipality_code: z.string().regex(/^[0-9]{3}$/),
  subregion_code: z.string().regex(/^[0-9]{3}$/), region_code: z.string().regex(/^[0-9]{2}$/),
  metrics: valuesSchema, quality_index: z.number().finite().min(0).max(100).nullable(),
}).strict();
export type SummaryArea = z.infer<typeof summaryAreaSchema>;
export const summarySchema = z.object({ schema_version: z.literal(1), boundary_year: z.literal(2026), statistical_year: z.literal(2024), areas: z.array(summaryAreaSchema).min(1) }).strict();
const percentileSchema = z.object({ percentile: z.number().finite().min(0).max(100).nullable(), rank: z.number().int().min(1).nullable(), total: z.number().int().min(0) }).strict();
export const detailAreaSchema = summaryAreaSchema.extend({
  timeseries: z.record(metricIdSchema, z.record(z.string().regex(/^20[12][0-9]$/), finiteNullable)),
  percentiles: z.record(metricIdSchema, z.object({ national: percentileSchema, subregion: percentileSchema }).strict()),
  similar_areas: z.array(z.object({ pno: pnoSchema, score: z.number().finite().min(0).max(1), shared_metrics: z.number().int().min(1).max(12) }).strict()).max(5),
}).strict();
export type DetailArea = z.infer<typeof detailAreaSchema>;
export const shardSchema = z.object({ schema_version: z.literal(1), municipality_code: z.string().regex(/^[0-9]{3}$/), areas: z.array(detailAreaSchema).min(1) }).strict();
export const distributionSchema = z.object({ available: z.number().int().min(0), total: z.number().int().min(0), mean: finiteNullable, median: finiteNullable, p05: finiteNullable, p95: finiteNullable }).strict();
const nodeSchema = z.object({ code: z.string(), parent_code: z.string(), names: localizedSchema,
  area_count: z.number().int().min(0), postal_distributions: z.record(metricIdSchema, distributionSchema) }).strict();
export const hierarchySchema = z.object({ boundary_year: z.literal(2026), aggregation_method: z.string(),
  municipalities: z.array(nodeSchema.extend({ region_code: z.string().regex(/^[0-9]{2}$/) }).strict()),
  subregions: z.array(nodeSchema), regions: z.array(nodeSchema),
  national: z.object({ code: z.literal('FI'), area_count: z.number().int(), postal_distributions: z.record(metricIdSchema, distributionSchema), official_paavo_values: valuesSchema }).strict(),
}).strict();
export const similarityModelSchema = z.object({ metrics: z.record(metricIdSchema, z.object({ mean: z.number().finite(), std: z.number().finite().positive(), median: z.number().finite() }).strict()), min_coverage: z.literal(0.5), method: z.literal('median-imputed-population-z-euclidean-v1') }).strict();
export type SimilarityModel = z.infer<typeof similarityModelSchema>;
export const artifactSchema = z.object({ url: z.string().min(1), sha256: z.string().regex(/^[a-f0-9]{64}$/), bytes: z.number().int().positive().max(5_000_000) }).strict();
export type ArtifactPin = z.infer<typeof artifactSchema>;
export const manifestSchema = z.object({ schema_version: z.literal(1), release_id: z.string().regex(/^atlas-extended-[a-f0-9]{20}$/), publication_state: z.literal('development'), generated_at: z.string().min(1),
  geometry_binding: z.object({ release_id: z.string(), manifest_sha256: z.string().regex(/^[a-f0-9]{64}$/), manifest_url: z.string(), area_count: z.number().int().positive(), role: z.string() }).strict(),
  artifacts: z.array(artifactSchema).min(1), summary_gzip_bytes: z.number().int().max(500_000), max_detail_gzip_bytes: z.number().int().max(500_000), area_count: z.number().int().min(2900).max(3150), metric_count: z.number().int().positive(),
  details_by_municipality: z.record(z.string().regex(/^[0-9]{3}$/), z.string()),
}).strict();
export type Manifest = z.infer<typeof manifestSchema>;
