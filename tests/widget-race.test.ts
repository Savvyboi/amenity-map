import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';
import ts from 'typescript';

// Exercise the actual widget's async flow and its supported non-WebGL fallback.
class Element {
  tagName: string;
  children: Element[] = [];
  parent?: Element;
  ownerDocument?: { activeElement: Element; body: Element };
  dataset: Record<string, string> = {};
  attributes: Record<string, string> = {};
  style = {};
  classList = { toggle() {} };
  value = '';
  textContent = '';
  constructor(tag: string) { this.tagName = tag; }
  append(...children: Element[]) { for (const child of children) { child.parent = this; this.children.push(child); } }
  prepend(...children: Element[]) { for (const child of children) child.parent = this; this.children.unshift(...children); }
  replaceChildren(...children: Element[]) {
    if (this.ownerDocument && this.children.some(c => c.contains(this.ownerDocument!.activeElement))) this.ownerDocument.activeElement = this.ownerDocument.body;
    this.children = []; this.append(...children);
  }
  setAttribute(name: string, value: string) { this.attributes[name] = value; }
  addEventListener() {}
  get options() { return this.children; }
  get childElementCount() { return this.children.length; }
  querySelector(selector: string): Element | null {
    return this.children.find(c => selector === '[data-municipalities]' && Object.hasOwn(c.dataset, 'municipalities'))
      ?? this.children.map(c => c.querySelector(selector)).find(Boolean) ?? null;
  }
  contains(node: Element): boolean { return this === node || this.children.some(child => child.contains(node)); }
  focus() { if (this.ownerDocument) this.ownerDocument.activeElement = this; }
  remove() {
    if (this.ownerDocument && this.contains(this.ownerDocument.activeElement)) this.ownerDocument.activeElement = this.ownerDocument.body;
    if (this.parent) this.parent.children = this.parent.children.filter(c => c !== this);
  }
}
function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (error: Error) => void;
  const promise = new Promise<T>((a, b) => { resolve = a; reject = b; });
  return { promise, resolve, reject };
}
const categories = ['groceries', 'errands', 'health', 'community', 'food_drink', 'recreation'];
const municipalities = ['853', '049', '092'].map(code => ({ code, names: { en: code }, population: 1, population_reference_date: '2025-12-31', coverage: 'walking_pilot' }));
const catalog = { municipalities, manifest: { regions: municipalities.map(m => ({ municipality_codes: [m.code] })) } };
function dataset(code: string) {
  return { catalog, municipalities, manifest: { kind: 'walking_pilot', pilot_codes: [code], limitations: [], attribution: [], artifacts: {} },
    cells: { type: 'FeatureCollection', features: [] }, places: [], details: {}, context: { features: [] } };
}
type Data = ReturnType<typeof dataset>;
function widget(initial: ReturnType<typeof deferred<Data>>, loadRegion: (catalog: unknown, code: string, signal: AbortSignal) => Promise<Data>, options: Pick<import('../src/index.ts').AmenityAtlasOptions, 'presentation' | 'onPresentationChange' | 'initialCategory'> = {}) {
  const compile = (path: string) => ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: false } }).outputText;
  const localeModule = { exports: {} };
  vm.runInNewContext(compile('src/locales.ts'), { exports: localeModule.exports, require: () => ({}) });
  const mod = { exports: {} as { createAmenityAtlas: typeof import('../src/index.ts').createAmenityAtlas } };
  const container = new Element('div');
  const body = new Element('body');
  const document = { body, activeElement: body, baseURI: 'https://test.invalid/',
    createElement: (tag: string): Element => Object.assign(new Element(tag), { ownerDocument: document }),
    createTextNode: (text: string): Element => Object.assign(new Element('#text'), { textContent: text, ownerDocument: document }) };
  container.ownerDocument = document;
  vm.runInNewContext(compile('src/index.ts'), {
    exports: mod.exports, AbortController, URL, Intl, console, fetch: () => {},
    document,
    require(name: string) {
      if (name === 'maplibre-gl') return { Map: class { constructor() { throw new Error('WebGL unavailable'); } } };
      if (name.endsWith('.css')) return {};
      if (name === './platform/index.ts') return {};
      if (name === './contracts.ts') return { CATEGORIES: categories };
      if (name === './data.ts') return { loadDataset: () => initial.promise, loadMunicipality: loadRegion };
      if (name === './locales.ts') return localeModule.exports;
      if (name === './state.ts') return { normaliseSearch: (s: string) => s.toLowerCase() };
      if (name === './map-theme.json') return { default: JSON.parse(readFileSync('src/map-theme.json', 'utf8')) };
      if (name === './atlas-art.ts') return { compassSvg: '', dunesSvg: '', settlementSvg: '' };
      throw new Error(`Unexpected widget import: ${name}`);
    },
  });
  const atlas = mod.exports.createAmenityAtlas({ container: container as unknown as HTMLElement, manifestUrl: 'current.json', locale: 'en', initialMunicipalityCode: '853', ...options });
  return { atlas, container, document };
}
const tick = () => new Promise<void>(resolve => setImmediate(resolve));

