import * as maplibregl from 'maplibre-gl';
import type { ExpressionSpecification, GeoJSONSource, ImageSource, Map as LibreMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import './style.css';
import type { Dataset, Locale } from '../contracts.ts';
import { CATEGORIES } from '../contracts.ts';
import { loadDataset, loadMunicipality, loadDetailBlock, loadImageArtifact } from '../data.ts';
import { categoryNames, displayName } from '../locales.ts';
import { normaliseSearch } from '../state.ts';
import { compassSvg, settlementSvg } from '../atlas-art.ts';
import mapTheme from '../map-theme.json' with { type: 'json' };
import { loadPlatformDataset, loadPlatformMunicipality, loadPlatformRowEvidence } from './data.ts';
import type { LoadedPlatformDataset, PlatformRow } from './data.ts';
import type { PlatformMetric } from './contracts.ts';
import { acquireVectorProtocol, vectorScoreExpression } from './vector.ts';
import { normalizeMetric, qualityIndex } from './engine.ts';
import { DOMAINS, normalizePlatformState } from './state.ts';
import type { MapDomain, PlatformState } from './state.ts';
import type { MapPlatformInstance, MapPlatformOptions } from './index.ts';

const copy = {
  en: { title: 'Finland, in perspective', intro: 'Explore everyday access, neighbourhood statistics and livability in one map.', amenity: 'Everyday access', atlas: 'Neighbourhood atlas', livability: 'Livability', professional: 'Professional', playful: 'Playful', municipality: 'Municipality', search: 'Find a municipality or postal area', layer: 'Map measure', quality: 'Weighted quality index', overlays: 'Combine layers', weights: 'Adjust priorities', balanced: 'Reset priorities', year: 'Year', latest: 'Latest available', details: 'Area evidence', choose: 'Choose an area on the map or in the list.', noData: 'No data', noAreas: 'No areas available for this selection.', fixture: 'Atlas and livability use synthetic demonstration data and approximate geometry. These values do not describe real neighbourhoods.', provisional: 'Amenity scores are provisional walking estimates.', loading: 'Loading map data…', error: 'Some map data could not be loaded. Available layers and the text list remain usable.', retry: 'Retry data loading', mapError: 'The map could not start. Explore areas using the list.', sources: 'Sources and methods', areas: 'Areas', more: 'Show more areas', tierCore: 'Core open data', tierFull: 'Street vision and nighttime indicators', confidence: 'Street-level photos', lowConfidence: 'Limited visual evidence', resolution: 'Layers retain their own spatial resolution. Postal areas and neighbourhood cells are not interchangeable.', score: 'Score', neutral: 'Context only', unavailable: 'This layer has no data in this municipality.', fixtureShort: 'Synthetic demo', legend: 'Lower · 0', legendHigh: 'Higher · 100', native: 'Coloured layers overlap; use the switches to inspect each footprint.', covered: 'Coverage', noYear: 'No data for the selected year', compare: 'Selected data', units: 'Value', disabled: 'Unavailable in core coverage' },
  fi: { title: 'Suomi, läheltä katsottuna', intro: 'Arjen palvelut, naapurustotilastot ja asuttavuus samalla kartalla.', amenity: 'Arjen palvelut', atlas: 'Naapurustoatlas', livability: 'Asuttavuus', professional: 'Ammattilaisnäkymä', playful: 'Leikkisä näkymä', municipality: 'Kunta', search: 'Hae kuntaa tai postinumeroaluetta', layer: 'Kartan mittari', quality: 'Painotettu laatuindeksi', overlays: 'Yhdistä karttatasoja', weights: 'Muuta painotuksia', balanced: 'Palauta painotukset', year: 'Vuosi', latest: 'Uusin saatavilla', details: 'Alueen tiedot', choose: 'Valitse alue kartalta tai luettelosta.', noData: 'Ei tietoa', noAreas: 'Valinnalle ei ole alueita.', fixture: 'Atlas ja asuttavuus käyttävät synteettistä esimerkkidataa ja likimääräisiä alueita. Arvot eivät kuvaa todellisia naapurustoja.', provisional: 'Palvelupisteet ovat alustavia kävelysaavutettavuuden arvioita.', loading: 'Ladataan karttatietoja…', error: 'Kaikkia tietoja ei voitu ladata. Käytettävissä olevat tasot ja luettelo toimivat.', retry: 'Yritä ladata uudelleen', mapError: 'Karttaa ei voitu käynnistää. Tutustu alueisiin luettelon avulla.', sources: 'Lähteet ja menetelmät', areas: 'Alueet', more: 'Näytä lisää alueita', tierCore: 'Avoin perusaineisto', tierFull: 'Katunäkymä- ja yövalaistusmittarit', confidence: 'Katukuvia', lowConfidence: 'Vähän kuvahavaintoja', resolution: 'Tasot säilyttävät oman aluetarkkuutensa. Postinumeroalueet ja ruudut eivät vastaa toisiaan.', score: 'Pisteet', neutral: 'Taustatieto', unavailable: 'Tälle tasolle ei ole tietoa tässä kunnassa.', fixtureShort: 'Synteettinen esimerkki', legend: 'Matala · 0', legendHigh: 'Korkea · 100', native: 'Värilliset tasot limittyvät; tarkastele niitä tasovalinnoilla.', covered: 'Kattavuus', noYear: 'Valitulta vuodelta ei ole tietoa', compare: 'Valitut tiedot', units: 'Arvo', disabled: 'Ei saatavilla perusaineistossa' },
  sv: { title: 'Finland, på nära håll', intro: 'Vardagsservice, områdesstatistik och livskvalitet på samma karta.', amenity: 'Vardagsservice', atlas: 'Grannskapsatlas', livability: 'Livskvalitet', professional: 'Professionell', playful: 'Lekfull', municipality: 'Kommun', search: 'Sök kommun eller postnummerområde', layer: 'Kartmått', quality: 'Viktat kvalitetsindex', overlays: 'Kombinera lager', weights: 'Justera prioriteringar', balanced: 'Återställ prioriteringar', year: 'År', latest: 'Senast tillgängliga', details: 'Områdesuppgifter', choose: 'Välj ett område på kartan eller i listan.', noData: 'Uppgift saknas', noAreas: 'Inga områden för detta urval.', fixture: 'Atlas och livskvalitet använder syntetiska exempeldata och ungefärlig geometri. Värdena beskriver inte verkliga områden.', provisional: 'Servicepoängen är preliminära uppskattningar av gångtillgänglighet.', loading: 'Laddar kartdata…', error: 'Alla data kunde inte laddas. Tillgängliga lager och listan fungerar.', retry: 'Försök ladda igen', mapError: 'Kartan kunde inte starta. Utforska områden i listan.', sources: 'Källor och metoder', areas: 'Områden', more: 'Visa fler områden', tierCore: 'Öppna basdata', tierFull: 'Gatubilder och nattljusindikatorer', confidence: 'Gatubilder', lowConfidence: 'Begränsat bildunderlag', resolution: 'Lagren behåller sin geografiska upplösning. Postnummerområden och rutor är olika enheter.', score: 'Poäng', neutral: 'Bakgrundsuppgift', unavailable: 'Detta lager saknar data i kommunen.', fixtureShort: 'Syntetiskt exempel', legend: 'Lägre · 0', legendHigh: 'Högre · 100', native: 'Färgade lager överlappar; granska varje område med lagerknapparna.', covered: 'Täckning', noYear: 'Data saknas för det valda året', compare: 'Valda data', units: 'Värde', disabled: 'Saknas i bastäckningen' },
} as const;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag); node.className = cls; node.textContent = text; return node;
}
const empty = (): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: [] });
const analyticalStops: (number | string)[] = [0, '#b35d54', 25, '#d9a57b', 50, '#e5e5d7', 75, '#69a6aa', 100, '#136a79'];

