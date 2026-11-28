import { z } from 'zod';
import { metricIdSchema, pnoSchema } from './contracts.ts';

const uniquePostal = (max: number) => z.array(pnoSchema).max(max).refine(values => new Set(values).size === values.length, 'Duplicate postal code');
export const rangeSchema = z.object({ min: z.number().finite().optional(), max: z.number().finite().optional() }).strict().refine(r => (r.min !== undefined || r.max !== undefined) && (r.min === undefined || r.max === undefined || r.min <= r.max));
export const userStateSchema = z.object({
  favorites: uniquePostal(500), shortlist: uniquePostal(4), notes: z.record(pnoSchema, z.string().max(4000)),
  customWeights: z.record(metricIdSchema, z.number().finite().min(0).max(1)),
  filterPresets: z.array(z.object({ id: z.string().regex(/^[a-zA-Z0-9-]{1,64}$/), name: z.string().trim().min(1).max(100), filters: z.record(metricIdSchema, rangeSchema) }).strict()).max(20),
}).strict().refine(state => new Set(state.filterPresets.map(p => p.id)).size === state.filterPresets.length, 'Duplicate preset ID');
export type UserAtlasState = z.infer<typeof userStateSchema>;
export interface AtlasStorageAdapter { load(): Promise<UserAtlasState | null>; save(state: UserAtlasState): Promise<void>; clear(): Promise<void> }
export const emptyState = (): UserAtlasState => ({ favorites: [], shortlist: [], notes: {}, customWeights: {}, filterPresets: [] });
const envelopeSchema = z.object({ format: z.literal('kotihiiri-atlas-workspace'), version: z.literal(1), state: userStateSchema }).strict();
function rejectPoisonKeys(value: unknown): void {
  if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) {
      if (['__proto__', 'constructor', 'prototype'].includes(key)) throw new Error('Invalid workspace object key');
      rejectPoisonKeys((value as Record<string, unknown>)[key]);
    }
  }
}
function validatedState(value: unknown): UserAtlasState { rejectPoisonKeys(value); return userStateSchema.parse(value); }
export function exportState(state: UserAtlasState): string {
  const text = JSON.stringify({ format: 'kotihiiri-atlas-workspace', version: 1, state: validatedState(state) }, null, 2);
  if (new TextEncoder().encode(text).byteLength > 256_000) throw new Error('Atlas export exceeds 256 KB');
  return text;
}
export function importState(text: string): UserAtlasState {
  if (new TextEncoder().encode(text).byteLength > 256_000) throw new Error('Atlas import exceeds 256 KB');
  const parsed: unknown = JSON.parse(text); rejectPoisonKeys(parsed);
  return envelopeSchema.parse(parsed).state;
}
export function localStorageAdapter(storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>, key = 'kotihiiri.atlas.workspace.v1'): AtlasStorageAdapter {
  return {
    async load() { const text = storage.getItem(key); return text === null ? null : importState(text); },
    async save(state) { storage.setItem(key, exportState(state)); },
    async clear() { storage.removeItem(key); },
  };
}
export function memoryStorageAdapter(): AtlasStorageAdapter {
  let state: UserAtlasState | null = null;
  return { async load() { return structuredClone(state); }, async save(value) { exportState(value); state = structuredClone(validatedState(value)); }, async clear() { state = null; } };
}
/** Serialize persistence so a slow adapter cannot overwrite a more recent edit. */
export async function createWorkspaceStore(adapter: AtlasStorageAdapter) {
  let state = validatedState(await adapter.load() ?? emptyState());
  exportState(state);
  let pending: Promise<unknown> = Promise.resolve();
  const listeners = new Set<(state: UserAtlasState) => void>();
  function enqueue(operation: () => Promise<void>): Promise<void> {
    const task = pending.then(operation); pending = task.catch(() => undefined); return task;
  }
  return {
    getState: () => structuredClone(state),
    subscribe(listener: (state: UserAtlasState) => void) { listeners.add(listener); return () => listeners.delete(listener); },
    update(change: (state: UserAtlasState) => UserAtlasState): Promise<void> {
      return enqueue(async () => { const next = validatedState(change(structuredClone(state))); exportState(next); await adapter.save(next); state = next; for (const listener of listeners) listener(structuredClone(state)); });
    },
    import(text: string) { const next = importState(text); return this.update(() => next); },
    export() { return exportState(state); },
    clear(): Promise<void> { return enqueue(async () => { await adapter.clear(); state = emptyState(); for (const listener of listeners) listener(structuredClone(state)); }); },
  };
}
