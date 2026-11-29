import * as maplibregl from 'maplibre-gl';
import { darkBasemap, lightBasemap, mapPixelRatio, scoreColors } from './palette.ts';
import type { ExpressionSpecification, GeoJSONSource, LngLat, Map as LibreMap, Point } from 'maplibre-gl';
import type { Dataset, Locale, Municipality } from '../contracts.ts';
import { loadMunicipality } from '../data.ts';
import { displayName } from '../locales.ts';
import { applyAtlasHistory } from './atlas-history.ts';
import {
  amenityComparisonMeasures, amenityComparisonValue, comparisonRange, comparisonScale, comparisonYears,
  matchingComparisonMeasures, platformComparisonMeasures, platformComparisonValue,
} from './comparison-data.ts';
import type { ComparisonMeasure, ComparisonRange } from './comparison-data.ts';
import type { PlatformMetric, PlatformVectorSource } from './contracts.ts';
import { loadPlatformMunicipality } from './data.ts';
import type { LoadedPlatformDataset, PlatformRow } from './data.ts';
import type { PlatformState } from './state.ts';
import { acquireVectorProtocol, vectorScoreExpression } from './vector.ts';
import './comparison.css';

const copy = {
  en: {
    title: 'Compare maps', close: 'Close comparison', reset: 'Reset both maps', left: 'Map A', right: 'Map B',
    help: 'Pan and zoom are linked. Each map moves by the same amount on screen from its own starting centre. Measure choices share a unit.',
    municipality: 'Municipality', measure: 'Measure', year: 'Year', latest: 'Latest available',
    shared: 'Shared colour scale', noData: 'No data', noMeasure: 'No measure in this unit', noAreas: 'No comparable values for this selection.',
    loading: 'Loading map data…', loadError: 'This municipality could not be loaded.', retry: 'Retry',
    loadingHistory: 'Loading available years…', historyError: 'Historical years could not be loaded.',
    choose: 'Select an area on the map to see its value.', mapError: 'The map is unavailable. Area values are still listed below.',
    mapLabel: 'Pan with the arrow keys. Zoom with plus and minus.', overall: 'Overall access', quality: 'Weighted quality index',
    values: 'Area values', more: 'Show more areas', fixture: 'Synthetic demonstration data', provisional: 'Provisional walking estimates',
    grid: 'Livability uses resolution 8 H3 cells on both maps.', sources: 'Sources', zoomIn: 'Zoom in', zoomOut: 'Zoom out',
  },
  fi: {
    title: 'Vertaile karttoja', close: 'Sulje vertailu', reset: 'Palauta molempien karttojen näkymä', left: 'Kartta A', right: 'Kartta B',
    help: 'Siirto ja zoomaus on linkitetty. Kumpikin kartta siirtyy näytöllä saman verran omasta lähtökohdastaan. Mittareilla on sama yksikkö.',
    municipality: 'Kunta', measure: 'Mittari', year: 'Vuosi', latest: 'Uusin saatavilla',
    shared: 'Yhteinen väriasteikko', noData: 'Ei tietoa', noMeasure: 'Ei mittaria tässä yksikössä', noAreas: 'Valinnalle ei ole vertailukelpoisia arvoja.',
    loading: 'Ladataan karttatietoja…', loadError: 'Kunnan tietoja ei voitu ladata.', retry: 'Yritä uudelleen',
    loadingHistory: 'Ladataan saatavilla olevia vuosia…', historyError: 'Aiempien vuosien tietoja ei voitu ladata.',
    choose: 'Valitse kartalta alue nähdäksesi sen arvon.', mapError: 'Kartta ei ole käytettävissä. Alueiden arvot näkyvät alla olevassa luettelossa.',
    mapLabel: 'Siirrä karttaa nuolinäppäimillä. Zoomaa plus- ja miinusnäppäimillä.', overall: 'Kokonaissaavutettavuus', quality: 'Painotettu laatuindeksi',
    values: 'Alueiden arvot', more: 'Näytä lisää alueita', fixture: 'Synteettinen esimerkkiaineisto', provisional: 'Alustavia kävelysaavutettavuuden arvioita',
    grid: 'Asuttavuuskartoissa käytetään H3-tarkkuustason 8 ruutuja.', sources: 'Lähteet', zoomIn: 'Lähennä', zoomOut: 'Loitonna',
  },
  sv: {
    title: 'Jämför kartor', close: 'Stäng jämförelsen', reset: 'Återställ båda kartorna', left: 'Karta A', right: 'Karta B',
    help: 'Flytt och zoom är länkade. Varje karta flyttas lika långt på skärmen från sitt eget utgångsläge. Måtten har samma enhet.',
    municipality: 'Kommun', measure: 'Mått', year: 'År', latest: 'Senast tillgängliga',
    shared: 'Gemensam färgskala', noData: 'Uppgift saknas', noMeasure: 'Inget mått med den här enheten', noAreas: 'Det finns inga jämförbara värden för urvalet.',
    loading: 'Laddar kartdata…', loadError: 'Kommunens data kunde inte laddas.', retry: 'Försök igen',
    loadingHistory: 'Laddar tillgängliga år…', historyError: 'Tidigare år kunde inte laddas.',
    choose: 'Välj ett område på kartan för att se dess värde.', mapError: 'Kartan är otillgänglig. Områdenas värden finns fortfarande i listan nedan.',
    mapLabel: 'Flytta kartan med piltangenterna. Zooma med plus och minus.', overall: 'Samlad tillgänglighet', quality: 'Viktat kvalitetsindex',
    values: 'Områdenas värden', more: 'Visa fler områden', fixture: 'Syntetiska exempeldata', provisional: 'Preliminära uppskattningar av gångtillgänglighet',
    grid: 'Livskvalitet visas med H3-rutor på upplösningsnivå 8 på båda kartorna.', sources: 'Källor', zoomIn: 'Zooma in', zoomOut: 'Zooma ut',
  },
} as const;

