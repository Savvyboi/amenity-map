import { z } from 'zod';

export const CATEGORIES = ['groceries', 'errands', 'health', 'community', 'food_drink', 'recreation'] as const;
export type Category = typeof CATEGORIES[number];
export type Locale = 'fi' | 'sv' | 'en';
export const categorySchema = z.enum(CATEGORIES);
const names = z.partialRecord(z.enum(['fi', 'sv', 'en']), z.string().min(1));
const coordinates = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);
const bounds = z.tuple([z.number(), z.number(), z.number(), z.number()]);
const artifact = z.object({ url: z.string().min(1), sha256: z.string().regex(/^[a-f0-9]{64}$/), bytes: z.number().int().positive().max(5_000_000) }).strict();
export const manifestSchema = z.object({
  schema_version: z.literal(1), release_id: z.string().min(1), kind: z.enum(['fixture', 'source_preview', 'walking_pilot']),
  publication_state: z.literal('development'), model_id: z.string().nullable(),
  artifacts: z.object({ municipalities: artifact, places: artifact, cells: artifact, details: artifact, context: artifact,
    surface_access: artifact.optional(), surface_groceries: artifact.optional(), surface_errands: artifact.optional(), surface_health: artifact.optional(), surface_community: artifact.optional(), surface_food_drink: artifact.optional(), surface_recreation: artifact.optional(), oases: artifact.optional(), quality_report: artifact.optional(), detail_index: artifact.optional(),
  }).catchall(artifact),
  surface_coordinates: z.tuple([coordinates, coordinates, coordinates, coordinates]).optional(),
  pilot_codes: z.array(z.string()).optional(), source_date: z.string().optional(), grid_m: z.number().positive().optional(),
  focus_bounds: z.record(z.string(), bounds).optional(),
  taxonomy_id: z.string().optional(), routing_profile_id: z.string().optional(), surface_id: z.string().optional(),
  collection_shards: z.object({ places: z.array(z.string()).optional(), cells: z.array(z.string()).optional(), context: z.array(z.string()).optional() }).strict().optional(),
  sources: z.array(z.object({ id: z.string(), provider: z.string(), state: z.enum(['complete', 'partial', 'unavailable', 'stale_reused']), record_count: z.number().int().nonnegative(), scope: z.string() }).passthrough()),
  limitations: z.array(z.string()),
  attribution: z.array(z.object({ label: z.string(), url: z.string().url().nullable(), licence: z.string() }).strict()),
}).strict().superRefine((manifest, context) => {
  if (manifest.kind !== 'walking_pilot') return;
  if (!manifest.surface_coordinates || !manifest.pilot_codes?.length || !manifest.artifacts.detail_index || !manifest.artifacts.oases) context.addIssue({ code: 'custom', message: 'Walking pilot requires its surfaces, scope and detail index' });
  for (const group of ['access', ...CATEGORIES]) if (!manifest.artifacts[`surface_${group}`]) context.addIssue({ code: 'custom', message: `Missing surface ${group}` });
});
export const pointerSchema = z.object({ schema_version: z.literal(1), manifest_url: z.string().min(1) }).strict();
export const catalogSchema = z.object({
  schema_version: z.literal(1), kind: z.literal('regional_catalog'), publication_state: z.literal('development'), release_id: z.string(),
  cohort_sha256: z.string().regex(/^[a-f0-9]{64}$/), population_reference_date: z.literal('2025-12-31'), boundary_reference_date: z.literal('2026-01-01'),
  municipalities: artifact,
  regions: z.array(z.object({ municipality_codes: z.array(z.string().regex(/^\d{3}$/)).min(1), manifest: artifact }).strict()).max(100),
}).strict();
export type Catalog = { manifestUrl: string; manifest: z.infer<typeof catalogSchema>; municipalities: Municipality[] };
export const municipalitiesSchema = z.array(z.object({
  code: z.string(), names,
  population: z.number().int().nonnegative().nullable(), rank: z.number().int().positive().nullable(),
  population_reference_date: z.string().nullable(), boundary_reference_date: z.string().nullable(),
  bounds: bounds.nullable(), coverage: z.enum(['fixture', 'source_preview', 'not_loaded', 'walking_pilot']),
}).strict());
export const placesSchema = z.array(z.object({
  id: z.string(), names, coordinates, municipality_code: z.string().nullable(), category: categorySchema,
  source_id: z.string(), public_access: z.enum(['yes', 'unknown']), operational_status: z.enum(['synthetic', 'unknown']),
  source_status: z.unknown().optional(), branch_type: z.string().optional(),
  categories: z.array(categorySchema).optional(), source_refs: z.array(z.string()).optional(), connector_method: z.string().optional(),
}).strict());
const cellProperties = z.object({
  cell_id: z.string(), municipality_code: z.string(), score: z.number().min(0).max(100).nullable(),
  band: z.enum(['poor', 'limited', 'moderate', 'strong', 'very_strong', 'unknown']),
  land_context: z.enum(['residential_mixed', 'natural', 'countryside', 'water', 'non_residential', 'uncertain']),
  quality: z.enum(['complete', 'limited', 'provisional']), oasis_eligible: z.boolean(), oasis_candidate: z.boolean().optional(), nearby_name: z.string().nullable().optional(),
  category_scores: z.partialRecord(categorySchema, z.number().min(0).max(1)).optional(),
}).strict();
const polygon = z.object({ type: z.literal('Polygon'), coordinates: z.array(z.array(coordinates)) }).strict();
const multiPolygon = z.object({ type: z.literal('MultiPolygon'), coordinates: z.array(z.array(z.array(coordinates))) }).strict();
export const cellsSchema = z.object({ type: z.literal('FeatureCollection'), features: z.array(z.object({ type: z.literal('Feature'), id: z.string(), properties: cellProperties, geometry: z.union([polygon, multiPolygon]) }).strict()) }).strict();
const categoryResult = z.object({
  score: z.number().min(0).max(1), nearest_time_s: z.number().nonnegative().nullable(),
  status: z.enum(['reachable', 'no_place_within_cutoff']), within_15_min: z.number().int().nonnegative(),
  count_is_lower_bound: z.boolean().optional(),
  places: z.array(z.object({ place_id: z.string(), name: z.string(), time_s: z.number().nonnegative() }).strict()),
}).strict();
export const detailsSchema = z.record(z.string(), cellProperties.extend({
  categories: z.partialRecord(categorySchema, categoryResult),
  population: z.object({ source_resolution_m: z.literal(1000), residents: z.null(), status: z.enum(['not_loaded', 'official_1km_context']), source_grid_id: z.string().optional(), source_population: z.number().int().nonnegative().optional(), reference_date: z.string().optional() }).strict(),
  sampling: z.object({ count: z.number().int().min(1).max(4), score_min: z.number().min(0).max(100.001), score_max: z.number().min(0).max(100.001), representative_coordinates: coordinates, residential_building_evidence: z.number().int().nonnegative(), method: z.string() }).strict().optional(),
}).strict());
export const contextSchema = z.object({ type: z.literal('FeatureCollection'), features: z.array(z.object({
  type: z.literal('Feature'), id: z.union([z.string(), z.number()]).optional(),
  properties: z.record(z.string(), z.unknown()),
  geometry: z.union([polygon, multiPolygon, z.object({ type: z.literal('LineString'), coordinates: z.array(coordinates) }).strict(), z.object({ type: z.literal('MultiLineString'), coordinates: z.array(z.array(coordinates)) }).strict(), z.object({ type: z.literal('Point'), coordinates }).strict()]),
}).strict()) }).strict();
export const oasesSchema = z.object({ type: z.literal('FeatureCollection'), features: z.array(z.object({ type: z.literal('Feature'), id: z.string(), geometry: z.object({ type: z.literal('Point'), coordinates }).strict(), properties: z.object({ cell_id: z.string(), municipality_code: z.string(), score: z.number().min(0).max(100), name: z.string(), anchor_count: z.number().int().positive().optional() }).strict() }).strict()) }).strict();
export type Manifest = z.infer<typeof manifestSchema>;
export type Municipality = z.infer<typeof municipalitiesSchema>[number];
export type Place = z.infer<typeof placesSchema>[number];
export type Detail = z.infer<typeof detailsSchema>[string];
export type Dataset = {
  manifestUrl: string;
  manifest: Manifest; municipalities: Municipality[]; places: Place[];
  cells: z.infer<typeof cellsSchema>; details: z.infer<typeof detailsSchema>; context: z.infer<typeof contextSchema>;
  oases?: z.infer<typeof oasesSchema>;
  detailIndex?: Record<string, string>;
  catalog?: Catalog;
};