test('startup fulfils the latest municipality after multiple changes while a follow-up is pending', async () => {
  const initial = deferred<Data>(), esp = deferred<Data>(), van = deferred<Data>();
  const requested: string[] = [];
  const { atlas } = widget(initial, async (_, code) => { requested.push(code); return code === '049' ? esp.promise : van.promise; });
  atlas.setMunicipality('049'); initial.resolve(dataset('853')); await tick();
  assert.deepEqual(requested, ['049']);
  atlas.setMunicipality('092'); esp.resolve(dataset('049')); await tick();
  assert.deepEqual(requested, ['049', '092']);
  van.resolve(dataset('092')); await atlas.ready;
  assert.equal(atlas.getSelection().municipalityCode, '092');
  atlas.destroy();
});

test('an obsolete follow-up failure does not discard a newer municipality request', async () => {
  const initial = deferred<Data>(), esp = deferred<Data>();
  const requested: string[] = [];
  const { atlas } = widget(initial, async (_, code) => { requested.push(code); return code === '049' ? esp.promise : dataset(code); });
  atlas.setMunicipality('049'); initial.resolve(dataset('853')); await tick();
  atlas.setMunicipality('092'); esp.reject(new Error('Obsolete request failed'));
  await atlas.ready;
  assert.deepEqual(requested, ['049', '092']);
  assert.equal(atlas.getSelection().municipalityCode, '092');
  atlas.destroy();
});

test('a newer startup request aborts an obsolete network load without waiting for its response', async () => {
  const initial = deferred<Data>();
  const requested: string[] = [];
  let aborted = false;
  const { atlas } = widget(initial, async (_, code, signal) => {
    requested.push(code);
    if (code !== '049') return dataset(code);
    return new Promise<Data>((_, reject) => signal.addEventListener('abort', () => {
      aborted = true; reject(new Error('Aborted obsolete region request'));
    }, { once: true }));
  });
  atlas.setMunicipality('049'); initial.resolve(dataset('853')); await tick();
  atlas.setMunicipality('092'); await atlas.ready;
  assert.equal(aborted, true);
  assert.deepEqual(requested, ['049', '092']);
  assert.equal(atlas.getSelection().municipalityCode, '092');
  atlas.destroy();
});

test('repeating the pending startup municipality does not cancel its active request', async () => {
  const initial = deferred<Data>(), next = deferred<Data>();
  let aborted = false, requests = 0;
  const { atlas } = widget(initial, async (_, _code, signal) => {
    requests++;
    signal.addEventListener('abort', () => { aborted = true; }, { once: true });
    return next.promise;
  });
  atlas.setMunicipality('049'); initial.resolve(dataset('853')); await tick();
  atlas.setMunicipality('049');
  assert.equal(aborted, false);
  next.resolve(dataset('049')); await atlas.ready;
  assert.equal(atlas.getSelection().municipalityCode, '049');
  assert.equal(requests, 1);
  atlas.destroy();
});

test('switching away then back during a startup abort still fulfils the latest request', async () => {
  const initial = deferred<Data>();
  const requested: string[] = [];
  const { atlas } = widget(initial, async (_, code, signal) => {
    requested.push(code);
    if (requested.length > 1) return dataset(code);
    return new Promise<Data>((_, reject) => signal.addEventListener('abort', () => reject(new Error('Superseded')), { once: true }));
  });
  atlas.setMunicipality('049'); initial.resolve(dataset('853')); await tick();
  atlas.setMunicipality('092'); atlas.setMunicipality('049'); await atlas.ready;
  assert.deepEqual(requested, ['049', '049']);
  assert.equal(atlas.getSelection().municipalityCode, '049');
  atlas.destroy();
});