type MunicipalityName = Pick<Municipality, 'code' | 'names'>;
export type ComparisonSnapshot = {
  state: PlatformState;
  locale: Locale;
  amenity: Dataset | null;
  platform: LoadedPlatformDataset | null;
  municipalities: MunicipalityName[];
  fetcher: typeof fetch;
  dark?: boolean;
  hydrateAtlas?: (rows: PlatformRow[]) => Promise<void>;
};

type Bounds = [number, number, number, number];
type AreaGeometry = GeoJSON.Polygon | GeoJSON.MultiPolygon;
type AmenityCell = Dataset['cells']['features'][number];
type Area = { id: string; name: string; value: number | null; geometry?: AreaGeometry };
type LoadedPane = {
  bounds?: Bounds;
  context?: Dataset['context'];
  amenity?: Dataset;
  cells: AmenityCell[];
  rows: PlatformRow[];
  metrics: PlatformMetric[];
  vector?: PlatformVectorSource;
  notice?: 'fixture' | 'provisional';
};
type Pane = ReturnType<typeof makePane>;

const emptyCollection = (): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: [] });
const areaLayer = 'comparison-areas';
const contextSource = 'comparison-context';
const areaSource = 'comparison-data';
const resolution = 'h3_r8';
const listingStep = 20;
let comparisonId = 0;

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag); node.className = className; node.textContent = text; return node;
}

function button(className = 'mp-button') {
  const node = element('button', className); node.type = 'button'; return node;
}

function field() {
  const label = element('label', 'mp-label'), caption = element('span'), select = element('select', 'mp-input');
  label.append(caption, select); return { label, caption, select };
}

function makePane() {
  const section = element('section', 'mp-comparison-pane'), title = element('h3');
  const fields = element('div', 'mp-comparison-fields'), municipality = field(), measure = field(), year = field();
  fields.append(municipality.label, measure.label, year.label);
  const canvas = element('div', 'mp-comparison-map'), notice = element('p', 'mp-muted'), status = element('p', 'mp-muted'),
    result = element('p', 'mp-comparison-result'), retry = button('mp-button mp-comparison-retry');
  status.setAttribute('role', 'status'); result.setAttribute('role', 'status');
  const listing = element('details', 'mp-comparison-values'), summary = element('summary'), values = element('ul'), more = button();
  listing.append(summary, values, more);
  section.append(title, fields, canvas, notice, status, retry, result, listing);
  return {
    section, title, municipality, measure, year, canvas, notice, status, result, retry, listing, summary, values, more,
    code: '', metricId: '', selectedYear: null as number | null, data: undefined as LoadedPane | undefined,
    selection: undefined as ComparisonMeasure | undefined, range: null as ComparisonRange | null,
    areas: [] as Area[], hit: undefined as Area | undefined, lookup: new Map<string, Area>(), limit: listingStep,
    map: undefined as LibreMap | undefined, mapReady: false, anchor: undefined as LngLat | undefined,
    renderedContext: undefined as Dataset['context'] | undefined,
    protocol: undefined as ReturnType<typeof acquireVectorProtocol> | undefined, vectorUrl: '',
    error: false, mapError: false, historyLoading: false, historyError: false, request: 0,
  };
}