export function mountMapPlatform(options: MapPlatformOptions): MapPlatformInstance {
  const fetcher = options.fetch ?? fetch;
  let state = normalizePlatformState(options.initialState ?? {}), locale = options.locale;
  let platform: LoadedPlatformDataset | null = null, amenity: Dataset | null = null, map: LibreMap | null = null;
  let disposed = false, mapLoaded = false, dataError = false, platformDataFailed = false, amenityDataFailed = false, mapFailed = false;
  let initialLoading = true, regionLoading = false;
  let pendingRegion: Promise<void> | null = null, pendingRegionCode: string | null = null;
  let renderMode: 'heatmap' | 'cells' = 'heatmap', showPlaces = false;
  const mapMarkers: { marker: maplibregl.Marker; oasis: boolean }[] = [];
  let controller = new AbortController(), regionController = new AbortController(), listLimit = 100;
  let surfaceController = new AbortController(), surfaceKey = '', surfaceVisible = false;
  let settleMapReady: (() => void) | undefined;
  const surfaceUrls = new Map<string, string>();
  let selectedDetailError = false;
  let vectorUrl = '', vectorProtocol: ReturnType<typeof acquireVectorProtocol> | undefined;
  let atlasPanel: Awaited<ReturnType<typeof import('./atlas.ts')['mountPlatformAtlas']>> | undefined;
  let atlasPanelLoading = false, atlasPanelLocale = locale, atlasPanelPno: string | undefined;
  const atlasHistoryPending = new Set<string>();
  const atlasPanelAbort = new AbortController();
  const root = el('section', 'map-platform'); root.setAttribute('aria-label', 'Finland map platform');
  const heading = el('header', 'mp-heading'), tabs = el('nav', 'mp-tabs'), notice = el('p', 'mp-notice');
  const layout = el('div', 'mp-layout'), sidebar = el('aside', 'mp-sidebar'), controls = el('div'), details = el('section', 'mp-details'), list = el('div', 'mp-list');
  const mapColumn = el('div', 'mp-map-column'), canvas = el('div', 'mp-map'), status = el('p', 'mp-status'); status.setAttribute('role', 'status');
  const compass = el('span', 'mp-compass'); compass.innerHTML = compassSvg; compass.setAttribute('aria-hidden', 'true');
  const legend = el('div', 'mp-legend'), sources = el('details', 'mp-sources'), attribution = el('footer', 'mp-attribution');
  const live = el('span', 'mp-sr'); live.setAttribute('aria-live', 'polite');
  const atlasContainer = el('div', 'mp-atlas-workspace'); atlasContainer.hidden = true;
  mapColumn.append(canvas, compass, legend); sidebar.append(controls, details, list); layout.append(sidebar, mapColumn);
  root.append(heading, tabs, notice, status, layout, atlasContainer, attribution, sources, live); options.container.append(root);
  const t = () => copy[locale];
  const getState = (): PlatformState => structuredClone(state);
  const mapResolution = () => map && typeof map.getZoom === 'function' && map.getZoom() >= 12 ? 'h3_r9' as const : 'h3_r8' as const;
  function syncAtlasWorkspace() {
    atlasContainer.hidden = state.domain !== 'atlas' || !platform?.atlasWorkspace;
    if (atlasContainer.hidden) return;
    const pno = platform?.features.find(f => f.id === state.featureId)?.pno;
    if (atlasPanel) {
      if (atlasPanelLocale !== locale) { atlasPanel.setLocale(locale); atlasPanelLocale = locale; }
      if (pno && pno !== atlasPanelPno) { atlasPanelPno = pno; void atlasPanel.setSelection(pno).catch(() => { if (!disposed) { dataError = true; drawStatus(); } }); }
      const current = platform, key = platform?.loadedMunicipalityCode ?? '';
      if (current && current.features.some(f => f.domain === 'atlas' && !f.years?.['2010']) && !atlasHistoryPending.has(key)) {
        atlasHistoryPending.add(key);
        void atlasPanel.hydrateHistory(current.features).then(() => { if (!disposed && platform === current) draw(); }).catch(() => { if (!disposed && platform === current) { dataError = true; drawStatus(); } }).finally(() => atlasHistoryPending.delete(key));
      }
    } else if (!atlasPanelLoading && platform?.atlasWorkspace) {
      atlasPanelLoading = true;
      const pin = platform.atlasWorkspace, requestedLocale = locale;
      void import('./atlas.ts').then(({ mountPlatformAtlas }) => mountPlatformAtlas(atlasContainer, pin, requestedLocale, atlasPanelAbort.signal, setState, pno, fetcher)).then(panel => {
        if (disposed) { panel.destroy(); return; }
        atlasPanel = panel; atlasPanelPno = pno; atlasPanelLocale = requestedLocale; syncAtlasWorkspace();
      }).catch(() => { if (!disposed && !atlasPanelAbort.signal.aborted) { dataError = true; drawStatus(); } }).finally(() => { atlasPanelLoading = false; });
    }
  }
  function emit() { options.onStateChange?.(getState()); }
  function metrics(domain: MapDomain = state.domain): PlatformMetric[] { return platform?.metrics.filter(m => m.domain === domain) ?? []; }
  function isFixture(domain: MapDomain) { return domain !== 'amenity' && (platform?.domainCoverage?.[domain]?.publication_state ?? platform?.publication_state) === 'fixture'; }
  function chooseObservedMetric() {
    if (state.domain === 'amenity' || state.metricId || !platform) return;
    const available = metrics();
    if (!available.some(m => m.direction !== 'neutral' && m.default_weight > 0) && available.length) state.metricId = available[0].id;
  }
  function municipalities() {
    const rows = new Map((amenity?.municipalities ?? []).map(m => [m.code, { code: m.code, names: m.names }]));
    for (const m of platform?.searchIndex?.municipalities ?? []) rows.set(m.code, m);
    for (const domain of Object.values(platform?.domainCoverage ?? {})) for (const code of domain?.municipality_codes ?? []) if (!rows.has(code)) rows.set(code, { code, names: { fi: code, en: code, sv: code } });
    return [...rows.values()].sort((a, b) => displayName(a.names, locale).localeCompare(displayName(b.names, locale), locale));
  }
  function features(domain: MapDomain = state.domain): PlatformRow[] {
    return platform?.features.filter(f => f.domain === domain && (!state.municipalityCode || f.municipality_code === state.municipalityCode)) ?? [];
  }
  function values(feature: PlatformRow): Record<string, number | null> {
    return state.year === null || feature.domain !== 'atlas' ? feature.metrics : feature.years?.[String(state.year)] ?? {};
  }
  function score(feature: PlatformRow): number | null {
    const active = metrics(feature.domain).filter(m => feature.tier !== 'core' || !m.enriched_only);
    const metric = active.find(m => m.id === state.metricId);
    return metric ? normalizeMetric(values(feature)[metric.id] ?? null, metric.direction === 'neutral' ? { ...metric, direction: 'higher_is_better' } : metric) : state.metricId ? null : qualityIndex(values(feature), active, state.weights);
  }
  function amenityScore(feature: Dataset['cells']['features'][number]): number | null {
    if (['water', 'natural', 'countryside', 'non_residential', 'uncertain'].includes(feature.properties.land_context)) return null;
    if (!state.metricId) return feature.properties.score;
    const category = state.metricId as typeof CATEGORIES[number];
    const value = feature.properties.category_scores?.[category] ?? amenity?.details[feature.properties.cell_id]?.categories[category]?.score;
    return value === undefined ? null : value * 100;
  }
  function fitGeometry(geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon) {
    const coordinates = geometry.type === 'Polygon' ? geometry.coordinates.flat() : geometry.coordinates.flat(2);
    const lng = coordinates.map(p => p[0]), lat = coordinates.map(p => p[1]);
    if (coordinates.length) map?.fitBounds([[Math.min(...lng), Math.min(...lat)], [Math.max(...lng), Math.max(...lat)]], { padding: 50, maxZoom: 14, duration: 0 });
  }
  function fitSelection() {
    if (!mapLoaded) return;
    const place = state.domain === 'amenity' ? amenity?.places.find(p => p.id === state.featureId) : null;
    if (place) { map?.easeTo({ center: place.coordinates, zoom: 14, duration: 0 }); return; }
    const feature = features().find(f => f.id === state.featureId);
    const cell = state.domain === 'amenity' ? amenity?.cells.features.find(f => f.properties.cell_id === state.featureId) : null;
    if (feature?.geometry || cell) { fitGeometry((feature?.geometry ?? cell!.geometry)); return; }
    if (feature?.center) { map?.easeTo({ center: feature.center, zoom: feature.spatial_resolution === 'h3_r9' ? 14 : 11, duration: 0 }); return; }
    const vector = platform?.vectorSources?.find(v => v.municipality_code === state.municipalityCode);
    if (state.domain === 'livability' && vector) { const b = vector.bounds; map?.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 30, maxZoom: 12, duration: 0 }); return; }
    const bounds = amenity?.manifest.focus_bounds?.[state.municipalityCode ?? ''] ?? amenity?.municipalities.find(m => m.code === state.municipalityCode)?.bounds;
    if (bounds) map?.fitBounds([[bounds[0], bounds[1]], [bounds[2], bounds[3]]], { padding: 30, maxZoom: 12, duration: 0 });
    else if (features()[0]?.geometry) fitGeometry(features()[0].geometry!);
  }
  function paint(value: ExpressionSpecification = ['get', 'score']): ExpressionSpecification {
    const stops = state.presentation === 'playful' ? mapTheme.stops.flat() : analyticalStops;
    return ['case', ['<', ['coalesce', value, -1], 0], state.presentation === 'playful' ? '#777866' : '#a6adb8', ['interpolate', ['linear'], ['coalesce', value, 0], ...stops]] as ExpressionSpecification;
  }
  function syncVectorSource() {
    if (!map) return;
    const ref = state.domain === 'livability' || state.overlays.includes('livability') ? platform?.vectorSources?.find(v => v.municipality_code === state.municipalityCode) : undefined;
    if ((ref?.url ?? '') === vectorUrl) return;
    map.removeLayer('mp-livability-outline'); map.removeLayer('mp-livability-fill'); map.removeSource('mp-livability');
    if (ref && !vectorProtocol) vectorProtocol = acquireVectorProtocol(maplibregl);
    vectorProtocol?.use(ref); vectorUrl = ref?.url ?? '';
    map.addSource('mp-livability', ref ? { type: 'vector', tiles: [`pmtiles://${ref.url}/{z}/{x}/{y}`], minzoom: ref.minzoom, maxzoom: ref.maxzoom, bounds: ref.bounds, promoteId: 'id' } : { type: 'geojson', data: empty() });
    const sourceLayer = ref ? { 'source-layer': ref.source_layer } : {};
    map.addLayer({ id: 'mp-livability-fill', type: 'fill', source: 'mp-livability', ...sourceLayer, paint: { 'fill-color': paint(), 'fill-opacity': .8 } });
    map.addLayer({ id: 'mp-livability-outline', type: 'line', source: 'mp-livability', ...sourceLayer, paint: { 'line-color': '#159eaf', 'line-width': 1 } });
  }
  function updateMap() {
    if (!mapLoaded || !map) return;
    syncVectorSource();
    const playful = state.presentation === 'playful';
    map.setPaintProperty('mp-background', 'background-color', playful ? mapTheme.water : '#dce8ee');
    map.setPaintProperty('mp-land', 'fill-color', playful ? mapTheme.land : '#f0f3f4');
    map.setPaintProperty('mp-roads', 'line-color', playful ? mapTheme.road : '#9aabb4');
    const currentAmenity = amenity?.manifest.pilot_codes?.includes(state.municipalityCode ?? '') || !amenity?.catalog;
    const cells = amenity?.cells.features.filter(f => currentAmenity && (!state.municipalityCode || f.properties.municipality_code === state.municipalityCode)).map(f => ({ ...f, properties: { id: f.properties.cell_id, score: state.domain === 'amenity' ? amenityScore(f) : f.properties.score } })) ?? [];
    (map.getSource('mp-amenity') as GeoJSONSource).setData({ type: 'FeatureCollection', features: cells });
    (map.getSource('mp-place-data') as GeoJSONSource).setData({ type: 'FeatureCollection', features: amenity?.places.filter(p => currentAmenity && (!state.municipalityCode || p.municipality_code === state.municipalityCode) && (state.domain !== 'amenity' || !state.metricId || (p.categories ?? [p.category]).includes(state.metricId as typeof CATEGORIES[number]))).map(p => ({ type: 'Feature', geometry: { type: 'Point', coordinates: p.coordinates }, properties: { id: p.id } })) ?? [] });
    for (const domain of ['atlas', 'livability'] as const) {
      if (domain === 'livability' && vectorUrl) continue;
      const resolution = typeof map.getZoom === 'function' && map.getZoom() < 12 ? 'h3_r8' : 'h3_r9';
      const domainMetrics = metrics(domain);
      const contextMetric = domainMetrics.every(m => m.direction === 'neutral') ? domainMetrics[0] : undefined;
      const collection: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: features(domain).filter(f => f.geometry && (!f.spatial_resolution?.startsWith('h3_') || f.spatial_resolution === resolution)).map(f => ({ type: 'Feature', id: f.id, geometry: f.geometry!, properties: { id: f.id, score: domain === state.domain ? score(f) : contextMetric ? normalizeMetric(values(f)[contextMetric.id], { ...contextMetric, direction: 'higher_is_better' }) : qualityIndex(values(f), domainMetrics.filter(m => f.tier !== 'core' || !m.enriched_only), state.weights) } })) };
      (map.getSource(`mp-${domain}`) as GeoJSONSource).setData(collection);
    }
    for (const domain of DOMAINS) {
      const active = state.domain === domain, visible = active || domain === 'amenity' || state.overlays.includes(domain);
      map.setLayoutProperty(`mp-${domain}-fill`, 'visibility', visible ? 'visible' : 'none');
      map.setLayoutProperty(`mp-${domain}-outline`, 'visibility', visible ? 'visible' : 'none');
      map.setPaintProperty(`mp-${domain}-fill`, 'fill-color', paint(domain === 'livability' && vectorUrl ? vectorScoreExpression(metrics(domain), state.domain === domain ? state.metricId : null, state.weights, features(domain)[0]?.tier === 'core') : undefined));
      map.setPaintProperty(`mp-${domain}-fill`, 'fill-opacity', active ? domain === 'amenity' && surfaceVisible ? .01 : .8 : domain === 'amenity' ? .18 : .28);
      map.setPaintProperty(`mp-${domain}-outline`, 'line-color', domain === 'atlas' ? '#90568e' : domain === 'livability' ? '#159eaf' : playful ? '#f3dfb0' : '#465a6a');
      map.setPaintProperty(`mp-${domain}-outline`, 'line-width', ['case', ['==', ['get', 'id'], active ? state.featureId ?? '' : ''], 3, domain === 'amenity' ? .25 : 1.4]);
    }
    // Keep the active analytical layer above overlays without creating another map.
    map.moveLayer(`mp-${state.domain}-fill`); map.moveLayer(`mp-${state.domain}-outline`);
    map.setLayoutProperty('mp-places', 'visibility', state.domain === 'amenity' && (showPlaces || amenity?.manifest.kind === 'source_preview') ? 'visible' : 'none');
    for (const entry of mapMarkers) entry.marker.getElement().hidden = !currentAmenity || entry.oasis && (state.domain !== 'amenity' || !!state.metricId);
    void updateSurface();
  }
  function syncMapDecorations() {
    for (const entry of mapMarkers) entry.marker.remove(); mapMarkers.length = 0;
    if (!map || !amenity) return;
    for (const f of amenity.context.features) {
      if (f.geometry.type !== 'Point' || f.properties.kind !== 'label') continue;
      const label = el('span', 'mp-locality', displayName(f.properties.names as Partial<Record<Locale, string>>, locale));
      mapMarkers.push({ marker: new maplibregl.Marker({ element: label, anchor: 'center' }).setLngLat(f.geometry.coordinates).addTo(map), oasis: false });
    }
    for (const f of amenity.oases?.features ?? []) {
      if (f.properties.municipality_code !== state.municipalityCode) continue;
      const marker = el('button', 'mp-settlement'); marker.type = 'button';
      const label = locale === 'fi' ? 'Palvelukeskittymän ehdokas' : locale === 'sv' ? 'Kandidat till servicecentrum' : 'Candidate service hub';
      marker.setAttribute('aria-label', `${label}: ${f.properties.name}`); marker.title = `${label}: ${f.properties.name}`;
      const art = el('span'); art.innerHTML = settlementSvg; art.setAttribute('aria-hidden', 'true'); marker.append(art);
      marker.addEventListener('click', e => { e.stopPropagation(); setState({ domain: 'amenity', featureId: f.properties.cell_id, metricId: null }); });
      mapMarkers.push({ marker: new maplibregl.Marker({ element: marker, anchor: 'bottom' }).setLngLat(f.geometry.coordinates).addTo(map), oasis: true });
    }
    arrangeMarkers();
  }
  function arrangeMarkers() {
    if (!map) return;
    const occupied: { x: number; y: number; width: number }[] = [];
    const size = map.getContainer().getBoundingClientRect();
    const currentRegion = !amenity?.catalog || amenity.manifest.pilot_codes?.includes(state.municipalityCode ?? '');
    for (const entry of [...mapMarkers].sort((a, b) => Number(b.oasis) - Number(a.oasis))) {
      const point = map.project(entry.marker.getLngLat()), node = entry.marker.getElement(), width = entry.oasis ? 44 : Math.max(60, node.getBoundingClientRect().width);
      const visible = currentRegion && (!entry.oasis || state.domain === 'amenity' && !state.metricId) && point.x > width / 2 && point.x < size.width - width / 2 && point.y > 20 && point.y < size.height - 110 && !occupied.some(p => Math.abs(p.x - point.x) < (p.width + width) / 2 + 10 && Math.abs(p.y - point.y) < 30);
      node.style.visibility = visible ? 'visible' : 'hidden'; if (visible) occupied.push({ x: point.x, y: point.y, width });
    }
  }
  async function updateSurface() {
    if (!mapLoaded || !map) return;
    const artifact = amenity?.manifest.artifacts[`surface_${state.domain === 'amenity' ? state.metricId ?? 'access' : 'access'}`];
    const coordinates = amenity?.manifest.surface_coordinates;
    const currentRegion = !amenity?.catalog || amenity.manifest.pilot_codes?.includes(state.municipalityCode ?? '');
    const enabled = state.domain === 'amenity' && state.presentation === 'playful' && renderMode === 'heatmap' && currentRegion && !!artifact && !!coordinates;
    const key = enabled ? `${amenity!.manifest.release_id}:${state.metricId ?? 'access'}` : '';
    if (key === surfaceKey) { if (surfaceVisible) map.setPaintProperty('mp-amenity-outline', 'line-width', ['case', ['==', ['get', 'id'], state.featureId ?? ''], 3, 0]); return; }
    surfaceKey = key; surfaceController.abort(); surfaceController = new AbortController(); const signal = surfaceController.signal;
    surfaceVisible = false;
    if (map.getLayer('mp-heat')) map.setLayoutProperty('mp-heat', 'visibility', 'none');
    map.setPaintProperty('mp-amenity-fill', 'fill-opacity', state.domain === 'amenity' ? .8 : .18);
    if (!enabled) return;
    const activeMap = map;
    try {
      let url = surfaceUrls.get(key);
      if (!url) {
        const blob = await loadImageArtifact(artifact!, amenity!.manifestUrl, signal);
        if (disposed || signal.aborted) return;
        url = URL.createObjectURL(blob); surfaceUrls.set(key, url);
      }
      if (disposed || signal.aborted || map !== activeMap) return;
      if (activeMap.getSource('mp-heat')) (activeMap.getSource('mp-heat') as ImageSource).updateImage({ url, coordinates });
      else { activeMap.addSource('mp-heat', { type: 'image', url, coordinates: coordinates! }); activeMap.addLayer({ id: 'mp-heat', type: 'raster', source: 'mp-heat', paint: { 'raster-opacity': .97, 'raster-fade-duration': 0, 'raster-resampling': 'linear' } }, 'mp-roads'); }
      activeMap.setLayoutProperty('mp-heat', 'visibility', 'visible'); surfaceVisible = true;
      activeMap.setPaintProperty('mp-amenity-fill', 'fill-opacity', .01);
      activeMap.setPaintProperty('mp-amenity-outline', 'line-width', ['case', ['==', ['get', 'id'], state.featureId ?? ''], 3, 0]);
    } catch { /* The verified cell layer is the fallback if a surface is unavailable. */ }
  }
  function drawStatus() {
    const loading = initialLoading || regionLoading;
    status.replaceChildren(); status.hidden = !loading && !dataError && !mapFailed;
    if (!status.hidden) status.append(document.createTextNode(loading ? t().loading : mapFailed ? t().mapError : t().error));
    if (dataError && !loading) { const button = el('button', 'mp-button', t().retry); button.type = 'button'; button.addEventListener('click', () => { void loadInitial(); }); status.append(button); }
  }
  function drawSources() {
    sources.replaceChildren(el('summary', '', t().sources));
    sources.append(el('p', '', t().resolution));
    for (const limitation of platform?.limitations ?? []) sources.append(el('p', '', limitation));
    const entries = new Map<string, { name: string; url: string | null; license: string }>();
    for (const m of platform?.metrics ?? []) entries.set(m.source.url, m.source);
    for (const entry of platform?.attribution ?? []) entries.set(entry.url, entry);
    for (const a of amenity?.manifest.attribution ?? []) entries.set(a.url ?? a.label, { name: a.label, url: a.url, license: a.licence });
    attribution.replaceChildren();
    for (const source of entries.values()) {
      const row = el('p');
      if (source.url && /^https?:/.test(source.url)) { const link = el('a', '', source.name); link.href = source.url; link.rel = 'noopener noreferrer'; row.append(link); } else row.append(document.createTextNode(source.name));
      row.append(document.createTextNode(` · ${source.license}`)); sources.append(row);
      const credit = el('span');
      if (source.url && /^https?:/.test(source.url)) { const link = el('a', '', source.name); link.href = source.url; link.rel = 'noopener noreferrer'; credit.append(link); } else credit.append(document.createTextNode(source.name));
      credit.append(document.createTextNode(` · ${source.license}`)); attribution.append(credit);
    }
  }
  function draw() {
    if (disposed) return;
    const focusKey = root.contains(document.activeElement) ? (document.activeElement as HTMLElement)?.dataset.focusKey : undefined;
    root.lang = locale; root.dataset.presentation = state.presentation; root.dataset.domain = state.domain;
    heading.replaceChildren();
    const title = el('div'); title.append(el('p', 'mp-eyebrow', 'KOTIHIIRI · FINLAND'), el('h2', '', t().title), el('p', 'mp-intro', t().intro));
    const modes = el('div', 'mp-modes'); modes.setAttribute('role', 'group'); modes.setAttribute('aria-label', locale === 'fi' ? 'Näkymä' : locale === 'sv' ? 'Visning' : 'Presentation');
    for (const mode of ['professional', 'playful'] as const) { const button = el('button', 'mp-button', t()[mode]); button.type = 'button'; button.dataset.focusKey = `mode-${mode}`; button.setAttribute('aria-pressed', String(state.presentation === mode)); button.addEventListener('click', () => setState({ presentation: mode })); modes.append(button); }
    heading.append(title, modes); tabs.replaceChildren(); tabs.setAttribute('aria-label', locale === 'fi' ? 'Karttataso' : locale === 'sv' ? 'Kartlager' : 'Map lens');
    for (const domain of DOMAINS) { const button = el('button', 'mp-tab', t()[domain]); button.type = 'button'; button.dataset.domain = domain; button.dataset.focusKey = `domain-${domain}`; button.setAttribute('aria-pressed', String(state.domain === domain)); button.addEventListener('click', () => setState({ domain, metricId: null, featureId: null, year: null })); tabs.append(button); }
    const activeDomains = [state.domain, ...state.overlays];
    const showFixture = activeDomains.some(isFixture);
    const coverage = state.domain === 'amenity' ? undefined : platform?.domainCoverage?.[state.domain];
    const observed = locale === 'fi' ? 'Viralliset lähdeaineistot · kehitysversio. Lähdevuosi ja aluejako näkyvät mittarien tiedoissa.' : locale === 'sv' ? 'Officiella källdata · utvecklingsversion. Källår och geografisk upplösning visas för varje mått.' : 'Official source data · development release. Source vintage and geographic resolution appear with each measure.';
    const backbone = state.domain === 'livability' && !!features().length && !features().some(f => Object.values(f.metrics).some(v => v !== null));
    const backboneText = locale === 'fi' ? 'Asuttuun väestöruudukkoon perustuva aluejako on valmis. Asuttavuusmittarit ovat vielä saatavuutta vailla.' : locale === 'sv' ? 'Områdesindelningen bygger på verkliga befolkade rutor. Livskvalitetsmåtten har ännu inte hämtats.' : 'Real population-based neighbourhood grid. Livability indicators have not yet been acquired.';
    notice.classList.toggle('mp-fixture', !!showFixture); notice.textContent = showFixture ? t().fixture : state.domain === 'amenity' ? t().provisional : !coverage || coverage.publication_state === 'unavailable' || !features().length ? t().unavailable : backbone ? backboneText : observed;
    controls.replaceChildren();
    const label = el('label', 'mp-label', t().search), search = el('input', 'mp-input'); search.type = 'search'; search.placeholder = 'Turku / Åbo, 20100…'; label.append(search); controls.append(label);
    const results = el('div', 'mp-search-results'); controls.append(results);
    search.addEventListener('input', () => {
      results.replaceChildren(); const query = normaliseSearch(search.value.trim()); if (!query) return;
      const areas = platform?.searchIndex?.areas ?? platform?.features.filter(f => f.domain === 'atlas') ?? [];
      const hits = areas.filter(f => [f.pno ?? '', ...Object.values(f.names)].some(n => normaliseSearch(n).includes(query))).slice(0, 8);
      for (const f of hits) { const button = el('button', 'mp-result', `${f.pno ?? ''} ${f.names[locale]}`); button.type = 'button'; button.addEventListener('click', () => setState({ domain: 'atlas', municipalityCode: f.municipality_code, featureId: f.id, metricId: null })); results.append(button); }
      for (const m of municipalities().filter(m => Object.values(m.names).some(n => normaliseSearch(n).includes(query))).slice(0, 8)) { const button = el('button', 'mp-result', displayName(m.names, locale)); button.type = 'button'; button.addEventListener('click', () => setState({ municipalityCode: m.code, featureId: null })); results.append(button); }
    });
    const municipalityLabel = el('label', 'mp-label', t().municipality), municipality = el('select', 'mp-input'); municipality.dataset.focusKey = 'municipality';
    for (const m of municipalities()) { const option = el('option', '', displayName(m.names, locale)); option.value = m.code; municipality.append(option); }
    municipality.value = state.municipalityCode ?? ''; municipality.addEventListener('change', () => setState({ municipalityCode: municipality.value, featureId: null })); municipalityLabel.append(municipality); controls.append(municipalityLabel);
    const layerLabel = el('label', 'mp-label', t().layer), layer = el('select', 'mp-input'); layer.dataset.focusKey = 'metric';
    const quality = el('option', '', state.domain === 'amenity' ? t().score : t().quality); quality.value = ''; quality.disabled = state.domain !== 'amenity' && !metrics().some(m => m.direction !== 'neutral' && m.default_weight > 0); layer.append(quality);
    if (state.domain === 'amenity') for (const category of CATEGORIES) { const option = el('option', '', categoryNames[locale][category]); option.value = category; layer.append(option); }
    else for (const m of metrics()) { const option = el('option', '', `${m.labels[locale]}${m.unit ? ` (${m.unit})` : ''}`); option.value = m.id; option.disabled = !!m.enriched_only && features().every(f => f.tier === 'core'); layer.append(option); }
    layer.value = state.metricId ?? ''; layer.addEventListener('change', () => setState({ metricId: layer.value || null })); layerLabel.append(layer); controls.append(layerLabel);
    const metric = metrics().find(m => m.id === state.metricId);
    legend.replaceChildren(el('span', '', metric ? `${metric.labels[locale]}${metric.direction === 'neutral' ? ` · ${t().neutral}` : ' · 0–100'}` : t().score), el('span', 'mp-gradient'), el('span', '', metric?.direction === 'neutral' ? `${metric.p05 ?? '—'} – ${metric.p95 ?? '—'} ${metric.unit}` : `${t().legend} / ${t().legendHigh}`));
    if (state.domain !== 'amenity' && features().length && features().every(f => score(f) === null)) {
      legend.replaceChildren(el('span', '', metric?.labels[locale] ?? t().score), el('span', 'mp-gradient'), el('span', '', t().noData));
      (legend.querySelector('.mp-gradient') as HTMLElement).style.background = state.presentation === 'playful' ? '#777866' : '#a6adb8';
    }
    else if (state.presentation === 'playful') (legend.querySelector('.mp-gradient') as HTMLElement).style.background = `linear-gradient(90deg,${mapTheme.stops.map(([value, color]) => `${color} ${value}%`).join(',')})`;
    if (state.domain === 'amenity') {
      const views = el('div', 'mp-modes');
      for (const mode of ['heatmap', 'cells'] as const) { const name = mode === 'heatmap' ? locale === 'fi' ? 'Lämpökartta' : locale === 'sv' ? 'Värmekarta' : 'Heatmap' : locale === 'fi' ? 'Tarkat ruudut' : locale === 'sv' ? 'Exakta rutor' : 'Exact cells'; const button = el('button', 'mp-button', name); button.type = 'button'; button.dataset.focusKey = `render-${mode}`; button.disabled = mode === 'heatmap' && (state.presentation !== 'playful' || !amenity?.manifest.surface_coordinates); button.setAttribute('aria-pressed', String(mode === (state.presentation === 'professional' ? 'cells' : renderMode))); button.addEventListener('click', () => { renderMode = mode; draw(); }); views.append(button); } controls.append(views);
      const points = el('button', 'mp-button mp-points', locale === 'fi' ? 'Näytä palvelupisteet' : locale === 'sv' ? 'Visa serviceställen' : 'Show amenity points'); points.type = 'button'; points.dataset.focusKey = 'points'; points.setAttribute('aria-pressed', String(showPlaces)); points.addEventListener('click', () => { showPlaces = !showPlaces; draw(); }); controls.append(points);
    }
    if (state.domain === 'atlas') {
      const years = [...new Set(features().flatMap(f => Object.keys(f.years ?? {})))].sort();
      if (years.length) { const yearLabel = el('label', 'mp-label', t().year), year = el('select', 'mp-input'); year.dataset.focusKey = 'year'; const latest = el('option', '', t().latest); latest.value = ''; year.append(latest); for (const value of years) { const option = el('option', '', value); option.value = value; year.append(option); } year.value = state.year?.toString() ?? ''; year.addEventListener('change', () => setState({ year: year.value ? Number(year.value) : null })); yearLabel.append(year); controls.append(yearLabel); }
    }
    const overlays = el('fieldset', 'mp-overlays'); overlays.append(el('legend', '', t().overlays));
    for (const domain of ['atlas', 'livability'] as const) { const label = el('label'), check = el('input'); check.type = 'checkbox'; check.dataset.focusKey = `overlay-${domain}`; check.checked = domain === state.domain || state.overlays.includes(domain); check.disabled = domain === state.domain; check.addEventListener('change', () => setState({ overlays: check.checked ? [...state.overlays, domain] : state.overlays.filter(d => d !== domain) })); label.append(check, document.createTextNode(t()[domain])); overlays.append(label); } overlays.append(el('p', 'mp-muted', t().native)); controls.append(overlays);
    if (state.domain !== 'amenity' && metrics().some(m => m.direction !== 'neutral' && m.default_weight > 0)) {
      const priorities = el('details', 'mp-priorities'); priorities.append(el('summary', '', t().weights));
      for (const m of metrics().filter(m => m.direction !== 'neutral')) {
        const label = el('label', 'mp-weight'), name = el('span', '', m.labels[locale]), input = el('input'); input.type = 'range'; input.min = '0'; input.max = '100'; input.step = '1'; input.value = String(state.weights[m.id] ?? m.default_weight * 100); input.disabled = !!m.enriched_only && features().every(f => f.tier === 'core'); if (input.disabled) label.title = t().disabled;
        const value = el('output', '', input.value); input.addEventListener('input', () => { state = normalizePlatformState({ weights: { ...state.weights, [m.id]: Number(input.value) / 100 } }, state); value.textContent = input.value; updateMap(); drawDetails(); drawList(); emit(); });
        // Shared engine weights are relative; use the same 0..1 units as metadata defaults.
        input.value = String(Math.round((state.weights[m.id] ?? m.default_weight) * 100)); value.textContent = input.value;
        label.append(name, input, value); priorities.append(label);
      }
      const reset = el('button', 'mp-button', t().balanced); reset.type = 'button'; reset.addEventListener('click', () => setState({ weights: {} })); priorities.append(reset); controls.append(priorities);
    }
    drawStatus(); drawDetails(); drawList(); drawSources(); updateMap(); syncAtlasWorkspace();
    if (focusKey && document.activeElement === document.body) root.querySelector<HTMLElement>(`[data-focus-key="${focusKey}"]`)?.focus({ preventScroll: true });
  }
  function drawDetails() {
    details.replaceChildren(el('h3', '', t().details));
    if (state.domain === 'amenity') {
      const place = amenity?.places.find(p => p.id === state.featureId);
      if (place) { details.append(el('h4', '', displayName(place.names, locale)), el('p', 'mp-muted', place.source_id), el('p', 'mp-muted', t().provisional)); return; }
      const feature = amenity?.cells.features.find(f => f.properties.cell_id === state.featureId);
      if (!feature) { details.append(el('p', 'mp-muted', t().choose)); return; }
      details.append(el('h4', '', feature.properties.nearby_name ?? feature.properties.cell_id), el('p', 'mp-score', amenityScore(feature) === null ? t().noData : `${Math.round(amenityScore(feature)!)} / 100`));
      const detail = amenity?.details[feature.properties.cell_id];
      if (detail) for (const category of CATEGORIES) { const evidence = detail.categories[category]; details.append(el('p', 'mp-evidence', `${categoryNames[locale][category]} · ${evidence?.nearest_time_s == null ? t().noData : `${Math.ceil(evidence.nearest_time_s / 60)} min`}`)); if (evidence?.places.length) details.append(el('p', 'mp-muted', evidence.places.map(p => p.name).join(' · '))); }
      else if (selectedDetailError) { const retry = el('button', 'mp-button', t().retry); retry.type = 'button'; retry.addEventListener('click', () => { void ensureDetail(); }); details.append(retry); }
      else details.append(el('p', 'mp-muted', t().loading));
      return;
    }
    const feature = features().find(f => f.id === state.featureId);
    if (!feature) { details.append(el('p', 'mp-muted', t().choose)); return; }
    const selectedMetric = metrics().find(m => m.id === state.metricId), raw = selectedMetric ? values(feature)[selectedMetric.id] : null;
    details.append(el('h4', '', `${feature.pno ?? ''} ${feature.names[locale]}`), el('p', 'mp-score', selectedMetric ? raw == null ? t().noData : `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(raw)} ${selectedMetric.unit}` : score(feature) === null ? t().noData : `${score(feature)} / 100`));
    if (isFixture(state.domain)) details.append(el('p', 'mp-tag', t().fixtureShort));
    if (feature.tier) {
      const hasEnrichment = metrics().some(m => m.enriched_only && values(feature)[m.id] != null);
      const pending = locale === 'fi' ? 'Täydennettävä kaupunki; kuva- ja yövalaistustiedot puuttuvat' : locale === 'sv' ? 'Berättigad till komplettering; bild- och nattljusdata saknas' : 'Eligible for enrichment; imagery and nighttime data are unavailable';
      details.append(el('p', 'mp-muted', feature.tier === 'core' ? t().tierCore : hasEnrichment ? t().tierFull : pending));
    }
    if (feature.confidence && feature.tier === 'enriched') details.append(el('p', 'mp-muted', `${t().confidence}: ${feature.confidence.image_count}${feature.confidence.image_count < 3 ? ` · ${t().lowConfidence}` : ''}`));
    if (feature.sourceContext) {
      const label = locale === 'fi' ? 'Postialueen taustatieto, ei H3-ruudun väestö' : locale === 'sv' ? 'Postområdets bakgrund, inte H3-rutans befolkning' : 'Postal-area context, not H3 population';
      details.append(el('p', 'mp-muted', `${label}: ${feature.sourceContext.postal_code ?? '—'} · ${feature.sourceContext.measurement_year ?? '—'}`));
    }
    if (feature.sourceEvidence) details.append(el('p', 'mp-muted', String(feature.sourceEvidence.origin_method ?? '')), el('p', 'mp-muted', String(feature.sourceEvidence.distance_missing ?? '')));
    for (const m of metrics()) {
      const value = values(feature)[m.id];
      details.append(el('p', 'mp-evidence', `${m.labels[locale]} · ${value == null ? t().noData : `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value)} ${m.unit}`}`));
      if (m.vintage) details.append(el('p', 'mp-muted', `${m.source.name} · ${m.vintage} · ${m.resolution} · ${m.coverage_pct?.toFixed(1)}%`));
      if (m.description) details.append(el('p', 'mp-muted', m.description[locale]));
      if (m.normalization) details.append(el('p', 'mp-muted', `${m.normalization.lower_percentile}–${m.normalization.upper_percentile}% · ${m.normalization.footprint.join(', ')}`));
    }
  }
  function drawList() {
    list.replaceChildren(el('h3', '', t().areas));
    const rows = state.domain === 'amenity'
      ? (amenity?.manifest.kind === 'source_preview' ? amenity.places.filter(p => !state.municipalityCode || p.municipality_code === state.municipalityCode).map(p => ({ id: p.id, name: displayName(p.names, locale), score: null })) : amenity?.cells.features.filter(f => !state.municipalityCode || f.properties.municipality_code === state.municipalityCode).map(f => ({ id: f.properties.cell_id, name: f.properties.nearby_name ?? f.properties.cell_id, score: amenityScore(f) })) ?? [])
      : features().map(f => ({ id: f.id, name: `${f.pno ?? ''} ${f.names[locale]}`, score: score(f), value: state.metricId ? values(f)[state.metricId] : undefined }));
    if (!rows.length) list.append(el('p', 'mp-muted', t().noAreas));
    for (const row of rows.slice(0, listLimit)) { const value = 'value' in row && state.metricId ? row.value == null ? t().noData : `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(row.value as number)} ${metrics().find(m => m.id === state.metricId)?.unit ?? ''}` : row.score === null ? t().noData : Math.round(row.score); const button = el('button', 'mp-result', `${row.name} · ${value}`); button.type = 'button'; button.setAttribute('aria-pressed', String(row.id === state.featureId)); button.addEventListener('click', () => setState({ featureId: row.id })); list.append(button); }
    if (rows.length > listLimit) { const button = el('button', 'mp-button', `${t().more} (${listLimit}/${rows.length})`); button.type = 'button'; button.addEventListener('click', () => { listLimit += 100; drawList(); }); list.append(button); }
  }
  async function ensureDetail() {
    const active = amenity, id = state.featureId;
    if (state.domain === 'livability' && platform && id) {
      const current = platform;
      try { await loadPlatformRowEvidence(current, id, regionController.signal, fetcher); if (!disposed && platform === current && state.featureId === id) drawDetails(); }
      catch { if (!disposed && platform === current && state.featureId === id) { dataError = true; drawStatus(); } }
      return;
    }
    if (state.domain !== 'amenity' || !active || !id || active.details[id] || !active.detailIndex?.[id]) return;
    selectedDetailError = false;
    try { await loadDetailBlock(active, id, regionController.signal, fetcher); if (!disposed && active === amenity && id === state.featureId) drawDetails(); }
    catch { if (!disposed && active === amenity && id === state.featureId) { selectedDetailError = true; drawDetails(); } }
  }
  function changeRegion(code: string): Promise<void> {
    const key = `${code}:${mapResolution()}`;
    if (pendingRegionCode === key && pendingRegion) return pendingRegion;
    const promise = performRegionChange(code); pendingRegion = promise; pendingRegionCode = key;
    void promise.finally(() => { if (pendingRegion === promise) { pendingRegion = null; pendingRegionCode = null; } });
    return promise;
  }
  async function performRegionChange(code: string) {
    regionController.abort(); regionController = new AbortController(); const signal = regionController.signal;
    const requestedResolution = mapResolution();
    regionLoading = false; drawStatus();
    const needAmenity = !!amenity?.catalog && !amenity.manifest.pilot_codes?.includes(code) && amenity.catalog.manifest.regions.some(r => r.municipality_codes.includes(code));
    const needPlatform = !!platform?.catalog;
    const refocus = needAmenity || !!platform?.catalog && platform.loadedMunicipalityCode !== code;
    if (!needAmenity && !needPlatform) { updateMap(); fitSelection(); return; }
    regionLoading = true; drawStatus(); updateMap();
    try {
      const [walking, statistics] = await Promise.allSettled([
        needAmenity ? loadMunicipality(amenity!.catalog!, code, signal, fetcher) : Promise.resolve(amenity),
        needPlatform ? loadPlatformMunicipality(platform!, code, signal, fetcher, requestedResolution) : Promise.resolve(platform),
      ]);
      if (disposed || signal.aborted || state.municipalityCode !== code || requestedResolution !== mapResolution()) return;
      if (walking.status === 'fulfilled' && walking.value && needAmenity) { amenity = walking.value; (map?.getSource('mp-context') as GeoJSONSource | undefined)?.setData(amenity.context); syncMapDecorations(); }
      if (needAmenity) amenityDataFailed = walking.status === 'rejected';
      if (statistics.status === 'fulfilled') { platform = statistics.value; if (needPlatform) platformDataFailed = false; }
      else platformDataFailed = true;
      chooseObservedMetric(); dataError = amenityDataFailed || platformDataFailed;
    }
    catch { if (!disposed && !signal.aborted) dataError = true; }
    finally { if (!disposed && !signal.aborted) { regionLoading = false; draw(); if (refocus) fitSelection(); void ensureDetail(); } }
  }
  function setState(patch: Partial<PlatformState>) {
    if (disposed) return;
    const previous = state; state = normalizePlatformState(patch, state);
    if (state.domain !== previous.domain) { if (!Object.hasOwn(patch, 'metricId')) state.metricId = null; if (!Object.hasOwn(patch, 'featureId')) state.featureId = null; if (!Object.hasOwn(patch, 'year')) state.year = null; }
    if (state.municipalityCode !== previous.municipalityCode) { if (!Object.hasOwn(patch, 'featureId')) state.featureId = null; listLimit = 100; }
    chooseObservedMetric(); draw(); emit();
    if (patch.camera && mapLoaded && map && JSON.stringify(patch.camera) !== JSON.stringify(previous.camera)) { const c = patch.camera; map.jumpTo({ center: [c[0], c[1]], zoom: c[2], bearing: c[3], pitch: c[4] }); }
    if (state.municipalityCode !== previous.municipalityCode && state.municipalityCode) void changeRegion(state.municipalityCode);
    else if (state.featureId !== previous.featureId) fitSelection();
    if (state.featureId !== previous.featureId || state.domain !== previous.domain) void ensureDetail();
    live.textContent = `${t()[state.domain]} · ${state.presentation === 'professional' ? t().professional : t().playful}`;
  }
  function startMap(): Promise<void> {
    if (map) { (map.getSource('mp-context') as GeoJSONSource | undefined)?.setData(amenity?.context ?? empty()); updateMap(); return Promise.resolve(); }
    return new Promise(resolve => {
      settleMapReady = resolve;
      try {
        map = new maplibregl.Map({ container: canvas, maxBounds: [[19, 59.4], [31.6, 70.2]], style: { version: 8, sources: {}, layers: [{ id: 'mp-background', type: 'background', paint: { 'background-color': '#dce8ee' } }] }, center: state.camera ? [state.camera[0], state.camera[1]] : [24.8, 64], zoom: state.camera?.[2] ?? 4, bearing: state.camera?.[3] ?? 0, pitch: state.camera?.[4] ?? 0, attributionControl: false, cooperativeGestures: true, maxTileCacheSize: 64, maxTileCacheZoomLevels: 2 });
        map.addControl(new maplibregl.NavigationControl(), 'top-right');
        map.once('load', () => {
          if (disposed || !map) { resolve(); return; }
          map.addSource('mp-context', { type: 'geojson', data: amenity?.context ?? empty() });
          map.addLayer({ id: 'mp-land', type: 'fill', source: 'mp-context', filter: ['==', ['get', 'kind'], 'land'], paint: { 'fill-color': '#f0f3f4' } });
          map.addLayer({ id: 'mp-roads', type: 'line', source: 'mp-context', filter: ['==', ['get', 'kind'], 'road'], paint: { 'line-color': '#9aabb4', 'line-width': 1, 'line-opacity': .55 } });
          for (const domain of DOMAINS) {
            map.addSource(`mp-${domain}`, { type: 'geojson', data: empty() });
            map.addLayer({ id: `mp-${domain}-fill`, type: 'fill', source: `mp-${domain}`, paint: { 'fill-color': paint(), 'fill-opacity': .8 } });
            map.addLayer({ id: `mp-${domain}-outline`, type: 'line', source: `mp-${domain}`, paint: { 'line-color': '#465a6a', 'line-width': 1 } });
          }
          map.addSource('mp-place-data', { type: 'geojson', data: empty() });
          map.addLayer({ id: 'mp-places', type: 'circle', source: 'mp-place-data', paint: { 'circle-radius': 5, 'circle-color': '#123d4b', 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 } });
          map.on('click', event => {
            const place = map?.queryRenderedFeatures(event.point, { layers: ['mp-places'] })[0];
            if (place) { setState({ domain: 'amenity', featureId: String(place.properties.id), metricId: null }); return; }
            const hits = map?.queryRenderedFeatures(event.point, { layers: DOMAINS.filter(d => d === state.domain || d !== 'amenity' && state.overlays.includes(d)).map(d => `mp-${d}-fill`) }) ?? [];
            const hit = hits[0]; if (!hit) return;
            const domain = DOMAINS.find(d => hit.layer.id === `mp-${d}-fill`)!;
            setState({ domain, featureId: String(hit.properties.id), ...(domain === state.domain ? {} : { metricId: null, year: null }) });
          });
          mapLoaded = true; syncMapDecorations(); updateMap(); map.on('moveend', () => { arrangeMarkers(); if (map && typeof map.getCenter === 'function') { const center = map.getCenter(); state = normalizePlatformState({ camera: [center.lng, center.lat, map.getZoom(), map.getBearing(), map.getPitch()] }, state); emit(); } }); map.on('zoomend', () => { updateMap(); if (platform?.catalog && state.municipalityCode && (platform.loadedResolution !== mapResolution() || pendingRegionCode && pendingRegionCode !== `${state.municipalityCode}:${mapResolution()}`)) void changeRegion(state.municipalityCode); }); if (!state.camera) fitSelection(); arrangeMarkers(); resolve();
        });
        map.on('error', event => { if (!disposed) { console.warn(`[amenity-map] Map rendering failed: ${event?.error?.message ?? 'Unknown map error'}`); mapFailed = true; drawStatus(); resolve(); } });
      } catch { mapFailed = true; drawStatus(); resolve(); }
    });
  }
  async function loadInitial() {
    controller.abort(); controller = new AbortController(); const signal = controller.signal;
    regionController.abort(); regionController = new AbortController();
    initialLoading = true; regionLoading = false; dataError = false; drawStatus();
    const requestedCode = state.municipalityCode;
    const results = await Promise.allSettled([
      loadDataset(new URL(options.amenityManifestUrl, document.baseURI).href, signal, fetcher, requestedCode),
      loadPlatformDataset(new URL(options.platformDataUrl, document.baseURI).href, signal, fetcher, requestedCode),
    ]);
    if (disposed || signal.aborted) return;
    amenityDataFailed = results[0].status === 'rejected';
    if (results[0].status === 'fulfilled') amenity = results[0].value; else dataError = true;
    platformDataFailed = results[1].status === 'rejected';
    if (results[1].status === 'fulfilled') platform = results[1].value; else dataError = true;
    chooseObservedMetric(); initialLoading = false; draw(); await startMap();
    while (!disposed && !signal.aborted && state.municipalityCode && (platform?.catalog && (platform.loadedMunicipalityCode !== state.municipalityCode || platform.loadedResolution !== mapResolution()) || amenity?.catalog && !amenity.manifest.pilot_codes?.includes(state.municipalityCode) && amenity.catalog.manifest.regions.some(r => r.municipality_codes.includes(state.municipalityCode!)))) {
      const code = state.municipalityCode; await changeRegion(code);
      if (state.municipalityCode === code) break;
    }
    if (!disposed) void ensureDetail();
  }
  draw(); const ready = loadInitial();
  return { ready, getState, setState, setLocale(next) { if (!disposed && copy[next]) { locale = next; syncMapDecorations(); draw(); } }, setPresentation(presentation) { setState({ presentation }); }, destroy() { if (disposed) return; disposed = true; controller.abort(); regionController.abort(); surfaceController.abort(); atlasPanelAbort.abort(); atlasPanel?.destroy(); settleMapReady?.(); for (const entry of mapMarkers) entry.marker.remove(); mapMarkers.length = 0; map?.remove(); vectorProtocol?.destroy(); for (const url of surfaceUrls.values()) URL.revokeObjectURL(url); surfaceUrls.clear(); map = null; amenity = null; platform = null; root.remove(); } };
}
