import { compareAreas, filterAreas, industryProfile, profile, rankAreas, valuesAtYear } from './analytics.ts';
import type { Filters } from './analytics.ts';
import type { AtlasDataProvider } from './provider.ts';
import { createWorkspaceStore, importState, localStorageAdapter } from './storage.ts';
import type { AtlasStorageAdapter, UserAtlasState } from './storage.ts';
import { localeSchema, pnoSchema } from './contracts.ts';
import type { Locale } from './contracts.ts';

export interface AtlasWorkspaceOptions {
  provider: AtlasDataProvider;
  locale: Locale;
  storageAdapter?: AtlasStorageAdapter;
  /** Selects the existing platform feature; the workspace never creates a map. */
  onSelect?: (feature: { domain: 'atlas'; featureId: string; municipalityCode: string }) => void;
}
export async function createAtlasWorkspace(options: AtlasWorkspaceOptions) {
  let locale = localeSchema.parse(options.locale), destroyed = false;
  const [summary, codebook, hierarchy, store] = await Promise.all([
    options.provider.getSummary(), options.provider.getCodebook(), options.provider.getHierarchy(),
    createWorkspaceStore(options.storageAdapter ?? localStorageAdapter(globalThis.localStorage)),
  ]);
  const byPno = new Map(summary.areas.map(a => [a.pno, a]));
  const municipalities = new Map(hierarchy.municipalities.map(n => [n.code, n]));
  const subscriptions = new Set<() => void>();
  const guard = () => { if (destroyed) throw new Error('Atlas workspace is destroyed'); };
  const known = (pno: string) => { pnoSchema.parse(pno); const area = byPno.get(pno); if (!area) throw new Error('Unknown Atlas postal area'); return area; };
  const update = (change: (state: UserAtlasState) => UserAtlasState) => { guard(); return store.update(change); };
  function validateStateIdentities(state: UserAtlasState) {
    for (const pno of [...state.favorites, ...state.shortlist, ...Object.keys(state.notes)]) known(pno);
    const ids = new Set(codebook.metrics.map(m => m.id));
    for (const key of [...Object.keys(state.customWeights), ...state.filterPresets.flatMap(p => Object.keys(p.filters))]) if (!ids.has(key)) throw new Error('Unknown workspace metric');
  }
  validateStateIdentities(store.getState());
  return {
    codebook, hierarchy, summary,
    getLocale: () => locale,
    setLocale(value: Locale) { guard(); locale = localeSchema.parse(value); },
    getState: store.getState,
    subscribe(listener: (state: UserAtlasState) => void) { guard(); const unsubscribe = store.subscribe(listener); subscriptions.add(unsubscribe); return () => { unsubscribe(); subscriptions.delete(unsubscribe); }; },
    search(query: string) {
      guard(); const q = query.trim().normalize('NFKD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('fi');
      return summary.areas.filter(area => [area.pno, ...Object.values(area.names), ...Object.values(municipalities.get(area.municipality_code)!.names)]
        .some(value => value.normalize('NFKD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('fi').includes(q)));
    },
    rank(id: string, filters: Filters = {}, order?: 'ascending' | 'descending') {
      guard(); const metric = codebook.metrics.find(m => m.id === id); if (!metric) throw new Error('Unknown Atlas metric');
      if (!metric.include_in_summary) throw new Error('Ranking requires a metric included in the national summary');
      for (const key of Object.keys(filters)) if (!codebook.metrics.some(m => m.id === key && m.include_in_summary)) throw new Error('Filter requires a summary metric');
      return rankAreas(filterAreas(summary.areas, filters), metric, order);
    },
    async getProfile(pno: string) { guard(); const area = await options.provider.getDetail(known(pno).pno); guard(); return { area, cards: profile(area, codebook.metrics), industries: industryProfile(area, codebook.metrics), municipality: municipalities.get(area.municipality_code)! }; },
    async getYearValues(pno: string, year: number) { guard(); const area = await options.provider.getDetail(known(pno).pno); guard(); return { pno, year, boundaryYear: 2026, values: valuesAtYear(area, year, codebook.metrics) }; },
    async compare(pnos: string[]) {
      guard(); if (pnos.length < 2 || pnos.length > 4 || new Set(pnos).size !== pnos.length) throw new Error('Choose 2..4 distinct areas');
      const areas = await Promise.all(pnos.map(p => options.provider.getDetail(known(p).pno))); guard();
      return { areas, pairs: areas.flatMap((a, i) => areas.slice(i + 1).map(b => ({ a: a.pno, b: b.pno, metrics: compareAreas(a, b, codebook.metrics) }))) };
    },
    select(pno: string) { guard(); const area = known(pno); options.onSelect?.({ domain: 'atlas', featureId: `atlas:${pno}`, municipalityCode: area.municipality_code }); },
    toggleFavorite(pno: string) { known(pno); return update(s => ({ ...s, favorites: s.favorites.includes(pno) ? s.favorites.filter(v => v !== pno) : [...s.favorites, pno] })); },
    toggleShortlist(pno: string) { known(pno); return update(s => ({ ...s, shortlist: s.shortlist.includes(pno) ? s.shortlist.filter(v => v !== pno) : [...s.shortlist, pno] })); },
    setNote(pno: string, note: string) { known(pno); return update(s => { if (note) s.notes[pno] = note; else delete s.notes[pno]; return s; }); },
    savePreset(preset: UserAtlasState['filterPresets'][number]) {
      return update(s => { const next = { ...s, filterPresets: [...s.filterPresets.filter(p => p.id !== preset.id), preset] }; validateStateIdentities(next); return next; });
    },
    setWeights(weights: Record<string, number>) { return update(s => { const next = { ...s, customWeights: weights }; validateStateIdentities(next); return next; }); },
    import(text: string) { guard(); const imported = importState(text); validateStateIdentities(imported); return store.update(() => imported); },
    export() { guard(); return store.export(); },
    clear() { guard(); return store.clear(); },
    /** The host owns provider lifetime and may share it with other panels. */
    destroy() { destroyed = true; for (const unsubscribe of subscriptions) unsubscribe(); subscriptions.clear(); },
  };
}
export type AtlasWorkspace = Awaited<ReturnType<typeof createAtlasWorkspace>>;
