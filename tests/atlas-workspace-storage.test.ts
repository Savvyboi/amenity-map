import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createWorkspaceStore, emptyState, exportState, importState, localStorageAdapter, memoryStorageAdapter } from '../src/atlas-workspace/storage.ts';
import type { UserAtlasState } from '../src/atlas-workspace/storage.ts';

const example = (): UserAtlasState => ({ favorites: ['20100', '00100'], shortlist: ['20100'], notes: { '20100': '<script>ordinary user text</script> Åbo' }, customWeights: { atlas_income: .5 }, filterPresets: [{ id: 'income', name: 'Income', filters: { atlas_income: { min: 0, max: 50000 } } }] });
test('validated export/import preserves Finnish postal strings, Unicode, notes and fractional weights', () => {
  assert.deepEqual(importState(exportState(example())), example());
  for (const state of [{ ...example(), favorites: [20100] }, { ...example(), favorites: ['0100'] }, { ...example(), favorites: ['00100', '00100'] }, { ...example(), shortlist: ['00100', '00120', '00130', '00140', '00150'] }, { ...example(), notes: { '20100': 'a'.repeat(4001) } }, { ...example(), customWeights: { aa: 50 } }, { ...example(), filterPresets: [{ id: 'x', name: 'x', filters: { aa: { min: 2, max: 1 } } }] }]) {
    assert.throws(() => importState(JSON.stringify({ format: 'kotihiiri-atlas-workspace', version: 1, state })));
  }
  assert.throws(() => importState('{"format":"kotihiiri-atlas-workspace","version":1,"state":{"favorites":[],"shortlist":[],"notes":{},"customWeights":{"__proto__":1},"filterPresets":[]}}'));
  assert.throws(() => importState(JSON.stringify({ format: 'kotihiiri-atlas-workspace', version: 2, state: example() })));
  assert.throws(() => importState(' '.repeat(256001)));
});
test('local storage survives new adapter instances and clear removes only the owned key', async () => {
  const data = new Map([['host-unrelated', 'preserved']]);
  const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); }, removeItem: (k: string) => { data.delete(k); } };
  const first = localStorageAdapter(storage); await first.save(example());
  assert.deepEqual(await localStorageAdapter(storage).load(), example());
  await first.clear(); assert.equal(await first.load(), null); assert.equal(data.get('host-unrelated'), 'preserved');
  data.set('kotihiiri.atlas.workspace.v1', 'corrupted');
  await assert.rejects(first.load()); assert.equal(data.get('kotihiiri.atlas.workspace.v1'), 'corrupted');
});
test('store serializes slow saves and exposes detached snapshots', async () => {
  const saved: UserAtlasState[] = []; let firstResolve: (() => void) | undefined;
  const store = await createWorkspaceStore({ async load() { return null; }, async save(state) { if (!saved.length) await new Promise<void>(r => { firstResolve = r; }); saved.push(structuredClone(state)); }, async clear() {} });
  const first = store.update(s => ({ ...s, favorites: ['20100'] }));
  const second = store.update(s => ({ ...s, shortlist: ['00100'] }));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(store.getState(), emptyState()); firstResolve!();
  await Promise.all([first, second]); assert.deepEqual(saved[1].favorites, ['20100']); assert.deepEqual(saved[1].shortlist, ['00100']);
  const detached = store.getState(); detached.favorites.push('99999'); assert.deepEqual(store.getState().favorites, ['20100']);
});
test('failed save leaves previous state and queue recovers for later edits', async () => {
  let fail = true;
  const store = await createWorkspaceStore({ async load() { return example(); }, async save() { if (fail) throw new Error('quota'); }, async clear() {} });
  await assert.rejects(store.update(s => ({ ...s, favorites: [] })), /quota/); assert.deepEqual(store.getState(), example());
  fail = false; await store.update(s => ({ ...s, favorites: [] })); assert.deepEqual(store.getState().favorites, []);
});
test('memory adapter copies values and store emits imports and clearing', async () => {
  const adapter = memoryStorageAdapter(), store = await createWorkspaceStore(adapter), events: UserAtlasState[] = [];
  const unsubscribe = store.subscribe(s => events.push(s));
  await store.import(exportState(example())); await store.clear(); unsubscribe();
  assert.equal(events.length, 2); assert.deepEqual(events[1], emptyState());
  assert.equal(await adapter.load(), null);
});
