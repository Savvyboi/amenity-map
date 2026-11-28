import { z } from 'zod';

const indexSchema = z.union([z.array(z.string()), z.record(z.string(), z.number().int().min(0))]);
const datasetSchema = z.object({
  class: z.literal('dataset'), id: z.array(z.string()).min(1), size: z.array(z.number().int().positive()),
  dimension: z.record(z.string(), z.object({ category: z.object({ index: indexSchema,
    unit: z.record(z.string(), z.object({ base: z.string(), decimals: z.number().int() }).passthrough()).optional(),
  }).passthrough() }).passthrough()),
  value: z.union([z.array(z.number().finite().nullable()), z.record(z.string(), z.number().finite().nullable())]),
  status: z.union([z.array(z.string().nullable()), z.record(z.string(), z.string())]).optional(),
  note: z.array(z.string()).optional(), updated: z.string().optional(),
}).passthrough();
export type NativeDataset = z.infer<typeof datasetSchema>;
export function validateNativeDataset(value: unknown): NativeDataset {
  const dataset = datasetSchema.parse(value);
  if (dataset.id.length !== dataset.size.length || new Set(dataset.id).size !== dataset.id.length) throw new Error('Invalid native source dimensions');
  let count = 1;
  for (let i = 0; i < dataset.id.length; i++) {
    const index = dataset.dimension[dataset.id[i]]?.category.index;
    const positions = Array.isArray(index) ? index.map((_, i) => i) : Object.values(index ?? {});
    if (new Set(positions).size !== dataset.size[i] || positions.length !== dataset.size[i] || positions.some(p => p < 0 || p >= dataset.size[i])) throw new Error('Truncated native source axis');
    count *= dataset.size[i];
  }
  if (count > 120_000) throw new Error('Native source exceeds retained cell budget');
  if (Array.isArray(dataset.value) ? dataset.value.length !== count : Object.keys(dataset.value).some(i => !/^[0-9]+$/.test(i) || Number(i) >= count)) throw new Error('Truncated native source values');
  return dataset;
}
/** Require explicit values for every native dimension, including room/building type.
 * Callers must display the source classification and must never pass a 2026 pno
 * as an inferred 2022 membership. Negative migration, including -1, is observed.
 */
export function nativeObservation(raw: unknown, coordinates: Record<string, string>) {
  const dataset = validateNativeDataset(raw);
  if (Object.keys(coordinates).sort().join(',') !== dataset.id.slice().sort().join(',')) throw new Error('Select every native source dimension');
  let offset = 0;
  for (let i = 0; i < dataset.id.length; i++) {
    const id = dataset.id[i], index = dataset.dimension[id].category.index;
    const position = Array.isArray(index) ? index.indexOf(coordinates[id]) : index[coordinates[id]];
    if (position === undefined || position < 0) return null;
    offset = offset * dataset.size[i] + position;
  }
  const value = Array.isArray(dataset.value) ? dataset.value[offset] : dataset.value[String(offset)] ?? null;
  const status = Array.isArray(dataset.status) ? dataset.status[offset] : dataset.status?.[String(offset)];
  return { value, status: status ?? null, unit: dataset.dimension.contentscode?.category.unit?.[coordinates.contentscode] ?? null,
    updated: dataset.updated ?? null, notes: dataset.note ?? [] };
}
