import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
import { validateStyleMin, type ExpressionSpecification, type LayerSpecification } from '@maplibre/maplibre-gl-style-spec';
import { test } from 'node:test';
import ts from 'typescript';
import { hasQualityIndex, normalizeMetric, qualityIndex, qualityIndexMetrics } from '../src/platform/engine.ts';
import { vectorScoreExpression } from '../src/platform/vector.ts';
import * as palette from '../src/platform/palette.ts';
import { livabilityHeatSurface } from '../src/platform/livability-heat.ts';
import * as atlasPresentation from '../src/platform/atlas-presentation.ts';
import * as elections from '../src/platform/elections.ts';
import { DOMAINS, normalizePlatformState, writePlatformState } from '../src/platform/state.ts';
import * as walking from '../src/platform/walking.ts';
import { categoryNames, displayName } from '../src/locales.ts';
import type { Place } from '../src/contracts.ts';
import type { MapPlatformInstance } from '../src/platform/index.ts';
import type { PlatformDataset } from '../src/platform/contracts.ts';
import { platformDatasetSchema, platformSearchIndexSchema } from '../src/platform/contracts.ts';
import { loadPlatformDataset, loadPlatformMunicipality } from '../src/platform/data.ts';
import type { PlatformState } from '../src/platform/state.ts';