function updateOptions(select: HTMLSelectElement, rows: { id: string; label: string }[], selected: string | undefined, placeholder: string) {
  const options = rows.length ? rows : [{ id: '', label: placeholder }];
  if (select.options.length !== options.length || options.some((row, i) => select.options[i].value !== row.id || select.options[i].textContent !== row.label)) {
    select.replaceChildren(...options.map(row => {
      const option = element('option', '', row.label); option.value = row.id; return option;
    }));
  }
  select.value = selected ?? '';
  select.disabled = !rows.length;
}

function dataBounds(geometries: Iterable<AreaGeometry | undefined>): Bounds | undefined {
  let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
  for (const geometry of geometries) if (geometry) {
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    for (const rings of polygons) for (const [lng, lat] of rings[0] ?? []) {
      west = Math.min(west, lng); south = Math.min(south, lat); east = Math.max(east, lng); north = Math.max(north, lat);
    }
  }
  return east === -Infinity ? undefined : [west, south, east, north];
}

function relevantMunicipalities(snapshot: ComparisonSnapshot): MunicipalityName[] {
  const { state, amenity, platform, municipalities } = snapshot;
  const candidates = state.domain === 'amenity'
    ? amenity?.catalog?.manifest.regions.flatMap(region => region.municipality_codes) ?? amenity?.cells.features.map(cell => cell.properties.municipality_code)
    : platform?.domainCoverage?.[state.domain]?.municipality_codes ?? platform?.features.filter(row => row.domain === state.domain).map(row => row.municipality_code);
  const covered = new Set(candidates);
  const named = municipalities.filter(municipality => covered.delete(municipality.code));
  return [...named, ...[...covered].map(code => ({ code, names: { fi: code, en: code, sv: code } }))];
}

async function loadPane(snapshot: ComparisonSnapshot, code: string, signal: AbortSignal): Promise<LoadedPane> {
  const { state, amenity, platform, fetcher } = snapshot;
  let walking = amenity;
  if (state.domain === 'amenity' && walking?.catalog && !walking.manifest.pilot_codes?.includes(code)) {
    walking = await loadMunicipality(walking.catalog, code, signal, fetcher);
  }
  const context = walking && (!walking.catalog || walking.manifest.pilot_codes?.includes(code)) ? walking.context : undefined;
  const bounds = walking?.manifest.focus_bounds?.[code] ?? walking?.municipalities.find(municipality => municipality.code === code)?.bounds ?? undefined;
  if (state.domain === 'amenity' && walking) {
    const cells = walking.cells.features.filter(cell => cell.properties.municipality_code === code);
    const notice = walking.manifest.kind === 'fixture' ? 'fixture' : walking.manifest.kind === 'walking_pilot' ? 'provisional' : undefined;
    return { amenity: walking, cells, rows: [], metrics: [], context, bounds: bounds ?? dataBounds(cells.map(cell => cell.geometry)), notice };
  }
  if (state.domain === 'amenity' || !platform) return { cells: [], rows: [], metrics: [], bounds, context };
  const statistics = platform.catalog && (platform.loadedMunicipalityCode !== code || state.domain === 'livability' && platform.loadedResolution !== resolution)
    ? await loadPlatformMunicipality(platform, code, signal, fetcher, resolution, state.domain)
    : platform;
  const rows = statistics.features.filter(row => row.domain === state.domain && row.municipality_code === code &&
    (!row.spatial_resolution?.startsWith('h3_') || row.spatial_resolution === resolution));
  const metrics = statistics.metrics.filter(metric => metric.domain === state.domain);
  const vector = state.domain === 'livability' ? statistics.vectorSources?.find(source => source.municipality_code === code) : undefined;
  const notice = (statistics.domainCoverage?.[state.domain]?.publication_state ?? statistics.publication_state) === 'fixture' ? 'fixture' : undefined;
  return { rows, metrics, vector, context, cells: [], bounds: vector?.bounds ?? dataBounds(rows.map(row => row.geometry)) ?? bounds, notice };
}

