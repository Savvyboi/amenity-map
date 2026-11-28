import { createAtlasWorkspace } from './workspace.ts';
import type { AtlasWorkspaceOptions } from './workspace.ts';
import type { DetailArea, Locale, SummaryArea } from './contracts.ts';
import { text } from './i18n.ts';
import type { Filters } from './analytics.ts';

/** Optional accessible DOM panel. Mount beside the platform's existing canvas.
 * No routing, global styles, map constructor, authentication or remote persistence.
 */
export async function mountAtlasWorkspace(options: AtlasWorkspaceOptions & { container: HTMLElement; initialPno?: string }) {
  const workspace = await createAtlasWorkspace(options);
  const doc = options.container.ownerDocument;
  const root = doc.createElement('section'); root.className = 'fa-workspace';
  const style = doc.createElement('style');
  style.textContent = '.fa-workspace{font:inherit;color:var(--fa-fg,inherit);background:var(--fa-bg,transparent);max-width:100%;overflow-wrap:anywhere}.fa-workspace input,.fa-workspace select,.fa-workspace textarea,.fa-workspace button{font:inherit;max-width:100%;box-sizing:border-box}.fa-workspace textarea{display:block;width:100%;min-height:6em}.fa-workspace label{display:block;margin-block:.4em}.fa-workspace button{margin:.2em;padding:.3em .6em}.fa-workspace ul{padding-inline-start:1.3em}.fa-workspace table{border-collapse:collapse;width:100%}.fa-workspace td,.fa-workspace th{text-align:start;border-bottom:1px solid #aaa6;padding:.3em;vertical-align:top}.fa-workspace .fa-scroll{overflow-x:auto}.fa-workspace .fa-actions{display:flex;flex-wrap:wrap;gap:.2em}.fa-workspace .fa-status{min-height:1.5em}';
  root.append(style);
  const body = doc.createElement('div'); root.append(body); options.container.append(root);
  let locale = options.locale, selected: DetailArea | null = null, selectionSequence = 0, destroyed = false;
  let query = '', activeFilters: Filters = {}, favoritesOnly = false;
  let metricId = workspace.codebook.metrics.find(m => m.include_in_summary)!.id;
  let lastMessage = '';
  const el = <Tag extends keyof HTMLElementTagNameMap>(tag: Tag, content = '') => { const node = doc.createElement(tag); node.textContent = content; return node; };
  const format = (value: number | null | undefined, digits = 1) => value == null ? text(locale).noData : new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(value);
  const action = (label: string, run: () => void | Promise<unknown>) => {
    const node = el('button', label); node.type = 'button';
    node.addEventListener('click', () => { Promise.resolve().then(run).catch(error => { lastMessage = error instanceof Error && error.message === text(locale).shortlistFull ? text(locale).shortlistFull : text(locale).error; updateStatus(); }); });
    return node;
  };
  let status = el('p');
  function updateStatus() { if (!destroyed) status.textContent = lastMessage; }
  async function select(pno: string, notify = true) {
    const sequence = ++selectionSequence;
    const result = await workspace.getProfile(pno);
    if (destroyed || sequence !== selectionSequence) return;
    selected = result.area;
    if (notify) workspace.select(pno);
    render();
  }
  function labelInput(label: string, input: HTMLElement) { const node = el('label', label); node.append(input); return node; }
  function areaButton(area: Pick<SummaryArea, 'pno' | 'names'>) { return action(`${area.pno} ${area.names[locale]}`, () => select(area.pno)); }
  function render() {
    if (destroyed) return;
    const t = text(locale), state = workspace.getState();
    body.replaceChildren(); root.lang = locale;
    body.append(el('h2', t.title));
    status = el('p', lastMessage); status.className = 'fa-status'; status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite'); body.append(status);
    const privacy = el('p', t.privacy); body.append(privacy);
    const search = el('input'); search.type = 'search'; search.value = query;
    body.append(labelInput(t.search, search));
    const metricSelect = el('select');
    for (const metric of workspace.codebook.metrics.filter(m => m.include_in_summary)) { const option = el('option', `${metric.labels[locale]} (${metric.unit})`); option.value = metric.id; metricSelect.append(option); }
    metricSelect.value = metricId; body.append(labelInput(t.metric, metricSelect));
    const currentMetric = workspace.codebook.metrics.find(m => m.id === metricId)!;
    body.append(el('p', currentMetric.direction === 'neutral' ? t.neutral : currentMetric.direction === 'lower_is_better' ? t.lower : t.higher));
    const minimum = el('input'); minimum.type = 'number'; minimum.step = 'any'; minimum.value = activeFilters[metricId]?.min?.toString() ?? '';
    const maximum = el('input'); maximum.type = 'number'; maximum.step = 'any'; maximum.value = activeFilters[metricId]?.max?.toString() ?? '';
    body.append(labelInput(t.filterMin, minimum), labelInput(t.filterMax, maximum));
    const actions = el('div'); actions.className = 'fa-actions';
    actions.append(action(t.applyFilter, () => {
      const range = { ...(minimum.value === '' ? {} : { min: Number(minimum.value) }), ...(maximum.value === '' ? {} : { max: Number(maximum.value) }) };
      const next = { ...activeFilters }; if (Object.keys(range).length) next[metricId] = range; else delete next[metricId];
      workspace.rank(metricId, next); activeFilters = next; render();
    }), action(t.resetFilters, () => { activeFilters = {}; render(); }), action(favoritesOnly ? t.all : t.onlyFavorites, () => { favoritesOnly = !favoritesOnly; render(); }));
    body.append(actions);
    const presetName = el('input'); presetName.maxLength = 100;
    body.append(labelInput(t.presetName, presetName), action(t.savePreset, async () => {
      await workspace.savePreset({ id: crypto.randomUUID(), name: presetName.value, filters: activeFilters }); lastMessage = t.saved; render();
    }));
    if (state.filterPresets.length) {
      const presets = el('select'); presets.append(el('option', t.presets));
      for (const preset of state.filterPresets) { const option = el('option', preset.name); option.value = preset.id; presets.append(option); }
      presets.addEventListener('change', () => { const preset = state.filterPresets.find(p => p.id === presets.value); if (preset) { activeFilters = structuredClone(preset.filters); render(); } }); body.append(presets);
    }
    const results = el('div');
    const renderResults = () => {
      query = search.value;
      const matching = new Set(workspace.search(query).map(a => a.pno));
      const ranked = workspace.rank(metricId, activeFilters).filter(r => matching.has(r.area.pno) && (!favoritesOnly || state.favorites.includes(r.area.pno)));
      results.replaceChildren(el('p', `${ranked.length} / ${workspace.summary.areas.length}`));
      const list = el('ul');
      for (const { area, rank } of ranked.slice(0, 30)) { const item = el('li'); item.append(areaButton(area), doc.createTextNode(` — ${t.rank} ${rank}: ${format(area.metrics[metricId], currentMetric.source_decimals)} ${currentMetric.unit}`)); list.append(item); }
      if (!ranked.length) results.append(el('p', t.empty)); results.append(list);
    };
    search.addEventListener('input', renderResults);
    metricSelect.addEventListener('change', () => { metricId = metricSelect.value; render(); });
    renderResults(); body.append(results);
    if (selected) {
      const area = selected;
      body.append(el('h3', `${area.pno} ${area.names[locale]}`), el('p', `${t.year}: 2024 · ${t.boundary}: 2026`), el('p', t.qualityUnavailable));
      const controls = el('div'); controls.className = 'fa-actions';
      controls.append(action(state.favorites.includes(area.pno) ? t.unfavorite : t.favorite, async () => { await workspace.toggleFavorite(area.pno); render(); }),
        action(state.shortlist.includes(area.pno) ? t.removeCompare : t.compare, async () => {
          if (!state.shortlist.includes(area.pno) && state.shortlist.length >= 4) throw new Error(t.shortlistFull);
          await workspace.toggleShortlist(area.pno); render();
        })); body.append(controls);
      const note = el('textarea'); note.value = state.notes[area.pno] ?? ''; note.maxLength = 4000;
      body.append(labelInput(t.note, note), action(t.save, async () => { await workspace.setNote(area.pno, note.value); lastMessage = t.saved; render(); }));
      const table = el('table'); const caption = el('caption', `${t.metric} · ${t.year} 2024`); table.append(caption);
      for (const metric of workspace.codebook.metrics) { const row = el('tr'); const heading = el('th', metric.labels[locale]); heading.scope = 'row'; row.append(heading, el('td', `${format(area.metrics[metric.id], metric.source_decimals)} ${metric.unit}`)); table.append(row); }
      body.append(table);
      const history = el('details'); history.append(el('summary', t.history), el('p', t.historyNote));
      const historyTable = el('table');
      const header = el('tr'); header.append(el('th', t.metric)); for (let year = 2010; year <= 2024; year++) header.append(el('th', String(year))); historyTable.append(header);
      for (const metric of workspace.codebook.metrics.filter(m => m.years_available.length > 1)) { const row = el('tr'); row.append(el('th', `${metric.labels[locale]} (${metric.unit})`)); for (let year = 2010; year <= 2024; year++) row.append(el('td', format(area.timeseries[metric.id]?.[String(year)], metric.source_decimals))); historyTable.append(row); }
      const scroll = el('div'); scroll.className = 'fa-scroll'; scroll.append(historyTable); history.append(scroll); body.append(history);
      const similar = el('ul'); for (const neighbor of area.similar_areas) { const known = workspace.summary.areas.find(a => a.pno === neighbor.pno)!; const item = el('li'); item.append(areaButton(known), doc.createTextNode(` — ${format(neighbor.score, 3)}`)); similar.append(item); }
      body.append(el('h3', t.similar), el('p', t.similarityNote), similar);
    }
    const shortlist = el('div'); shortlist.append(el('h3', t.shortlist));
    for (const pno of state.shortlist) { const area = workspace.summary.areas.find(a => a.pno === pno)!; shortlist.append(areaButton(area), action(`${t.removeCompare} ${pno}`, async () => { await workspace.toggleShortlist(pno); render(); })); }
    if (state.shortlist.length >= 2) {
      const comparison = el('table'), header = el('tr'); header.append(el('th', t.metric)); for (const pno of state.shortlist) header.append(el('th', pno)); comparison.append(header);
      for (const metric of workspace.codebook.metrics.filter(m => m.include_in_summary)) { const row = el('tr'); row.append(el('th', `${metric.labels[locale]} (${metric.unit})`)); for (const pno of state.shortlist) row.append(el('td', format(workspace.summary.areas.find(a => a.pno === pno)!.metrics[metric.id], metric.source_decimals))); comparison.append(row); }
      shortlist.append(el('p', t.neutral), comparison);
    }
    body.append(shortlist);
    const sources = el('details'); sources.append(el('summary', t.sources), el('p', t.native));
    const source = workspace.codebook.metrics[0].source, link = el('a', `${source.name} · ${source.license}`); link.href = source.url; link.rel = 'noreferrer'; sources.append(link); body.append(sources);
    const transfer = el('details'); transfer.append(el('summary', t.import));
    const importText = el('textarea'); importText.maxLength = 256000; transfer.append(labelInput(t.import, importText), action(t.import, async () => { await workspace.import(importText.value); lastMessage = t.saved; render(); }));
    body.append(transfer, action(t.export, () => {
      const blob = new Blob([workspace.export()], { type: 'application/json' }), url = URL.createObjectURL(blob), link = el('a');
      link.href = url; link.download = 'kotihiiri-atlas-workspace.json'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 0);
    }), action(t.clear, async () => { await workspace.clear(); lastMessage = t.saved; render(); }));
  }
  render();
  if (options.initialPno) await select(options.initialPno, false);
  return {
    workspace,
    setLocale(value: Locale) { workspace.setLocale(value); locale = value; render(); },
    setSelection(pno: string) { return select(pno, false); },
    destroy() { destroyed = true; selectionSequence++; workspace.destroy(); root.remove(); },
  };
}