test('destroy during startup prevents a subsequent follow-up or DOM remount', async () => {
  const initial = deferred<Data>(), esp = deferred<Data>();
  const requested: string[] = [];
  const { atlas, container } = widget(initial, async (_, code) => { requested.push(code); return esp.promise; });
  atlas.setMunicipality('049'); initial.resolve(dataset('853')); await tick();
  atlas.setMunicipality('092'); atlas.destroy(); esp.resolve(dataset('049')); await atlas.ready;
  assert.deepEqual(requested, ['049']);
  assert.equal(container.children.length, 0);
});

test('keyboard municipality switching restores focus to the replacement list', async () => {
  const initial = deferred<Data>(), next = deferred<Data>();
  const { atlas, container, document } = widget(initial, async () => next.promise);
  initial.resolve(dataset('853')); await atlas.ready;
  container.querySelector('[data-municipalities]')!.focus();
  atlas.setMunicipality('049');
  assert.equal(document.activeElement, document.body);
  next.resolve(dataset('049')); await tick();
  assert.equal(document.activeElement, container.querySelector('[data-municipalities]'));
  assert.equal(atlas.getSelection().municipalityCode, '049');
  atlas.destroy();
});

test('municipality switching does not steal focus from a host control', async () => {
  const initial = deferred<Data>(), next = deferred<Data>();
  const { atlas, container, document } = widget(initial, async () => next.promise);
  initial.resolve(dataset('853')); await atlas.ready;
  container.querySelector('[data-municipalities]')!.focus();
  atlas.setMunicipality('049');
  const hostButton = document.createElement('button'); hostButton.focus();
  next.resolve(dataset('049')); await tick();
  assert.equal(document.activeElement, hostButton);
  atlas.destroy();
});

test('a failed municipality switch retains the previous selection and restores keyboard focus', async () => {
  const initial = deferred<Data>(), next = deferred<Data>();
  const { atlas, container, document } = widget(initial, async () => next.promise);
  initial.resolve(dataset('853')); await atlas.ready;
  container.querySelector('[data-municipalities]')!.focus();
  atlas.setMunicipality('049'); next.reject(new Error('Simulated regional load failure')); await tick();
  assert.equal(atlas.getSelection().municipalityCode, '853');
  assert.equal(document.activeElement, container.querySelector('[data-municipalities]'));
  atlas.destroy();
});

test('presentation changes preserve the mounted widget and category and emit only changes', async () => {
  const initial = deferred<Data>();
  const changes: string[] = [];
  const { atlas, container } = widget(initial, async (_, code) => dataset(code), { initialCategory: 'health', onPresentationChange: mode => changes.push(mode) });
  initial.resolve(dataset('853')); await atlas.ready;
  assert.equal(atlas.getPresentation(), 'playful');
  const root = container.children[0];
  const header = root.children[0];
  const selection = JSON.stringify(atlas.getSelection());
  atlas.setPresentation('professional');
  assert.equal(atlas.getPresentation(), 'professional');
  assert.equal(root.dataset.presentation, 'professional');
  assert.equal(container.children[0], root);
  assert.equal(root.children[0], header);
  assert.equal(JSON.stringify(atlas.getSelection()), selection);
  const group = header.children[1].children[1];
  assert.equal(group.attributes.role, 'group');
  assert.equal(group.attributes['aria-label'], 'Presentation');
  assert.deepEqual(group.children.map(button => button.attributes['aria-pressed']), ['true', 'false']);
  atlas.setPresentation('professional');
  atlas.setPresentation('playful');
  assert.deepEqual(changes, ['professional', 'playful']);
  atlas.destroy();
  atlas.setPresentation('professional');
  assert.deepEqual(changes, ['professional', 'playful']);
});

test('professional presentation survives startup and locale changes', async () => {
  const initial = deferred<Data>();
  const { atlas, container } = widget(initial, async (_, code) => dataset(code), { presentation: 'professional' });
  initial.resolve(dataset('853')); await atlas.ready;
  assert.equal(container.children[0].dataset.presentation, 'professional');
  atlas.setLocale('fi');
  assert.equal(atlas.getPresentation(), 'professional');
  assert.equal(container.children[0].children[0].children[1].children[1].attributes['aria-label'], 'Esitystapa');
  atlas.destroy();
});
