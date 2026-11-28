/** Local browser acceptance harness; deliberately excluded from public exports. */
import { createAtlasDataProvider } from './provider.ts';
import { mountAtlasWorkspace } from './panel.ts';
import { localStorageAdapter } from './storage.ts';
import { text } from './i18n.ts';

const output = document.querySelector<HTMLElement>('#checks')!;
const container = document.querySelector<HTMLElement>('#panel')!;
const checks: string[] = [], errors: string[] = [];
const log = (name: string, pass: boolean) => { if (!pass) throw new Error(name); checks.push(`PASS ${name}`); output.textContent = checks.join('\n'); };
window.addEventListener('error', event => errors.push(event.message));
window.addEventListener('unhandledrejection', event => errors.push(String(event.reason)));
const waitFor = async (test: () => boolean) => { const start = performance.now(); while (!test()) { if (performance.now() - start > 5000) throw new Error('Browser check timeout'); await new Promise(resolve => setTimeout(resolve, 20)); } };
const button = (label: string) => { const result = [...container.querySelectorAll('button')].find(b => b.textContent === label); if (!result) throw new Error(`Missing button ${label}`); return result; };
try {
  const provider = await createAtlasDataProvider({ manifest: {
    url: new URL('/data/atlas-extended/releases/atlas-extended-ffbe7ca2afd3ab528d0d/manifest.json', location.href).href,
    sha256: 'e23dfae3e7455ebcc7aeaf1595e8cb94a466946970c490793c6dc907a3a0f9f0', bytes: 50825,
  }, expectedGeometryRelease: 'paavo2026-2024-daac887a6909398f' });
  const adapter = localStorageAdapter(localStorage, 'kotihiiri.atlas.review.v1');
  const selections: string[] = [];
  let panel = await mountAtlasWorkspace({ container, provider, locale: 'en', storageAdapter: adapter, initialPno: '20100', onSelect: s => selections.push(s.featureId) });
  log('real Turku profile renders 31,156 residents', container.textContent!.includes('31,156'));
  log('no map or canvas is instantiated', container.querySelector('canvas') === null);
  const search = container.querySelector<HTMLInputElement>('input[type=search]')!; search.value = 'Åbo'; search.dispatchEvent(new Event('input'));
  log('Swedish search reaches 20100 in English mode', [...container.querySelectorAll('li button')].some(b => b.textContent?.startsWith('20100')));
  button('20100 Turku Keskusta').focus(); log('area controls are keyboard focusable', document.activeElement?.tagName === 'BUTTON');
  button('20100 Turku Keskusta').click(); await waitFor(() => selections.length > 0);
  log('selection callback targets the shared Atlas identity', selections[0] === 'atlas:20100');
  if (!panel.workspace.getState().favorites.includes('20100')) { button(text('en').favorite).click(); await waitFor(() => panel.workspace.getState().favorites.includes('20100')); }
  log('favorite action persists', panel.workspace.getState().favorites.includes('20100'));
  const note = container.querySelector<HTMLTextAreaElement>('textarea')!; note.value = 'Browser verification note, Åbo <b>plain text</b>';
  button(text('en').save).click(); await waitFor(() => panel.workspace.getState().notes['20100'] === note.value);
  log('private note remains text and is stored', panel.workspace.getState().notes['20100'] === 'Browser verification note, Åbo <b>plain text</b>' && !container.querySelector('textarea b'));
  if (!panel.workspace.getState().shortlist.includes('20100')) { button(text('en').compare).click(); await waitFor(() => panel.workspace.getState().shortlist.includes('20100')); }
  await panel.setSelection('00100');
  if (!panel.workspace.getState().shortlist.includes('00100')) { button(text('en').compare).click(); await waitFor(() => panel.workspace.getState().shortlist.includes('00100')); }
  log('two-area comparison renders contextual values', container.textContent!.includes('Comparison shortlist') && container.textContent!.includes('00100') && container.textContent!.includes('20100'));
  const exported = panel.workspace.export();
  await panel.workspace.import(exported); log('validated JSON round trip preserves state', panel.workspace.getState().shortlist.includes('20100'));
  const attempted = JSON.stringify({ format: 'kotihiiri-atlas-workspace', version: 99, state: panel.workspace.getState() });
  let rejected = false; try { await panel.workspace.import(attempted); } catch { rejected = true; } log('incompatible import is rejected without state loss', rejected && panel.workspace.getState().favorites.includes('20100'));
  panel.setLocale('sv'); log('Swedish locale changes panel text', container.querySelector('h2')?.textContent === text('sv').title);
  panel.setLocale('fi'); log('Finnish locale changes panel text', container.querySelector('h2')?.textContent === text('fi').title);
  panel.destroy(); log('destroy removes only its own panel', !container.children.length);
  panel = await mountAtlasWorkspace({ container, provider, locale: 'en', storageAdapter: adapter, initialPno: '20100' });
  log('browser storage survives remount', panel.workspace.getState().notes['20100']?.includes('Åbo') && panel.workspace.getState().favorites.includes('20100'));
  log('390px panel has no horizontal overflow', container.scrollWidth <= container.clientWidth);
  log('no uncaught browser errors', errors.length === 0);
  output.textContent = `${checks.join('\n')}\n${checks.length} browser checks passed.`;
  document.title = `PASS ${checks.length} Atlas workspace browser checks`;
} catch (error) {
  output.textContent = `${checks.join('\n')}\nFAIL ${error instanceof Error ? error.stack : String(error)}`;
  document.title = 'FAIL Atlas workspace browser checks';
}