function paintExpression(range: ComparisonRange | null, observed: ExpressionSpecification, value: ExpressionSpecification, missing: string): string | ExpressionSpecification {
  if (!range) return missing;
  const [min, max] = range;
  const color = min === max ? scoreColors[2] : ['interpolate', ['linear'], ['number', value, min], ...scoreColors.flatMap((stop, i) => [min + (max - min) * i / (scoreColors.length - 1), stop])];
  return ['case', observed, color, missing] as ExpressionSpecification;
}

/** Recenter in Web Mercator so an equal drag moves both panes by equal screen distances. */
function relativeCenter(center: LngLat, origin: LngLat, destination: LngLat) {
  const coordinate = maplibregl.MercatorCoordinate.fromLngLat(center);
  const start = maplibregl.MercatorCoordinate.fromLngLat(origin);
  const target = maplibregl.MercatorCoordinate.fromLngLat(destination);
  return new maplibregl.MercatorCoordinate(target.x + coordinate.x - start.x, target.y + coordinate.y - start.y).toLngLat();
}

export function mountMapComparison(root: HTMLElement, trigger: HTMLButtonElement, snapshot: ComparisonSnapshot) {
  let locale = snapshot.locale;
  let colors = snapshot.dark ? darkBasemap : lightBasemap;
  const t = () => copy[locale];
  const places = relevantMunicipalities(snapshot);
  const initial = places.find(municipality => municipality.code === snapshot.state.municipalityCode)?.code ?? places[0]?.code ?? '';
  const controller = new AbortController(), signal = controller.signal;
  const loads = new Map<string, Promise<LoadedPane>>(), history = new WeakMap<LoadedPane, Promise<void>>();
  let historyProvider: ReturnType<typeof import('../atlas-workspace/provider.ts')['createAtlasDataProvider']> | undefined;
  let syncing = false, scale: ComparisonRange | null = null, unit = '', disposed = false;

  const dialog = element('dialog', 'mp-comparison'), header = element('header', 'mp-comparison-head');
  const headingRow = element('div', 'mp-comparison-heading'), title = element('h2'), close = button(), description = element('p', 'mp-muted');
  const tools = element('div', 'mp-comparison-tools'), reset = button(), legend = element('div', 'mp-comparison-legend');
  const grid = element('div', 'mp-comparison-grid'), left = makePane(), right = makePane();
  const attribution = element('footer', 'mp-attribution');
  const panes = [left, right];
  title.id = `mp-comparison-title-${++comparisonId}`;
  dialog.setAttribute('aria-labelledby', title.id);
  headingRow.append(title, close); tools.append(legend, reset); header.append(headingRow, description);
  grid.append(left.section, right.section); dialog.append(header, tools, grid, attribution); root.append(dialog);
  close.autofocus = true;

  function format(value: number, valueUnit: string) {
    if (valueUnit === '%') return new Intl.NumberFormat(locale, { style: 'percent', maximumSignificantDigits: 7 }).format(value / 100);
    const number = new Intl.NumberFormat(locale, { maximumSignificantDigits: 7 }).format(value);
    return valueUnit === '/100' ? `${number}/100` : [number, valueUnit].filter(Boolean).join(' ');
  }

  function textValue(area: Area, pane: Pane) {
    return area.value === null ? t().noData : format(area.value, pane.selection?.unit ?? '');
  }

  function drawLegend() {
    const label = element('strong', '', t().shared);
    const noData = element('span', 'mp-comparison-empty'), swatch = element('span', 'mp-comparison-swatch');
    swatch.style.backgroundColor = colors.missing; swatch.setAttribute('aria-hidden', 'true');
    noData.append(swatch, t().noData);
    legend.replaceChildren(label);
    if (scale) {
      const gradient = element('span', 'mp-comparison-gradient'), ramp = element('span', 'mp-comparison-ramp');
      ramp.setAttribute('aria-hidden', 'true');
      const [min, max] = scale;
      ramp.style.background = min === max ? scoreColors[2] : `linear-gradient(90deg, ${scoreColors.join(', ')})`;
      gradient.append(element('span', '', format(min, unit)), ramp);
      if (min !== max) gradient.append(element('span', '', format(max, unit)));
      legend.append(gradient);
    }
    legend.append(noData);
  }

  function drawListing(pane: Pane) {
    pane.listing.hidden = !pane.areas.length;
    pane.summary.textContent = t().values;
    if (!pane.listing.open) return;
    pane.values.replaceChildren(...pane.areas.slice(0, pane.limit).map(area => element('li', '', `${area.name} · ${textValue(area, pane)}`)));
    pane.more.textContent = t().more; pane.more.hidden = pane.limit >= pane.areas.length;
  }

  function drawPaneStatus(pane: Pane) {
    const status = pane.error ? t().loadError : !pane.data ? t().loading : pane.historyError ? t().historyError :
      pane.historyLoading ? t().loadingHistory : pane.mapError ? t().mapError : !pane.range ? t().noAreas : '';
    pane.status.textContent = status; pane.status.hidden = !status;
    pane.retry.hidden = !pane.error && !pane.historyError;
    pane.notice.textContent = pane.data?.notice ? t()[pane.data.notice] : '';
    pane.notice.hidden = !pane.notice.textContent;
    pane.result.textContent = pane.hit ? `${pane.hit.name} · ${textValue(pane.hit, pane)}` : pane.range && !pane.mapError ? t().choose : '';
    pane.result.hidden = !pane.result.textContent;
    pane.canvas.hidden = pane.mapError;
  }

  function setMapData(pane: Pane) {
    const map = pane.map;
    if (!map || !pane.mapReady || pane.mapError) return;
    const vector = pane.data?.vector;
    if (pane.renderedContext !== pane.data?.context) {
      (map.getSource(contextSource) as GeoJSONSource).setData(pane.data?.context ?? emptyCollection());
      pane.renderedContext = pane.data?.context;
    }
    if ((vector?.url ?? '') !== pane.vectorUrl) {
      map.removeLayer(areaLayer); map.removeLayer('comparison-outline');
      if (pane.vectorUrl) map.removeSource('comparison-vector');
      pane.vectorUrl = vector?.url ?? '';
      if (vector) {
        pane.protocol ??= acquireVectorProtocol(maplibregl);
        pane.protocol.use(vector);
        map.addSource('comparison-vector', {
          type: 'vector', tiles: [`pmtiles://${vector.url}/{z}/{x}/{y}`], bounds: vector.bounds, minzoom: vector.minzoom, maxzoom: 11, promoteId: 'id',
        });
      } else pane.protocol?.use();
      const source = vector ? 'comparison-vector' : areaSource;
      const sourceLayer = vector ? { 'source-layer': vector.source_layer } : {};
      map.addLayer({ id: areaLayer, type: 'fill', source, ...sourceLayer, paint: { 'fill-color': colors.missing } });
      map.addLayer({ id: 'comparison-outline', type: 'line', source, ...sourceLayer, paint: { 'line-color': '#435965', 'line-width': .65, 'line-opacity': .7 } });
    }
    let observed: ExpressionSpecification = ['has', 'value'], value: ExpressionSpecification = ['get', 'value'];
    if (vector) {
      const measure = pane.selection;
      if (measure?.metric) {
        observed = ['has', measure.id]; value = ['get', measure.id];
      } else if (measure && pane.data) {
        value = vectorScoreExpression(pane.data.metrics, null, snapshot.state.weights, pane.data.rows[0]?.tier === 'core');
        observed = ['>=', value, 0];
      } else observed = ['literal', false];
    } else {
      (map.getSource(areaSource) as GeoJSONSource).setData({
        type: 'FeatureCollection', features: pane.areas.flatMap(area => area.geometry ? [{
          type: 'Feature' as const, geometry: area.geometry, properties: { id: area.id, ...(area.value !== null && { value: area.value }) },
        }] : []),
      });
    }
    map.setPaintProperty(areaLayer, 'fill-color', paintExpression(scale, observed, value, colors.missing));
  }

  function availableMeasures(pane: Pane) {
    if (!pane.data) return [];
    return pane.data.amenity ? amenityComparisonMeasures(locale, t().overall)
      : platformComparisonMeasures(pane.data.metrics, pane.data.rows, locale, t().quality);
  }

  function drawSelections() {
    const leftMeasures = availableMeasures(left);
    left.selection = leftMeasures.find(measure => measure.id === left.metricId) ?? leftMeasures[0];
    if (left.selection) left.metricId = left.selection.id;
    const rightMeasures = left.selection ? matchingComparisonMeasures(left.selection, availableMeasures(right)) : availableMeasures(right);
    right.selection = rightMeasures.find(measure => measure.id === right.metricId)
      ?? rightMeasures.find(measure => measure.id === left.metricId) ?? rightMeasures[0];
    if (right.selection) right.metricId = right.selection.id;
    updateOptions(left.measure.select, leftMeasures, left.selection?.id, t().noData);
    updateOptions(right.measure.select, rightMeasures, right.selection?.id, left.selection && right.data ? t().noMeasure : t().noData);

    const years = new Set(panes.flatMap(pane => comparisonYears(pane.data?.rows ?? [], pane.selection)));
    for (const pane of panes) {
      pane.year.label.hidden = snapshot.state.domain !== 'atlas';
      if (!pane.year.label.hidden) {
        const choices = new Set(years);
        if (pane.selectedYear !== null) choices.add(pane.selectedYear);
        const options = [{ id: '', label: t().latest }, ...[...choices].sort((a, b) => b - a).map(year => ({ id: String(year), label: String(year) }))];
        updateOptions(pane.year.select, options, pane.selectedYear?.toString() ?? '', t().latest);
        pane.year.select.disabled = options.length === 1;
      }
    }
  }

  function drawAttribution() {
    const links = new Map<string, string>();
    for (const pane of panes) {
      for (const source of pane.data?.amenity?.manifest.attribution ?? []) if (source.url) links.set(source.url, source.label);
      const metrics = pane.selection?.metric ? [pane.selection.metric] : pane.selection ? pane.data?.metrics ?? [] : [];
      for (const { source } of metrics) links.set(source.url, source.name);
    }
    attribution.replaceChildren(element('strong', '', t().sources));
    for (const [url, name] of links) if (/^https?:\/\//i.test(url)) {
      const anchor = element('a', '', name); anchor.href = url; anchor.target = '_blank'; anchor.rel = 'noopener noreferrer';
      attribution.append(anchor);
    }
    attribution.hidden = attribution.children.length === 1;
  }

  function render() {
    const gridCells = panes.some(pane => pane.data?.vector || pane.data?.rows.some(row => row.spatial_resolution === resolution));
    description.textContent = gridCells ? `${t().help} ${t().grid}` : t().help;
    drawSelections();
    for (const pane of panes) {
      const data = pane.data, selection = pane.selection;
      pane.areas = data?.amenity ? data.cells.map(cell => ({
        id: cell.properties.cell_id, geometry: cell.geometry, name: cell.properties.nearby_name ?? cell.properties.cell_id,
        value: selection ? amenityComparisonValue(cell, data.amenity!, selection.id) : null,
      })) : data?.rows.map(row => ({
        id: row.id, geometry: row.geometry, name: [row.pno, row.names[locale]].filter(Boolean).join(' '),
        value: platformComparisonValue(row, selection, pane.selectedYear, data.metrics, snapshot.state.weights),
      })) ?? [];
      pane.lookup = new Map(pane.areas.map(area => [area.id, area]));
      pane.hit = pane.hit && pane.lookup.get(pane.hit.id);
      pane.range = comparisonRange(pane.areas.map(area => area.value));
    }
    unit = left.selection?.unit ?? right.selection?.unit ?? '';
    scale = comparisonScale(left.range, right.range, unit);
    drawLegend(); drawAttribution();
    for (const pane of panes) { setMapData(pane); drawPaneStatus(pane); drawListing(pane); }
  }

  function recenter() {
    if (panes.some(pane => !pane.data && !pane.error)) return;
    const minZoom = panes.some(pane => pane.data?.vector) ? 8 : 3;
    const cameras = panes.map(pane => {
      const bounds = pane.data?.bounds;
      if (!pane.map || pane.mapError || !bounds) return;
      const [west, south, east, north] = bounds;
      return pane.map.cameraForBounds([[west, south], [east, north]], { padding: 20, maxZoom: 13 });
    });
    const zoom = Math.max(minZoom, Math.min(...cameras.map(camera => camera?.zoom ?? Infinity)));
    reset.disabled = !Number.isFinite(zoom);
    if (reset.disabled) return;
    syncing = true;
    try {
      for (const [i, pane] of panes.entries()) {
        const center = cameras[i]?.center;
        if (!pane.map || !center) continue;
        pane.map.setMinZoom(minZoom);
        pane.anchor = maplibregl.LngLat.convert(center);
        pane.map.jumpTo({ center, zoom });
      }
    } finally { syncing = false; }
  }

  function getData(code: string) {
    const active = loads.get(code);
    if (active) return active;
    const task = loadPane(snapshot, code, signal).catch(error => { if (loads.get(code) === task) loads.delete(code); throw error; });
    loads.set(code, task);
    while (loads.size > 4) loads.delete(loads.keys().next().value!);
    return task;
  }

  function loadHistory(data: LoadedPane) {
    const pin = snapshot.platform?.atlasWorkspace;
    if (!pin || snapshot.state.domain !== 'atlas' || !data.rows.some(row => row.pno && !row.years?.['2010'])) return;
    const existing = history.get(data);
    if (existing) return existing;
    const task = (async () => {
      if (snapshot.hydrateAtlas) {
        await snapshot.hydrateAtlas(data.rows);
        return;
      }
      historyProvider ??= import('../atlas-workspace/provider.ts').then(({ createAtlasDataProvider }) => createAtlasDataProvider({
        manifest: pin.manifest, expectedGeometryRelease: pin.geometry_release_id,
        fetch: (input, init) => snapshot.fetcher(input, { ...init, credentials: 'omit', signal: init?.signal ? AbortSignal.any([signal, init.signal]) : signal }),
      })).catch(error => { historyProvider = undefined; throw error; });
      const provider = await historyProvider;
      await Promise.all(data.rows.filter(row => row.pno && !row.years?.['2010']).map(async row => {
        const detail = await provider.getDetail(row.pno!);
        if (!signal.aborted) applyAtlasHistory(row, detail);
      }));
    })().catch(error => { history.delete(data); throw error; });
    history.set(data, task);
    return task;
  }

  async function selectMunicipality(pane: Pane, code: string) {
    const request = ++pane.request;
    pane.code = code; pane.data = pane.anchor = pane.hit = undefined; pane.error = false;
    pane.historyLoading = pane.historyError = false; pane.limit = listingStep;
    reset.disabled = true;
    if (!code) { pane.error = true; render(); return; }
    render();
    try {
      const data = await getData(code);
      if (signal.aborted || pane.request !== request) return;
      pane.data = data;
      const availableHistory = loadHistory(data);
      pane.historyLoading = !!availableHistory;
      render(); recenter();
      if (!availableHistory) return;
      try { await availableHistory; }
      catch { if (!signal.aborted && pane.request === request) pane.historyError = true; }
      finally {
        if (!signal.aborted && pane.request === request) { pane.historyLoading = false; render(); }
      }
    } catch {
      if (!signal.aborted && pane.request === request) { pane.error = true; render(); recenter(); }
    }
  }

  function connectMap(pane: Pane, other: Pane) {
    try {
      const map = new maplibregl.Map({
        container: pane.canvas, pixelRatio: mapPixelRatio(root.ownerDocument.defaultView), center: [24.8, 64], zoom: 4, minZoom: 3, maxZoom: 17, renderWorldCopies: false, attributionControl: false,
        cooperativeGestures: true, dragRotate: false, touchPitch: false, maxTileCacheSize: 32, maxTileCacheZoomLevels: 2,
        style: {
          version: 8, sources: {
            [contextSource]: { type: 'geojson', data: emptyCollection() }, [areaSource]: { type: 'geojson', data: emptyCollection() },
          }, layers: [
            { id: 'comparison-background', type: 'background', paint: { 'background-color': colors.water } },
            { id: 'comparison-land', type: 'fill', source: contextSource, filter: ['==', ['get', 'kind'], 'land'], paint: { 'fill-color': colors.land } },
            { id: 'comparison-roads', type: 'line', source: contextSource, filter: ['==', ['get', 'kind'], 'road'], paint: { 'line-color': colors.road, 'line-width': 1, 'line-opacity': .55 } },
            { id: areaLayer, type: 'fill', source: areaSource, paint: { 'fill-color': colors.missing } },
            { id: 'comparison-outline', type: 'line', source: areaSource, paint: { 'line-color': colors.outline, 'line-width': .65, 'line-opacity': .7 } },
          ],
        },
      });
      pane.map = map;
      map.touchZoomRotate.disableRotation();
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
      map.once('load', () => { if (!signal.aborted) { pane.mapReady = true; setMapData(pane); recenter(); } });
      map.on('error', () => { if (!signal.aborted) { pane.mapError = true; drawPaneStatus(pane); } });
      map.on('move', () => {
        if (syncing || !pane.anchor || !other.anchor || !other.map) return;
        syncing = true;
        try { other.map.jumpTo({ center: relativeCenter(map.getCenter(), pane.anchor, other.anchor), zoom: map.getZoom() }); }
        finally { syncing = false; }
      });
      const inspect = (point: Point) => {
        if (!map.getLayer(areaLayer)) return;
        const feature = map.queryRenderedFeatures(point, { layers: [areaLayer] })[0];
        const id = feature?.properties.id ?? feature?.id;
        pane.hit = typeof id === 'number' || typeof id === 'string' ? pane.lookup.get(String(id)) : undefined;
        drawPaneStatus(pane);
      };
      map.on('click', event => inspect(event.point));
    } catch { pane.mapError = true; drawPaneStatus(pane); }
  }

  function setLocale(next: Locale) {
    locale = next;
    title.textContent = t().title; close.textContent = t().close; reset.textContent = t().reset;
    const names = places.map(municipality => ({ id: municipality.code, label: displayName(municipality.names, locale) }))
      .sort((a, b) => a.label.localeCompare(b.label, locale));
    for (const [i, pane] of panes.entries()) {
      pane.title.textContent = i ? t().right : t().left;
      pane.map?.getCanvas().setAttribute('aria-label', `${pane.title.textContent}. ${t().mapLabel}`);
      for (const [direction, label] of [['in', t().zoomIn], ['out', t().zoomOut]]) {
        const control = pane.canvas.querySelector<HTMLElement>(`.maplibregl-ctrl-zoom-${direction}`);
        if (control) { control.title = label; control.setAttribute('aria-label', label); }
      }
      pane.retry.textContent = t().retry;
      pane.municipality.caption.textContent = t().municipality; pane.measure.caption.textContent = t().measure; pane.year.caption.textContent = t().year;
      updateOptions(pane.municipality.select, names, pane.code, t().noData);
    }
    render();
  }

  function destroy() {
    if (disposed) return;
    disposed = true; controller.abort();
    void historyProvider?.then(provider => provider.destroy(), () => undefined);
    for (const pane of panes) { pane.map?.remove(); pane.protocol?.destroy(); }
    loads.clear();
    dialog.remove();
  }

  reset.addEventListener('click', recenter);
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { destroy(); trigger.focus({ preventScroll: true }); }, { once: true });
  dialog.showModal();
  for (const [i, pane] of panes.entries()) {
    pane.title.id = `${title.id}-pane-${i + 1}`; pane.section.setAttribute('aria-labelledby', pane.title.id);
    pane.code = initial; pane.metricId = snapshot.state.metricId ?? '';
    pane.selectedYear = snapshot.state.year;
    pane.municipality.select.addEventListener('change', () => void selectMunicipality(pane, pane.municipality.select.value));
    pane.measure.select.addEventListener('change', () => { pane.metricId = pane.measure.select.value; pane.limit = listingStep; render(); });
    pane.year.select.addEventListener('change', () => { pane.selectedYear = pane.year.select.value ? Number(pane.year.select.value) : null; pane.limit = listingStep; render(); });
    pane.retry.addEventListener('click', () => void selectMunicipality(pane, pane.code));
    pane.listing.addEventListener('toggle', () => drawListing(pane));
    pane.more.addEventListener('click', () => { pane.limit += listingStep; drawListing(pane); if (pane.more.hidden) pane.summary.focus(); });
    connectMap(pane, i ? left : right);
  }
  setLocale(locale);
  for (const pane of panes) void selectMunicipality(pane, pane.code);
  return {
    setLocale,
    setDark(dark: boolean) {
      colors = dark ? darkBasemap : lightBasemap;
      for (const pane of panes) {
        if (!pane.mapReady || !pane.map) continue;
        pane.map.setPaintProperty('comparison-background', 'background-color', colors.water);
        pane.map.setPaintProperty('comparison-land', 'fill-color', colors.land);
        pane.map.setPaintProperty('comparison-roads', 'line-color', colors.road);
        pane.map.setPaintProperty('comparison-outline', 'line-color', colors.outline);
        setMapData(pane);
      }
      drawLegend();
    },
    destroy,
    get open() { return !disposed; },
  };
}