class Element {
  tagName: string;
  className = '';
  children: Element[] = [];
  parent?: Element;
  ownerDocument?: { activeElement: Element; body: Element };
  dataset: Record<string, string> = {};
  attributes: Record<string, string> = {};
  style = {};
  classList = { toggle() {} };
  value = '';
  type = '';
  hidden = false;
  disabled = false;
  checked = false;
  open = false;
  clientWidth = 1000;
  clientHeight = 700;
  offsetLeft = 0;
  offsetTop = 50;
  offsetWidth = 100;
  offsetHeight = 100;
  private text = '';
  events: Record<string, ((event: unknown) => void)[]> = {};
  constructor(tag: string) { this.tagName = tag; }
  get textContent(): string { return this.text + this.children.map(child => child.textContent).join(''); }
  set textContent(value: string) { this.text = value; this.children = []; }
  getBoundingClientRect() { return { width: this.offsetWidth }; }
  append(...children: Element[]) { for (const child of children) { child.remove(); child.parent = this; this.children.push(child); } }
  replaceChildren(...children: Element[]) {
    if (this.ownerDocument && this.children.some(child => child.contains(this.ownerDocument!.activeElement))) this.ownerDocument.activeElement = this.ownerDocument.body;
    this.text = ''; this.children = []; this.append(...children);
  }
  setAttribute(name: string, value: string) { this.attributes[name] = value; }
  addEventListener(name: string, callback: (event: unknown) => void) { (this.events[name] ??= []).push(callback); }
  dispatch(name: string, fields: Record<string, unknown> = {}) { for (const callback of this.events[name] ?? []) callback({ target: this, ...fields }); }
  contains(node: Element): boolean { return this === node || this.children.some(child => child.contains(node)); }
  focus() { if (this.ownerDocument) this.ownerDocument.activeElement = this; }
  showModal() { this.open = true; }
  close() { this.open = false; this.dispatch('close'); }
  querySelector(selector: string): Element | undefined {
    const focusKey = selector.match(/^\[data-focus-key="([^"]+)"\]$/)?.[1];
    return find(this, node => selector.startsWith('.') ? node.className.split(' ').includes(selector.slice(1)) : focusKey !== undefined && node.dataset.focusKey === focusKey);
  }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this); }
}
function find(root: Element, predicate: (node: Element) => boolean): Element | undefined {
  if (predicate(root)) return root;
  for (const child of root.children) { const match = find(child, predicate); if (match) return match; }
}
function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (error: Error) => void;
  const promise = new Promise<T>((a, b) => { resolve = a; reject = b; });
  return { promise, resolve, reject };
}
const tick = () => new Promise<void>(resolve => setImmediate(resolve));
async function waitFor(predicate: () => boolean, description: string) {
  const deadline = Date.now() + 2000;
  while (!predicate() && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 5));
  assert.ok(predicate(), description);
}
const categories = ['groceries', 'errands', 'health', 'community', 'food_drink', 'recreation'];
const municipalities = ['853', '049', '092', '091'].map(code => ({ code, names: { en: code }, coverage: 'walking_pilot', bounds: [22, 60, 23, 61] }));
const catalog = { municipalities, manifest: { regions: municipalities.map(m => ({ municipality_codes: [m.code] })) } };
function dataset(code: string) {
  return {
    catalog, municipalities,
    manifest: { kind: 'walking_pilot', release_id: `test:${code}`, pilot_codes: [code], limitations: [], attribution: [], artifacts: {} },
    cells: { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Polygon', coordinates: [[[22, 60], [22.01, 60], [22.01, 60.01], [22, 60]]] }, properties: { cell_id: `cell:${code}`, municipality_code: code, land_context: 'residential_mixed', score: 72 as number | null, category_scores: { groceries: .4 } } }] },
    details: {}, places: [] as Place[], context: { type: 'FeatureCollection', features: [] },
  };
}
type Data = ReturnType<typeof dataset>;
const fixture = () => JSON.parse(readFileSync('public/data/platform/platform.json', 'utf8'));
const walkingPanelCode = ts.transpileModule(readFileSync('src/platform/walking-panel.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const readinessCode = ts.transpileModule(readFileSync('src/platform/livability-readiness.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function harness(options: {
  initial?: Promise<Data>;
  platform?: Promise<ReturnType<typeof fixture>>;
  loadRegion?: (catalog: unknown, code: string, signal: AbortSignal) => Promise<Data>;
  platformEntry?: string;
  platformFetcher?: typeof fetch;
  initialState?: Partial<PlatformState>;
  mapFailure?: boolean;
  coarsePointer?: boolean;
  rasterCanvas?: boolean;
} = {}) {
  const maps: MockMap[] = [];
  class MockMap {
    sources = new Map<string, { data: unknown; specification: Record<string, unknown>; setData: (value: unknown) => void }>();
    layers = new Map<string, unknown>();
    layout = new Map<string, unknown>();
    paint = new Map<string, unknown>();
    events: Record<string, ((event: { point: { x: number; y: number } }) => void)[]> = {};
    layerOrder: string[] = [];
    renderedFeatures: { layer: { id: string }; properties: { id: string } }[] = [];
    mapCanvas = { style: { cursor: '' } };
    sourceUpdates = 0;
    cooperative = false;
    cooperativeGestures = { isEnabled: () => this.cooperative, enable: () => { this.cooperative = true; }, disable: () => { this.cooperative = false; } };
    zoom = 10;
    boundsFits = 0;
    fitZoom?: number;
    cameraEaseCalls = 0;
    cameraJumps: unknown[] = [];
    removed = false;
    constructor(config: { cooperativeGestures: boolean }) { maps.push(this); this.cooperative = config.cooperativeGestures; if (options.mapFailure) throw new Error('WebGL unavailable'); }
    once(name: string, callback: () => void) { if (name === 'load') setImmediate(callback); }
    on(name: string, callback: (event: { point: { x: number; y: number } }) => void) { (this.events[name] ??= []).push(callback); }
    emit(name: string, point = { x: 200, y: 200 }) { for (const callback of this.events[name] ?? []) callback({ point }); }
    getZoom() { return this.zoom; }
    resize() {}
    addControl() {}
    addSource(id: string, source: { data: unknown }) { const state = { data: source.data, specification: source, setData: (value: unknown) => { state.data = value; this.sourceUpdates++; } }; this.sources.set(id, state); }
    getSource(id: string) { return this.sources.get(id); }
    removeSource(id: string) { this.sources.delete(id); }
    removeLayer(id: string) { this.layers.delete(id); this.layerOrder = this.layerOrder.filter(layer => layer !== id); }
    addLayer(layer: { id: string }) { this.layers.set(layer.id, layer); this.layerOrder.push(layer.id); }
    getLayer(id: string) { return this.layers.get(id); }
    setPaintProperty(id: string, key: string, value: unknown) { this.paint.set(`${id}:${key}`, value); }
    setLayoutProperty(id: string, key: string, value: unknown) { this.layout.set(`${id}:${key}`, value); }
    moveLayer(id: string, before?: string) {
      this.layerOrder = this.layerOrder.filter(layer => layer !== id);
      const index = before ? this.layerOrder.indexOf(before) : this.layerOrder.length;
      this.layerOrder.splice(index, 0, id);
    }
    fitBounds(_bounds: unknown, fit: { maxZoom: number }) { this.boundsFits++; this.fitZoom = fit.maxZoom; }
    getContainer() { return { getBoundingClientRect: () => ({ width: 1000, height: 700 }) }; }
    getCanvas() { return this.mapCanvas; }
    isMoving() { return false; }
    project() { return { x: 300, y: 300 }; }
    easeTo() { this.cameraEaseCalls++; }
    jumpTo(camera: unknown) { this.cameraJumps.push(camera); }
    queryRenderedFeatures(_point: unknown, { layers }: { layers: string[] }) {
      return this.renderedFeatures.filter(feature => layers.includes(feature.layer.id)).sort((left, right) => this.layerOrder.indexOf(right.layer.id) - this.layerOrder.indexOf(left.layer.id));
    }
    remove() { this.removed = true; }
  }
  class MockMarker {
    private coordinates: [number, number] = [0, 0];
    private element: Element;
    constructor({ element }: { element: Element }) { this.element = element; }
    getElement() { return this.element; }
    getLngLat() { return this.coordinates; }
    setLngLat(coordinates: [number, number]) { this.coordinates = coordinates; return this; }
    addTo() { return this; }
    remove() {}
  }
  const container = new Element('div');
  const body = new Element('body');
  const documentEvents = new Map<string, (event: unknown) => void>();
  const pointer = { matches: !!options.coarsePointer, addEventListener() {}, removeEventListener() {} };
  const document = {
    body, activeElement: body,
    defaultView: options.coarsePointer ? { matchMedia: (query: string) => query === '(pointer: coarse)' ? pointer : undefined } : undefined,
    baseURI: 'https://test.invalid/',
    createElement: (tag: string): Element => {
      const element = Object.assign(new Element(tag), { ownerDocument: document });
      if (tag === 'canvas' && options.rasterCanvas) Object.assign(element, { getContext: () => ({
        createImageData: (width: number, height: number) => ({ data: new Uint8ClampedArray(width * height * 4) }),
        putImageData: (image: { data: Uint8ClampedArray }) => Object.assign(element, { pixels: image.data }),
      }) });
      return element;
    },
    createTextNode: (text: string) => { const node = new Element('#text'); node.textContent = text; return node; },
    addEventListener: (name: string, callback: (event: unknown) => void) => documentEvents.set(name, callback),
    removeEventListener: (name: string) => documentEvents.delete(name),
  };
  container.ownerDocument = document;
  const mod = { exports: {} as { mountMapPlatform: (options: unknown) => MapPlatformInstance } };
  const code = ts.transpileModule(readFileSync('src/platform/view.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: false } }).outputText;
  const exported: unknown[] = [];
  vm.runInNewContext(code, {
    exports: mod.exports, document, AbortController, URL, Intl, console, structuredClone, setTimeout, clearTimeout, fetch: options.platformFetcher ?? (() => {}),
    require(name: string) {
      if (name === 'maplibre-gl') return { Map: MockMap, Marker: MockMarker, NavigationControl: class {}, Point: class { x: number; y: number; constructor(x: number, y: number) { this.x = x; this.y = y; } } };
      if (name.endsWith('.css')) return {};
      if (name === '../contracts.ts') return { CATEGORIES: categories };
      if (name === '../data.ts') return { loadDataset: () => options.initial ?? Promise.resolve(dataset('853')), loadMunicipality: options.loadRegion ?? (async (_: unknown, code: string) => dataset(code)), loadDetailBlock: async () => {}, loadImageArtifact: async () => new Blob() };
      if (name === '../locales.ts') return { categoryNames, displayName };
      if (name === '../state.ts') return { normaliseSearch: (value: string) => value.toLowerCase() };
      if (name === '../atlas-art.ts') return { compassSvg: '' };
      if (name === '../map-theme.json') return { default: JSON.parse(readFileSync('src/map-theme.json', 'utf8')) };
      if (name === '../../config/livability-cities.json') return { default: JSON.parse(readFileSync('config/livability-cities.json', 'utf8')) };
      if (name === './data.ts') return options.platformFetcher ? { loadPlatformDataset, loadPlatformMunicipality, loadPlatformRowEvidence: async () => {} } : { loadPlatformDataset: () => options.platform ?? Promise.resolve(fixture()), loadPlatformMunicipality: async (data: unknown) => data, loadPlatformRowEvidence: async () => {} };
      if (name === './engine.ts') return { hasQualityIndex, normalizeMetric, qualityIndex, qualityIndexMetrics };
      if (name === './livability-readiness.ts') {
        const exports = {};
        vm.runInNewContext(readinessCode, { exports, document, Intl, require: () => ({ qualityIndex, qualityIndexMetrics }) });
        return exports;
      }
      if (name === './palette.ts') return palette;
      if (name === './livability-heat.ts') return { livabilityHeatSurface };
      if (name === './atlas-presentation.ts') return atlasPresentation;
      if (name === './elections.ts') return elections;
      if (name === './vector.ts') return { vectorScoreExpression, acquireVectorProtocol: () => ({ use() {}, destroy() {} }) };
      if (name === './state.ts') return { DOMAINS, normalizePlatformState, writePlatformState };
      if (name === './evidence.ts') return { downloadEvidence: (data: unknown, format: unknown) => exported.push({ data, format }) };
      if (name === './walking.ts') return walking;
      if (name === './walking-panel.ts') {
        const exports = {};
        vm.runInNewContext(walkingPanelCode, { exports, document, Intl, AbortController, require: (path: string) => {
          if (path.endsWith('.css')) return {};
          if (path === './walking.ts') return walking;
          if (path === '../contracts.ts') return { CATEGORIES: categories };
          if (path === '../locales.ts') return { categoryNames, displayName };
          throw new Error(`Unexpected walking import ${path}`);
        } });
        return exports;
      }
      throw new Error(`Unexpected platform import ${name}`);
    },
  });
  const instance = mod.exports.mountMapPlatform({ container, amenityManifestUrl: 'amenity.json', platformDataUrl: options.platformEntry ?? 'platform.json', locale: 'en', initialState: { municipalityCode: '853', presentation: 'playful', ...options.initialState } });
  return { instance, container, maps, document, documentEvents, exported };
}

test('real vector release switches cities and zooms on one renderer with bounded cache and text fallback', async () => {
  const requests: string[] = [];
  const fetcher = (async (input: string | URL | Request) => { const path = new URL(String(input)).pathname; requests.push(path); return new Response(readFileSync(join('public', path))); }) as typeof fetch;
  const { instance, maps, container } = harness({ platformEntry: 'https://test.invalid/data/platform-live/candidate.json', platformFetcher: fetcher, initialState: { domain: 'livability', municipalityCode: '853' } });
  await instance.ready;
  assert.equal(maps.length, 1);
  assert.equal(maps[0].getSource('mp-livability')?.specification.type, 'vector');
  for (const code of ['091', '297', '698', '853']) {
    instance.setState({ municipalityCode: code });
    await waitFor(() => (maps[0].getSource('mp-livability')?.specification.tiles as string[] | undefined)?.[0].includes(code === '091' ? 'helsinki' : code === '297' ? 'kuopio' : code === '698' ? 'rovaniemi' : 'turku') ?? false, `Loaded vector city ${code}`);
    for (const zoom of [13, 10]) { maps[0].zoom = zoom; maps[0].emit('zoomend'); await tick(); await tick(); }
  }
  assert.equal(maps.length, 1);
  assert.ok(!requests.some(path => /artifacts\/livability-/.test(path)));
  assert.match(container.textContent, /Mapped pedestrian junction density/);
  maps[0].emit('error'); assert.match(container.textContent, /Explore areas using the list/);
  assert.ok(find(container, node => node.className === 'mp-list')!.children.length > 0);
  instance.destroy(); assert.equal(maps[0].removed, true);
});

test('WebGL startup failure leaves real vector text rows and attribution usable', async () => {
  const fetcher = (async (input: string | URL | Request) => new Response(readFileSync(join('public', new URL(String(input)).pathname)))) as typeof fetch;
  const { instance, container } = harness({ platformEntry: 'https://test.invalid/data/platform-live/candidate.json', platformFetcher: fetcher, initialState: { domain: 'livability', municipalityCode: '853' }, mapFailure: true });
  await instance.ready;
  assert.match(container.textContent, /Explore areas using the list/);
  assert.match(container.textContent, /OpenStreetMap/);
  assert.ok(find(container, node => node.className === 'mp-list')!.children.length > 0);
  instance.destroy();
});

test('Professional heatmap falls back to measured scores and retains independent layer opacity', async () => {
  const base = dataset('853');
  const data = {
    ...base,
    manifestUrl: 'https://test.invalid/amenity.json',
    manifest: { ...base.manifest, artifacts: {} as Record<string, { url: string }>, surface_coordinates: [[22, 61], [23, 61], [23, 60], [22, 60]] },
  };
  data.cells.features.push({ ...data.cells.features[0], properties: { ...data.cells.features[0].properties, cell_id: 'water', land_context: 'water' } });
  const { instance, maps, container } = harness({ initial: Promise.resolve(data), initialState: { presentation: 'professional', overlays: ['atlas'] } });
  await instance.ready;
  const map = maps[0];
  const source = () => map.getSource('mp-score-heat')!.data as { features: { properties: { score: number } }[] };
  assert.deepEqual(Array.from(source().features, feature => feature.properties.score), [72], 'Only the measured cell contributes heat');
  assert.equal(map.layout.get('mp-score-heat:visibility'), 'visible');
  assert.equal(map.paint.get('mp-score-heat:heatmap-opacity'), .8);
  const heat = map.layers.get('mp-score-heat') as Extract<LayerSpecification, { type: 'heatmap' }>;
  const heatColor = map.paint.get('mp-score-heat:heatmap-color') as NonNullable<typeof heat.paint>['heatmap-color'];
  const heatIntensity = map.paint.get('mp-score-heat:heatmap-intensity') as NonNullable<typeof heat.paint>['heatmap-intensity'];
  assert.deepEqual(validateStyleMin({ version: 8, sources: { 'mp-score-heat': { type: 'geojson', data: { type: 'FeatureCollection', features: [] } } }, layers: [{ ...heat, paint: { ...heat.paint, 'heatmap-color': heatColor, 'heatmap-intensity': heatIntensity } }] }), []);
  assert.ok(Array.isArray(heatIntensity), 'Professional amenity intensity adapts to zoom');
  assert.ok(Array.isArray(heatColor));
  const legendGradient = find(container, node => node.className === 'mp-gradient')!.style as { background: string };
  for (const color of heatColor.slice(6).filter((value): value is string => typeof value === 'string')) {
    assert.ok(legendGradient.background.includes(color), `The legend includes ${color}`);
  }
  const slider = find(container, node => node.dataset.focusKey === 'opacity-amenity')!;
  slider.focus(); slider.value = '35'; slider.dispatch('input');
  assert.equal(map.paint.get('mp-score-heat:heatmap-opacity'), .35);
  assert.equal(map.paint.get('mp-atlas-fill:fill-opacity'), .28);
  assert.equal(container.ownerDocument!.activeElement, slider, 'Dragging opacity keeps the slider mounted and focused');
  instance.setState({ renderMode: 'cells' });
  assert.equal(map.layout.get('mp-score-heat:visibility'), 'none');
  assert.equal(map.paint.get('mp-amenity-fill:fill-opacity'), .35);
  const overlay = find(container, node => node.dataset.focusKey === 'overlay-atlas')!;
  overlay.checked = false; overlay.dispatch('change');
  assert.equal(map.layout.get('mp-atlas-fill:visibility'), 'none');
  assert.equal(map.layout.get('mp-amenity-fill:visibility'), 'visible');
  data.manifest.artifacts.surface_access = { url: 'surface.png' };
  instance.setState({ renderMode: 'heatmap' });
  await waitFor(() => map.layout.get('mp-heat:visibility') === 'visible', 'Professional uses the supplied smoothed score surface');
  assert.equal(map.paint.get('mp-heat:raster-opacity'), .35);
  assert.equal(map.layout.get('mp-score-heat:visibility'), 'none');
  const raster = map.getSource('mp-heat');
  instance.setPresentation('playful');
  assert.equal(map.getSource('mp-heat'), raster, 'Fun keeps the same supplied raster');
  assert.equal(map.layout.get('mp-heat:visibility'), 'visible');
  instance.destroy();
});

test('expanded map uses the same canvas and below-map legend with the sidebar initially closed', async () => {
  const { instance, maps, container, document } = harness({ initialState: { presentation: 'professional' } });
  await instance.ready;
  const findClass = (name: string) => find(container, node => node.className === name)!;
  const canvas = findClass('mp-map'), frame = findClass('mp-map-frame'), column = findClass('mp-map-column');
  const legend = findClass('mp-legend'), dialog = findClass('mp-expanded-map'), sidebar = findClass('mp-sidebar');
  const expand = findClass('mp-button mp-expand-map'), layout = findClass('mp-layout'), originalParent = layout.parent;
  assert.equal(canvas.parent, frame);
  assert.deepEqual(column.children, [frame, legend]);
  assert.equal(legend.attributes['aria-label'], 'Legend');
  expand.dispatch('click');
  assert.equal(dialog.open, true);
  assert.equal(layout.parent, dialog);
  assert.equal(sidebar.hidden, true);
  assert.deepEqual(column.children, [frame, legend]);
  const show = find(container, node => node.tagName === 'button' && node.textContent === 'Show sidebar')!;
  show.dispatch('click');
  assert.equal(sidebar.hidden, false);
  show.dispatch('click');
  assert.equal(sidebar.hidden, true);
  expand.dispatch('click');
  assert.equal(dialog.open, false);
  assert.equal(layout.parent, originalParent);
  assert.equal(sidebar.hidden, false);
  assert.equal(document.activeElement, expand);
  assert.equal(maps.length, 1);
  instance.destroy();
});

test('touch devices scroll past the embedded map and pan directly after expansion', async () => {
  const { instance, maps, container } = harness({ coarsePointer: true, initialState: { presentation: 'professional' } });
  await instance.ready;
  const expand = find(container, node => node.className === 'mp-button mp-expand-map')!;
  assert.equal(maps[0].cooperative, true);
  expand.dispatch('click');
  assert.equal(maps[0].cooperative, false);
  expand.dispatch('click');
  assert.equal(maps[0].cooperative, true);
  assert.equal(maps.length, 1);
  instance.destroy();
});

test('Livability heatmap paints a local score surface and keeps the selected cells inspectable', async () => {
  const { instance, maps, container } = harness({ rasterCanvas: true, initialState: { presentation: 'professional', domain: 'livability', renderMode: 'heatmap' } });
  await instance.ready;
  const map = maps[0];
  const surface = map.getSource('mp-livability-heat')?.specification;
  assert.equal(surface?.type, 'canvas');
  assert.equal(surface.animate, false);
  assert.equal(map.layout.get('mp-livability-heat:visibility'), 'visible');
  assert.equal(map.layout.get('mp-score-heat:visibility'), 'none');
  assert.equal(map.paint.get('mp-livability-fill:fill-opacity'), 0);
  assert.equal(map.layout.get('mp-livability-fill:visibility'), 'visible');
  const legend = find(container, node => node.className === 'mp-legend')!;
  assert.match(legend.textContent, /0 · Lower.*100 · Higher.*smoothed local values/);
  instance.setState({ layerOpacity: { livability: 0.4 } });
  assert.equal(map.getSource('mp-livability-heat')?.specification, surface);
  assert.equal(map.paint.get('mp-livability-heat:raster-opacity'), 0.4);
  instance.setState({ renderMode: 'cells' });
  assert.equal(map.getSource('mp-livability-heat'), undefined);
  assert.equal(map.paint.get('mp-livability-fill:fill-opacity'), 0.4);
  instance.destroy();
});

test('selecting an area keeps focused controls and the existing geometry sources', async () => {
  const { instance, maps, container } = harness({ initialState: { presentation: 'professional' } });
  await instance.ready;
  const map = maps[0], updates = map.sourceUpdates;
  const row = find(container, node => node.dataset.focusKey === 'area-result-0')!;
  const measure = find(container, node => node.dataset.focusKey === 'metric');
  row.focus();
  row.dispatch('click');
  assert.equal(instance.getState().featureId, 'cell:853');
  assert.equal(map.sourceUpdates, updates);
  assert.equal(row.attributes['aria-pressed'], 'true');
  assert.equal(container.ownerDocument!.activeElement, row);
  assert.equal(find(container, node => node.dataset.focusKey === 'metric'), measure);
  instance.setState({ metricId: 'groceries' });
  assert.ok(map.sourceUpdates > updates, 'Changing the actual measure refreshes its source');
  instance.destroy();
});

test('hover exposes overlapping layer values and selecting a map hit preserves the camera', async () => {
  const data = dataset('853');
  data.places.push({ id: 'shop', names: { en: 'Test grocer' }, coordinates: [22, 60], municipality_code: '853', category: 'groceries', source_id: 'test', public_access: 'yes', operational_status: 'synthetic' });
  const { instance, maps, container } = harness({ initial: Promise.resolve(data), initialState: { metricId: 'groceries', overlays: ['atlas'], showPlaces: true } });
  await instance.ready;
  const map = maps[0], viewportFits = map.boundsFits;
  map.renderedFeatures = [
    { layer: { id: 'mp-amenity-fill' }, properties: { id: 'cell:853' } },
    { layer: { id: 'mp-atlas-fill' }, properties: { id: 'atlas:20100' } },
    { layer: { id: 'mp-places' }, properties: { id: 'shop' } },
  ];
  map.emit('mousemove', { x: 220, y: 200 });
  const tooltip = find(container, node => node.className === 'mp-map-tooltip')!;
  assert.equal(tooltip.hidden, false);
  assert.match(tooltip.textContent, /Test grocer.*Groceries/);
  assert.match(tooltip.textContent, /cell:853.*Groceries · 40 \/ 100/);
  assert.match(tooltip.textContent, /20100 Turku centre.*Weighted quality index/);
  assert.equal((tooltip.style as { top?: string }).top, '262px', 'Hover position includes the in-flow toolbar');
  assert.equal(instance.getState().featureId, null, 'Hover does not set a selection');
  map.emit('click');
  assert.equal(instance.getState().featureId, 'shop', 'Points stack above area layers');
  assert.equal(instance.getState().metricId, 'groceries');
  assert.equal(map.boundsFits, viewportFits);
  assert.equal(map.cameraEaseCalls, 0);
  assert.equal(tooltip.hidden, true);
  instance.setState({ showPlaces: false });
  map.emit('click');
  assert.equal(instance.getState().featureId, 'cell:853');
  assert.equal(map.boundsFits, viewportFits);
  map.emit('mousemove'); map.emit('mouseout');
  await waitFor(() => tooltip.hidden, 'Hover closes after the pointer leaves the map and preview');
  instance.destroy();
});

test('layer order, legend coverage and pinned evidence agree with the map and export', async () => {
  const data = dataset('853');
  data.cells.features[0].properties.score = 0;
  data.cells.features.push({ ...data.cells.features[0], properties: { ...data.cells.features[0].properties, cell_id: 'unsampled', land_context: 'water', score: null } });
  const { instance, maps, container, documentEvents, exported } = harness({ initial: Promise.resolve(data), initialState: { presentation: 'professional', renderMode: 'cells', overlays: ['atlas'] } });
  await instance.ready;
  const map = maps[0];
  const byKey = (key: string) => find(container, node => node.dataset.focusKey === key)!;
  const legend = find(container, node => node.className === 'mp-legend')!;
  assert.match(legend.textContent, /Not measured.*Measured zero/);
  byKey('order-atlas--1').dispatch('click');
  assert.ok(map.layerOrder.indexOf('mp-atlas-fill') > map.layerOrder.indexOf('mp-amenity-fill'));
  byKey('opacity-amenity').value = '0'; byKey('opacity-amenity').dispatch('input');
  assert.equal(map.layout.get('mp-amenity-fill:visibility'), 'none');
  assert.doesNotMatch(legend.textContent, /Not measured/);
  byKey('opacity-amenity').value = '60'; byKey('opacity-amenity').dispatch('input');
  map.renderedFeatures = [{ layer: { id: 'mp-amenity-fill' }, properties: { id: 'cell:853' } }];
  map.emit('mousemove');
  const tooltip = find(container, node => node.className === 'mp-map-tooltip')!;
  assert.match(tooltip.textContent, /0 \/ 100/);
  let handled = false;
  documentEvents.get('keydown')?.({ key: 'Escape', preventDefault() { handled = true; } });
  assert.equal(handled, true); assert.equal(tooltip.hidden, true);
  map.emit('mousemove'); assert.equal(tooltip.hidden, true, 'Dismissal persists while on the same area');
  map.emit('click'); byKey('pin-evidence').dispatch('click');
  assert.equal(instance.getState().pin?.id, 'cell:853');
  instance.setState({ domain: 'atlas' });
  const inspector = find(container, node => node.className === 'mp-inspector')!;
  assert.match(inspector.textContent, /Pinned evidence.*cell:853.*0 \/ 100/);
  byKey('geojson-pin').dispatch('click');
  const result = exported[0] as { format: string; data: { value: number; coverage: string; release_id: string; geometry: { type: string } } };
  assert.equal(result.format, 'geojson'); assert.equal(result.data.value, 0);
  assert.equal(result.data.coverage, 'observed'); assert.equal(result.data.release_id, 'test:853'); assert.equal(result.data.geometry.type, 'Polygon');
  byKey('zoom-pin').dispatch('click'); assert.equal(map.fitZoom, 14);
  instance.destroy();
});

test('a map click exposes distinct overlapping amenities in one inspector', async () => {
  const data = dataset('853');
  for (const name of ['Alpha', 'Beta']) data.places.push({ id: name, names: { en: name }, coordinates: [22, 60], municipality_code: '853', category: 'groceries', source_id: 'test', public_access: 'yes', operational_status: 'synthetic' });
  const { instance, maps, container } = harness({ initial: Promise.resolve(data), initialState: { showPlaces: true } });
  await instance.ready;
  const map = maps[0], viewportFits = map.boundsFits;
  map.renderedFeatures = ['Alpha', 'Beta', 'Beta'].map(id => ({ layer: { id: 'mp-places' }, properties: { id } }));
  map.emit('click');
  assert.equal(instance.getState().featureId, 'Alpha');
  const second = find(container, node => node.dataset.focusKey === 'inspect-hit-1')!;
  assert.match(second.textContent, /Beta/);
  assert.equal(find(container, node => node.dataset.focusKey === 'inspect-hit-2'), undefined);
  second.dispatch('click'); assert.equal(instance.getState().featureId, 'Beta');
  assert.equal(map.boundsFits, viewportFits);
  instance.destroy();
});

test('explicit shared camera wins across a municipality load and malformed camera never jumps', async () => {
  const { instance, maps } = harness(); await instance.ready;
  const map = maps[0], originalFits = map.boundsFits;
  const camera: [number, number, number, number, number] = [24.85, 60.2, 10, 25, 8];
  instance.setState({ municipalityCode: '049', featureId: 'cell:049', camera });
  await waitFor(() => (map.getSource('mp-amenity')?.data as { features: unknown[] }).features.length > 0, 'Municipality geometry loaded');
  assert.equal(map.boundsFits, originalFits); assert.equal(map.cameraJumps.length, 1);
  instance.setState({ camera: [999, 999, 12, 0, 0] });
  assert.equal(map.cameraJumps.length, 1);
  assert.deepEqual(Array.from(instance.getState().camera ?? []), camera);
  instance.destroy();
});

test('scroll zoom starts enabled and the toggle changes it on the same map', async () => {
  const { instance, maps, container } = harness();
  await instance.ready;
  const map = maps[0], toggle = find(container, node => node.parent?.className === 'mp-wheel' && node.type === 'checkbox')!;
  assert.equal(map.cooperative, false);
  assert.equal(instance.getState().scrollZoom, true);
  toggle.checked = false; toggle.dispatch('change');
  assert.equal(map.cooperative, true);
  toggle.checked = true; toggle.dispatch('change');
  assert.equal(instance.getState().scrollZoom, true);
  assert.equal(map.cooperative, false);
  toggle.checked = false; toggle.dispatch('change');
  assert.equal(map.cooperative, true);
  assert.equal(maps.length, 1);
  instance.destroy();
});

test('complete vector fill colours validate for observed and unavailable metrics in both presentations', async () => {
  const fetcher = (async (input: string | URL | Request) => new Response(readFileSync(join('public', new URL(String(input)).pathname)))) as typeof fetch;
  const data = await loadPlatformDataset('https://test.invalid/data/platform-live/candidate.json', undefined, fetcher, '853');
  const { instance, maps } = harness({ platformEntry: 'https://test.invalid/data/platform-live/candidate.json', platformFetcher: fetcher, initialState: { domain: 'livability', municipalityCode: '853' } });
  try {
    await instance.ready;
    for (const presentation of ['professional', 'playful'] as const) {
      instance.setPresentation(presentation);
      for (const metricId of [null, ...data.metrics.filter(m => m.domain === 'livability').map(m => m.id)]) {
        instance.setState({ metricId });
        const colour = maps[0].paint.get('mp-livability-fill:fill-color') as ExpressionSpecification;
        const errors = validateStyleMin({ version: 8, sources: { cells: { type: 'vector', tiles: ['https://test.invalid/{z}/{x}/{y}'] } }, layers: [{ id: 'cells', type: 'fill', source: 'cells', 'source-layer': 'livability', paint: { 'fill-color': colour } }] });
        assert.deepEqual(errors, [], `${presentation}/${metricId}: ${JSON.stringify(errors)}`);
      }
    }
  } finally { instance.destroy(); }
});

test('the shared runtime preserves one map across lenses, modes and locale changes', async () => {
  const { instance, maps } = harness();
  await instance.ready;
  instance.setState({ domain: 'atlas', featureId: 'atlas:20100' });
  instance.setPresentation('professional');
  instance.setState({ domain: 'livability', overlays: ['atlas'] });
  instance.setLocale('sv');
  instance.setPresentation('playful');
  assert.equal(maps.length, 1);
  assert.equal(maps[0].removed, false);
  assert.ok(maps[0].getSource('mp-amenity'));
  assert.ok(maps[0].getSource('mp-atlas'));
  assert.ok(maps[0].getSource('mp-livability'));
  assert.equal(maps[0].layout.get('mp-livability-fill:visibility'), 'visible');
  assert.equal(maps[0].layout.get('mp-atlas-fill:visibility'), 'visible');
  instance.destroy();
  assert.equal(maps[0].removed, true);
});

test('Atlas missing years and PO-box metrics remain no-data on the actual map source', async () => {
  const { instance, maps } = harness(); await instance.ready;
  instance.setState({ domain: 'atlas', municipalityCode: '091', year: 1990 });
  const source = () => maps[0].getSource('mp-atlas')?.data as { features: { properties: { id: string; score: number | null } }[] };
  assert.ok(source().features.length > 0);
  assert.ok(source().features.every(feature => feature.properties.score === null));
  instance.setState({ year: null });
  assert.equal(source().features.find(feature => feature.properties.id === 'atlas:00002')?.properties.score, null);
  assert.ok(source().features.some(feature => typeof feature.properties.score === 'number'));
  instance.destroy();
});

test('core-tier quality excludes enrichment, while selecting an unavailable enriched metric yields null', async () => {
  const { instance, maps } = harness(); await instance.ready;
  instance.setState({ domain: 'livability', municipalityCode: '179' });
  const source = () => maps[0].getSource('mp-livability')?.data as { features: { properties: { id: string; score: number | null } }[] };
  assert.equal(source().features.length, 3);
  assert.ok(source().features.every(feature => typeof feature.properties.score === 'number'));
  instance.setState({ metricId: 'vis_fr' });
  assert.ok(source().features.every(feature => feature.properties.score === null));
  instance.destroy();
});

test('weight sliders and historical years use the shared scoring engine without changing map identity', async () => {
  const { instance, maps, container } = harness(); await instance.ready;
  instance.setState({ domain: 'atlas', municipalityCode: '853' });
  const input = find(container, node => node.type === 'range' && node.parent?.textContent.startsWith('Median income') === true);
  assert.ok(input, 'Income weight control is present');
  input.value = '25'; input.dispatch('input');
  assert.equal(instance.getState().weights.atlas_income, .25);
  const data = fixture() as PlatformDataset;
  const feature = data.features.find(feature => feature.id === 'atlas:20100')!;
  const metrics = data.metrics.filter(metric => metric.domain === 'atlas');
  const source = () => maps[0].getSource('mp-atlas')?.data as { features: { properties: { id: string; score: number | null } }[] };
  assert.equal(source().features.find(feature => feature.properties.id === 'atlas:20100')?.properties.score, qualityIndex(feature.metrics, metrics, { atlas_income: .25 }));
  instance.setState({ year: 2020 });
  assert.equal(source().features.find(feature => feature.properties.id === 'atlas:20100')?.properties.score, qualityIndex(feature.years!['2020'], metrics, { atlas_income: .25 }));
  assert.equal(maps.length, 1);
  instance.destroy();
});

test('keyboard focus follows rebuilt lens and presentation controls', async () => {
  const { instance, container, document } = harness(); await instance.ready;
  const atlasTab = find(container, node => node.dataset.focusKey === 'domain-atlas'); assert.ok(atlasTab);
  atlasTab.focus(); atlasTab.dispatch('click');
  assert.equal(document.activeElement.dataset.focusKey, 'domain-atlas');
  assert.notEqual(document.activeElement, atlasTab);
  const professional = find(container, node => node.dataset.focusKey === 'mode-professional'); assert.ok(professional);
  professional.focus(); professional.dispatch('click');
  assert.equal(document.activeElement.dataset.focusKey, 'mode-professional');
  instance.destroy();
});

test('destroy before initial responses prevents any late map creation or DOM update', async () => {
  const initial = deferred<Data>(), platform = deferred<ReturnType<typeof fixture>>();
  const { instance, maps, container } = harness({ initial: initial.promise, platform: platform.promise });
  instance.destroy(); initial.resolve(dataset('853')); platform.resolve(fixture());
  await instance.ready; await tick();
  assert.equal(maps.length, 0);
  assert.equal(container.children.length, 0);
});

test('a regional response arriving after destroy cannot update removed map sources', async () => {
  const pending = deferred<Data>();
  const { instance, maps, container } = harness({ loadRegion: async () => pending.promise });
  await instance.ready;
  const context = maps[0].getSource('mp-context')!;
  const before = context.data;
  instance.setState({ municipalityCode: '049' }); instance.destroy();
  pending.resolve(dataset('049')); await tick();
  assert.equal(maps[0].removed, true);
  assert.equal(context.data, before);
  assert.equal(container.children.length, 0);
});

test('a newer startup municipality wins over an out-of-order regional response', async () => {
  const initial = deferred<Data>(), esp = deferred<Data>(), van = deferred<Data>();
  const requests: string[] = [];
  const { instance, maps } = harness({ initial: initial.promise, loadRegion: async (_, code) => { requests.push(code); return code === '049' ? esp.promise : van.promise; } });
  instance.setState({ municipalityCode: '049' });
  initial.resolve(dataset('853')); await tick(); await tick();
  assert.deepEqual(requests, ['049']);
  instance.setState({ municipalityCode: '092' });
  van.resolve(dataset('092')); await tick();
  esp.resolve(dataset('049')); await instance.ready; await tick();
  assert.equal(instance.getState().municipalityCode, '092');
  const source = maps[0].getSource('mp-amenity')?.data as { features: { properties: { id: string } }[] };
  assert.equal(source.features[0]?.properties.id, 'cell:092');
  assert.equal(maps.length, 1);
  instance.destroy();
});

test('ready waits for the latest startup municipality after an obsolete follow-up finishes', async () => {
  const initial = deferred<Data>(), esp = deferred<Data>(), van = deferred<Data>();
  const { instance } = harness({ initial: initial.promise, loadRegion: async (_, code) => code === '049' ? esp.promise : van.promise });
  let ready = false; void instance.ready.then(() => { ready = true; });
  instance.setState({ municipalityCode: '049' }); initial.resolve(dataset('853')); await tick(); await tick();
  instance.setState({ municipalityCode: '092' }); esp.resolve(dataset('049')); await tick(); await tick();
  assert.equal(ready, false, 'Latest startup region must finish before ready resolves');
  van.resolve(dataset('092')); await instance.ready;
  assert.equal(ready, true);
  instance.destroy();
});

test('regional success preserves an independently failed statistics load', async () => {
  const { instance, container } = harness({ platform: Promise.reject(new Error('Statistics unavailable')) });
  await instance.ready;
  instance.setState({ municipalityCode: '049' }); await tick();
  const status = find(container, node => node.className === 'mp-status'); assert.ok(status);
  assert.equal(status.hidden, false);
  assert.match(status.textContent, /could not be loaded/);
  instance.destroy();
});

test('returning to the loaded municipality cancels obsolete loading status', async () => {
  const pending = deferred<Data>();
  const { instance, container } = harness({ loadRegion: async () => pending.promise });
  await instance.ready;
  instance.setState({ municipalityCode: '049' });
  instance.setState({ municipalityCode: '853' });
  const status = find(container, node => node.className === 'mp-status');
  assert.ok(status);
  assert.equal(status.hidden, true, 'Returning to loaded data must end the abandoned request loading state');
  pending.resolve(dataset('049')); await tick();
  assert.equal(instance.getState().municipalityCode, '853');
  instance.destroy();
});

function observedRelease() {
  const sourceRoot = 'public/data/atlas';
  const pointer = JSON.parse(readFileSync(join(sourceRoot, 'current.json'), 'utf8'));
  const manifestPath = join(sourceRoot, pointer.manifest_url);
  const source = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const prefix = '/observed/releases/test-v1';
  const files = new Map<string, string>(), requests: string[] = [];
  const reference = (url: string, body: string, codes?: string[]) => ({ url, sha256: createHash('sha256').update(body).digest('hex'), bytes: Buffer.byteLength(body), ...(codes ? { municipality_codes: codes } : {}) });
  const atlasArtifacts = source.artifacts.map((artifact: { url: string; municipality_codes: string[] }) => {
    const body = readFileSync(join(dirname(manifestPath), artifact.url), 'utf8');
    const url = `atlas-${artifact.municipality_codes[0]}.json`; files.set(`${prefix}/${url}`, body);
    return reference(url, body, artifact.municipality_codes);
  });
  const search = readFileSync(join(dirname(manifestPath), source.search_index.url), 'utf8');
  files.set(`${prefix}/search-index.json`, search);
  // Use small subsets of the real H3 backbone to exercise both native resolutions.
  const h3 = (['r8', 'r9'] as const).map(resolution => {
    const data = platformDatasetSchema.parse(JSON.parse(readFileSync(`public/data/livability/turku_${resolution}_0.json`, 'utf8')));
    return { ...data, features: data.features.slice(0, 2) };
  });
  const h3Artifacts = h3.map((payload, index) => {
    const body = JSON.stringify(payload), url = `turku-h3-${index}.json`; files.set(`${prefix}/${url}`, body);
    return { ...reference(url, body, ['853']), spatial_resolution: index === 0 ? 'h3_r8' : 'h3_r9' };
  });
  const index = platformSearchIndexSchema.parse(JSON.parse(search));
  const manifest = { schema_version: 1, kind: 'platform_release', release_id: 'observed-test-v1', generated_at: source.generated_at,
    search_index: reference('search-index.json', search),
    domains: [
      { domain: 'atlas', publication_state: 'development', feature_count: source.area_count, municipality_codes: index.municipalities!.map(row => row.code), limitations: [], artifacts: atlasArtifacts },
      { domain: 'livability', publication_state: 'development', feature_count: h3.reduce((count, payload) => count + payload.features.length, 0), municipality_codes: ['853'], limitations: ['Real population-grid geometry; indicators unavailable'], artifacts: h3Artifacts },
    ] };
  const body = JSON.stringify(manifest);
  files.set(`${prefix}/manifest.json`, body);
  const pin = reference('ignored', body);
  files.set('/observed/current.json', JSON.stringify({ schema_version: 1, manifest_url: 'releases/test-v1/manifest.json', sha256: pin.sha256, bytes: pin.bytes }));
  const fetcher = (async (input: string | URL | Request) => {
    const pathname = new URL(String(input)).pathname; requests.push(pathname);
    return new Response(files.get(pathname), { status: files.has(pathname) ? 200 : 404 });
  }) as typeof fetch;
  return { fetcher, requests, index, files, prefix, h3 };
}

test('official Atlas defaults to population with raw units and no inferred quality index', async () => {
  const release = observedRelease();
  const { instance, maps, container } = harness({ platformFetcher: release.fetcher, platformEntry: 'https://test.invalid/observed/current.json', initialState: { domain: 'atlas', municipalityCode: '091', featureId: 'atlas:00100', presentation: 'professional' } });
  await instance.ready;
  assert.equal(instance.getState().metricId, 'atlas_population');
  const details = find(container, node => node.className === 'mp-details')!;
  assert.match(details.textContent, /18,492 persons/);
  assert.doesNotMatch(details.textContent, /Synthetic demo/);
  assert.ok(!find(container, node => node.className === 'mp-weight'), 'Neutral census data must not become preference weights');
  const source = maps[0].getSource('mp-atlas')?.data as { features: { properties: { id: string; score: number | null } }[] };
  assert.equal(typeof source.features.find(feature => feature.properties.id === 'atlas:00100')?.properties.score, 'number');
  assert.ok(!release.requests.some(url => url.endsWith('atlas-853.json')), 'Startup loads only the chosen municipality');
  instance.destroy();
});

test('national Åbo/20100 search loads the selected municipal shard and reuses the pinned search index', async () => {
  const release = observedRelease();
  const { instance, container, maps } = harness({ platformFetcher: release.fetcher, platformEntry: 'https://test.invalid/observed/current.json', initialState: { domain: 'atlas', municipalityCode: '091' } });
  await instance.ready;
  const municipality = find(container, node => node.dataset.focusKey === 'municipality')!;
  assert.equal(municipality.children.length, 309);
  const search = find(container, node => node.type === 'search')!;
  search.value = 'Åbo'; search.dispatch('input');
  const hit = find(container, node => node.tagName === 'button' && node.className === 'mp-result' && node.textContent.startsWith('20100 '));
  assert.ok(hit, 'National bilingual search includes Turku from a Helsinki-only loaded shard');
  hit.dispatch('click');
  await waitFor(() => find(container, node => node.className === 'mp-details')!.textContent.includes('31,156 persons'), 'Selecting national search result loads its real observed area');
  assert.equal(instance.getState().municipalityCode, '853');
  assert.equal(instance.getState().featureId, 'atlas:20100');
  assert.equal(instance.getState().metricId, 'atlas_population');
  assert.match(find(container, node => node.className === 'mp-details')!.textContent, /31,156 persons/);
  assert.equal(release.requests.filter(url => url.endsWith('search-index.json')).length, 1);
  assert.equal(release.requests.filter(url => url.endsWith('atlas-853.json')).length, 1);
  const citySearch = find(container, node => node.dataset.focusKey === 'area-search')!;
  citySearch.value = 'Turku'; citySearch.dispatch('input');
  find(container, node => node.tagName === 'button' && node.className === 'mp-result' && node.textContent === 'Turku')!.dispatch('click');
  assert.equal(instance.getState().municipalityCode, '853');
  assert.equal(instance.getState().postalCode, undefined, 'Selecting the current municipality clears its selected postal area');
  assert.equal(instance.getState().featureId, null);
  instance.setState({ municipalityCode: '091' }); await waitFor(() => (maps[0].getSource('mp-atlas')?.data as {features:{id:string}[]}).features.some(feature => feature.id === 'atlas:00100'), 'Helsinki reload completes');
  instance.setState({ municipalityCode: '853' }); await waitFor(() => (maps[0].getSource('mp-atlas')?.data as {features:{id:string}[]}).features.some(feature => feature.id === 'atlas:20100'), 'Turku cache reload completes');
  assert.equal(release.requests.filter(url => url.endsWith('atlas-853.json')).length, 1, 'Returning to a municipality reuses verified cached observations');
  assert.equal(maps.length, 1);
  instance.destroy();
});

test('postal drill-down stays in the active view and retains the area across all three lenses', async () => {
  const release = observedRelease();
  const { instance, container } = harness({ platformFetcher: release.fetcher, platformEntry: 'https://test.invalid/observed/current.json', initialState: { domain: 'amenity', municipalityCode: '853' } });
  await instance.ready;
  find(container, node => node.dataset.focusKey === 'explore-postal')!.dispatch('click');
  const postal = find(container, node => node.tagName === 'button' && node.textContent.startsWith('20100 ·'))!;
  postal.dispatch('click');
  assert.equal(instance.getState().domain, 'amenity');
  assert.equal(instance.getState().postalCode, '20100');
  for (const domain of ['atlas', 'livability'] as const) {
    find(container, node => node.dataset.focusKey === `domain-${domain}`)!.dispatch('click');
    assert.equal(instance.getState().domain, domain);
    assert.equal(instance.getState().postalCode, '20100');
    assert.match(find(container, node => node.className === 'mp-area-profile')!.textContent, /20100/);
  }
  find(container, node => node.dataset.focusKey === 'explore-postal')!.dispatch('click');
  assert.equal(instance.getState().postalCode, undefined);
  assert.equal(instance.getState().municipalityCode, '853');
  instance.destroy();
});

test('Atlas polygons and real populated H3 cells retain their native geography at each zoom', async () => {
  const release = observedRelease();
  const { instance, maps, container } = harness({ platformFetcher: release.fetcher, platformEntry: 'https://test.invalid/observed/current.json', initialState: { domain: 'atlas', municipalityCode: '853', overlays: ['livability'] } });
  await instance.ready;
  const map = maps[0];
  const source = (domain: string) => map.getSource(`mp-${domain}`)?.data as { features: { id: string; geometry: unknown; properties: { score: number | null } }[] };
  const postalGeometry = source('atlas').features.find(feature => feature.id === 'atlas:20100')!.geometry;
  assert.equal(source('livability').features.length, 2);
  assert.ok(source('livability').features.every(feature => release.h3[0].features.some(original => original.id === feature.id)));
  assert.ok(source('livability').features.every(feature => feature.properties.score === null));
  const fitsBeforeZoom = map.boundsFits;
  map.zoom = 13; map.emit('zoomend');
  await waitFor(() => source('livability').features.some(feature => release.h3[1].features.some(original => original.id === feature.id)), 'Zoomed view loads native resolution9 artifacts');
  assert.equal(source('livability').features.length, 2);
  assert.ok(source('livability').features.every(feature => release.h3[1].features.some(original => original.id === feature.id)));
  assert.equal(JSON.stringify(source('atlas').features.find(feature => feature.id === 'atlas:20100')!.geometry), JSON.stringify(postalGeometry));
  assert.equal(map.layout.get('mp-atlas-fill:visibility'), 'visible');
  assert.equal(map.layout.get('mp-livability-fill:visibility'), 'visible');
  assert.equal(map.boundsFits, fitsBeforeZoom, 'Resolution-only loads preserve the user camera');
  const attribution = find(container, node => node.className === 'mp-attribution')!;
  assert.match(attribution.textContent, /National Land Survey of Finland/);
  assert.match(attribution.textContent, /2025/);
  assert.match(attribution.textContent, /CC BY 4.0/);
  instance.setState({ domain: 'livability', overlays: ['atlas'] });
  assert.ok(source('atlas').features.some(feature => typeof feature.properties.score === 'number'), 'Inactive neutral Atlas overlay retains population colour rather than an invented quality score');
  instance.setPresentation('professional');
  assert.match(attribution.textContent, /National Land Survey of Finland/);
  assert.equal(maps.length, 1);
  map.zoom = 10; map.emit('zoomend');
  await waitFor(() => source('livability').features.some(feature => release.h3[0].features.some(original => original.id === feature.id)), 'Zooming out restores resolution8');
  instance.setState({ featureId: source('livability').features[0].id });
  assert.equal(map.fitZoom, 11, 'Focusing an r8 area stays in its supported zoom range');
  instance.destroy();
});

test('a late resolution9 response cannot replace the visible resolution8 after zooming back', async () => {
  const release = observedRelease(), pending = deferred<Response>();
  let requested = false;
  const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
    if (new URL(String(input)).pathname.endsWith('turku-h3-1.json')) { requested = true; return pending.promise; }
    return release.fetcher(input, init);
  }) as typeof fetch;
  const { instance, maps, container } = harness({ platformFetcher: fetcher, platformEntry: 'https://test.invalid/observed/current.json', initialState: { domain: 'livability', municipalityCode: '853' } });
  await instance.ready;
  const map = maps[0];
  map.zoom = 13; map.emit('zoomend');
  await waitFor(() => requested, 'Resolution9 request starts');
  map.zoom = 10; map.emit('zoomend');
  pending.resolve(new Response(release.files.get(`${release.prefix}/turku-h3-1.json`)));
  await waitFor(() => find(container, node => node.className === 'mp-status')!.hidden, 'Obsolete resolution request settles');
  const source = map.getSource('mp-livability')!.data as { features: { id: string }[] };
  assert.equal(source.features.length, 2);
  assert.ok(source.features.every(feature => release.h3[0].features.some(original => original.id === feature.id)));
  instance.destroy();
});

test('all official postal search summaries match their polygon shard and 2026 municipal name', () => {
  const release = observedRelease();
  const byId = new Map(release.index.areas.map(area => [area.id, area]));
  const municipalities = new Set(release.index.municipalities!.map(row => row.code));
  let count = 0;
  for (const [path, body] of release.files) {
    if (!/\/atlas-\d{3}\.json$/.test(path)) continue;
    const data = platformDatasetSchema.parse(JSON.parse(body));
    for (const feature of data.features) {
      const summary = byId.get(feature.id); assert.ok(summary);
      assert.equal(summary.pno, feature.pno); assert.equal(summary.municipality_code, feature.municipality_code);
      assert.deepEqual(summary.names, feature.names); assert.ok(municipalities.has(feature.municipality_code)); count++;
      if (feature.pno === '00100' || feature.pno === '20100') {
        const positions = (value: unknown): number[][] => Array.isArray(value) && typeof value[0] === 'number' ? [value as number[]] : (value as unknown[]).flatMap(positions);
        const coordinates = positions(feature.geometry.coordinates);
        const bounds = feature.pno === '00100' ? [24.5, 60, 25.5, 60.5] : [21.9, 60.2, 22.7, 60.8];
        assert.ok(coordinates.every(([lon, lat]) => lon >= bounds[0] && lon <= bounds[2] && lat >= bounds[1] && lat <= bounds[3]), 'Projected postal geometry remains in its actual Helsinki/Turku location');
      }
    }
  }
  assert.equal(count, 3018); assert.equal(byId.size, 3018); assert.equal(municipalities.size, 308);
});

test('an officially suppressed Paavo income value stays null in the map and area evidence', async () => {
  const release = observedRelease();
  const payloads = [...release.files].filter(([path]) => /\/atlas-\d{3}\.json$/.test(path)).map(([, body]) => platformDatasetSchema.parse(JSON.parse(body)));
  const suppressed = payloads.flatMap(payload => payload.features).find(feature => feature.metrics.atlas_income === null)!;
  assert.ok(suppressed);
  const { instance, maps, container } = harness({ platformFetcher: release.fetcher, platformEntry: 'https://test.invalid/observed/current.json', initialState: { domain: 'atlas', municipalityCode: suppressed.municipality_code, featureId: suppressed.id, metricId: 'atlas_income' } });
  await instance.ready;
  const source = maps[0].getSource('mp-atlas')!.data as { features: { id: string; properties: { score: number | null } }[] };
  assert.equal(source.features.find(feature => feature.id === suppressed.id)?.properties.score, null);
  assert.equal(find(container, node => node.className === 'mp-atlas-active-value')!.textContent, 'No data');
  instance.destroy();
});

test('real Atlas remains usable while an independent amenity startup failure stays visible', async () => {
  const release = observedRelease();
  const { instance, maps, container } = harness({ initial: Promise.reject(new Error('Walking catalog unavailable')), platformFetcher: release.fetcher, platformEntry: 'https://test.invalid/observed/current.json', initialState: { domain: 'atlas', municipalityCode: '091', featureId: 'atlas:00100' } });
  await instance.ready;
  assert.equal(maps.length, 1);
  assert.match(find(container, node => node.className === 'mp-details')!.textContent, /18,492 persons/);
  const status = () => find(container, node => node.className === 'mp-status')!;
  assert.equal(status().hidden, false);
  assert.match(status().textContent, /could not be loaded/);
  const attribution = find(container, node => node.className === 'mp-attribution')!;
  assert.match(attribution.textContent, /Statistics Finland/);
  assert.match(attribution.textContent, /CC BY 4.0/);
  instance.setState({ municipalityCode: '853', featureId: 'atlas:20100' });
  await waitFor(() => find(container, node => node.className === 'mp-details')!.textContent.includes('31,156 persons'), 'Atlas city remains loadable while amenity data is missing');
  assert.equal(status().hidden, false, 'Successful Atlas load cannot erase an independent amenity failure');
  instance.setState({ domain: 'amenity' });
  assert.equal(status().hidden, false);
  instance.destroy();
});
