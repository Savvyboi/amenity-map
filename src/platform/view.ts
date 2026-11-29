import * as maplibregl from 'maplibre-gl';
import type { ExpressionSpecification, GeoJSONSource, Map as LibreMap, Point } from 'maplibre-gl';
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
import { DOMAINS, normalizePlatformState, writePlatformState } from './state.ts';
import type { MapDomain, MapLayer, MapPin, PlatformState } from './state.ts';
import { downloadEvidence } from './evidence.ts';
import type { MapEvidence } from './evidence.ts';
import type { MapPlatformInstance, MapPlatformOptions } from './index.ts';
import { resolveAddressCoverage } from './walking.ts';
import type { AddressMatch, WalkingProfile } from './walking.ts';
import { mountAddressSearch, walkingCoveragePanel, walkingEvidence } from './walking-panel.ts';
import { darkBasemap, heatStops, lightBasemap, mapPixelRatio, scoreStops } from './palette.ts';

const copy = {
  en: { title: 'Finland, in perspective', intro: 'Explore everyday access, neighbourhood statistics and livability in one map.', amenity: 'Everyday access', atlas: 'Neighbourhood atlas', livability: 'Livability', professional: 'Professional', playful: 'Playful', municipality: 'Municipality', search: 'Find a municipality or postal area', layer: 'Map measure', quality: 'Weighted quality index', overlays: 'Combine layers', weights: 'Adjust priorities', balanced: 'Reset priorities', year: 'Year', latest: 'Latest available', details: 'Area evidence', choose: 'Choose an area on the map or in the list.', noData: 'No data', noAreas: 'No areas available for this selection.', fixture: 'Atlas and livability use synthetic demonstration data and approximate geometry. These values do not describe real neighbourhoods.', provisional: 'Amenity scores are provisional walking estimates.', loading: 'Loading map data…', error: 'Some map data could not be loaded. Available layers and the text list remain usable.', retry: 'Retry data loading', mapError: 'The map could not start. Explore areas using the list.', sources: 'Sources and methods', areas: 'Areas', more: 'Show more areas', tierCore: 'Core open data', tierFull: 'Street vision and nighttime indicators', confidence: 'Street-level photos', lowConfidence: 'Limited visual evidence', resolution: 'Layers retain their own spatial resolution. Postal areas and neighbourhood cells are not interchangeable.', score: 'Score', neutral: 'Context only', unavailable: 'This layer has no data in this municipality.', fixtureShort: 'Synthetic demo', legend: 'Lower · 0', legendHigh: 'Higher · 100', native: 'Coloured layers overlap; use the switches to inspect each footprint.', covered: 'Coverage', noYear: 'No data for the selected year', compare: 'Selected data', units: 'Value', disabled: 'Unavailable in core coverage' },
  fi: { title: 'Suomi, läheltä katsottuna', intro: 'Arjen palvelut, naapurustotilastot ja asuttavuus samalla kartalla.', amenity: 'Arjen palvelut', atlas: 'Naapurustoatlas', livability: 'Asuttavuus', professional: 'Ammattilaisnäkymä', playful: 'Leikkisä näkymä', municipality: 'Kunta', search: 'Hae kuntaa tai postinumeroaluetta', layer: 'Kartan mittari', quality: 'Painotettu laatuindeksi', overlays: 'Yhdistä karttatasoja', weights: 'Muuta painotuksia', balanced: 'Palauta painotukset', year: 'Vuosi', latest: 'Uusin saatavilla', details: 'Alueen tiedot', choose: 'Valitse alue kartalta tai luettelosta.', noData: 'Ei tietoa', noAreas: 'Valinnalle ei ole alueita.', fixture: 'Atlas ja asuttavuus käyttävät synteettistä esimerkkidataa ja likimääräisiä alueita. Arvot eivät kuvaa todellisia naapurustoja.', provisional: 'Palvelupisteet ovat alustavia kävelysaavutettavuuden arvioita.', loading: 'Ladataan karttatietoja…', error: 'Kaikkia tietoja ei voitu ladata. Käytettävissä olevat tasot ja luettelo toimivat.', retry: 'Yritä ladata uudelleen', mapError: 'Karttaa ei voitu käynnistää. Tutustu alueisiin luettelon avulla.', sources: 'Lähteet ja menetelmät', areas: 'Alueet', more: 'Näytä lisää alueita', tierCore: 'Avoin perusaineisto', tierFull: 'Katunäkymä- ja yövalaistusmittarit', confidence: 'Katukuvia', lowConfidence: 'Vähän kuvahavaintoja', resolution: 'Tasot säilyttävät oman aluetarkkuutensa. Postinumeroalueet ja ruudut eivät vastaa toisiaan.', score: 'Pisteet', neutral: 'Taustatieto', unavailable: 'Tälle tasolle ei ole tietoa tässä kunnassa.', fixtureShort: 'Synteettinen esimerkki', legend: 'Matala · 0', legendHigh: 'Korkea · 100', native: 'Värilliset tasot limittyvät; tarkastele niitä tasovalinnoilla.', covered: 'Kattavuus', noYear: 'Valitulta vuodelta ei ole tietoa', compare: 'Valitut tiedot', units: 'Arvo', disabled: 'Ei saatavilla perusaineistossa' },
  sv: { title: 'Finland, på nära håll', intro: 'Vardagsservice, områdesstatistik och livskvalitet på samma karta.', amenity: 'Vardagsservice', atlas: 'Grannskapsatlas', livability: 'Livskvalitet', professional: 'Professionell', playful: 'Lekfull', municipality: 'Kommun', search: 'Sök kommun eller postnummerområde', layer: 'Kartmått', quality: 'Viktat kvalitetsindex', overlays: 'Kombinera lager', weights: 'Justera prioriteringar', balanced: 'Återställ prioriteringar', year: 'År', latest: 'Senast tillgängliga', details: 'Områdesuppgifter', choose: 'Välj ett område på kartan eller i listan.', noData: 'Uppgift saknas', noAreas: 'Inga områden för detta urval.', fixture: 'Atlas och livskvalitet använder syntetiska exempeldata och ungefärlig geometri. Värdena beskriver inte verkliga områden.', provisional: 'Servicepoängen är preliminära uppskattningar av gångtillgänglighet.', loading: 'Laddar kartdata…', error: 'Alla data kunde inte laddas. Tillgängliga lager och listan fungerar.', retry: 'Försök ladda igen', mapError: 'Kartan kunde inte starta. Utforska områden i listan.', sources: 'Källor och metoder', areas: 'Områden', more: 'Visa fler områden', tierCore: 'Öppna basdata', tierFull: 'Gatubilder och nattljusindikatorer', confidence: 'Gatubilder', lowConfidence: 'Begränsat bildunderlag', resolution: 'Lagren behåller sin geografiska upplösning. Postnummerområden och rutor är olika enheter.', score: 'Poäng', neutral: 'Bakgrundsuppgift', unavailable: 'Detta lager saknar data i kommunen.', fixtureShort: 'Syntetiskt exempel', legend: 'Lägre · 0', legendHigh: 'Högre · 100', native: 'Färgade lager överlappar; granska varje område med lagerknapparna.', covered: 'Täckning', noYear: 'Data saknas för det valda året', compare: 'Valda data', units: 'Värde', disabled: 'Saknas i bastäckningen' },
} as const;

const mapCopy = {
  en: { layers: 'Map layers', opacity: 'Opacity', places: 'Amenity points', heatmap: 'Heatmap', cells: 'Exact areas', display: 'Map display', tools: 'Map controls', expand: 'Expand map', exit: 'Close expanded map', showSidebar: 'Show sidebar', hideSidebar: 'Hide sidebar', wheel: 'Scroll to zoom', overlap: 'Adjust opacity to see overlapping layers.', concentration: 'Colour shows where higher normalized scores are concentrated. Inspect an area for its individual value.', intensityLow: 'Lower concentration', intensityHigh: 'Higher concentration' },
  fi: { layers: 'Karttatasot', opacity: 'Peittävyys', places: 'Palvelupisteet', heatmap: 'Lämpökartta', cells: 'Tarkat alueet', display: 'Kartan esitystapa', tools: 'Kartan ohjaimet', expand: 'Laajenna kartta', exit: 'Sulje laajennettu kartta', showSidebar: 'Näytä sivupaneeli', hideSidebar: 'Piilota sivupaneeli', wheel: 'Zoomaa vierittämällä', overlap: 'Säädä tasojen peittävyyttä nähdäksesi päällekkäiset tasot.', concentration: 'Väri näyttää, mihin korkeat normalisoidut pisteet keskittyvät. Alueen tarkka arvo näkyy alueen tiedoissa.', intensityLow: 'Vähäinen keskittymä', intensityHigh: 'Suuri keskittymä' },
  sv: { layers: 'Kartlager', opacity: 'Opacitet', places: 'Serviceställen', heatmap: 'Värmekarta', cells: 'Exakta områden', display: 'Kartvisning', tools: 'Kartkontroller', expand: 'Expandera kartan', exit: 'Stäng den expanderade kartan', showSidebar: 'Visa sidopanelen', hideSidebar: 'Dölj sidopanelen', wheel: 'Rulla för att zooma', overlap: 'Justera opaciteten för att se överlappande lager.', concentration: 'Färgen visar var högre normaliserade poäng är koncentrerade. Områdets exakta värde visas i områdesuppgifterna.', intensityLow: 'Lägre koncentration', intensityHigh: 'Högre koncentration' },
} as const;

const evidenceCopy = {
  en: { legend: 'Legend', top: 'Top layer first', moveUp: 'Move up', moveDown: 'Move down', unmeasured: 'Not measured', noData: 'No data', measured: 'Measured zero', points: 'Mapped service location', inspect: 'Inspect map centre', noHit: 'No visible features at the centre of the map.', inspected: 'Map inspection', dismiss: 'Close inspector', matches: 'Features at this location', pin: 'Pin evidence', unpin: 'Unpin evidence', pinned: 'Pinned evidence', zoom: 'Zoom to area', copy: 'Copy map link', copied: 'Map link copied', copyFallback: 'Copy this map link', exportCsv: 'Download CSV', exportGeoJson: 'Download GeoJSON', pinUnavailable: 'This pinned area is unavailable at the current map resolution.' },
  fi: { legend: 'Selite', top: 'Päällimmäinen taso ensin', moveUp: 'Siirrä ylös', moveDown: 'Siirrä alas', unmeasured: 'Ei mitattu', noData: 'Ei tietoa', measured: 'Mitattu nolla', points: 'Kartoitettu palvelupiste', inspect: 'Tutki kartan keskikohtaa', noHit: 'Kartan keskikohdassa ei ole näkyviä kohteita.', inspected: 'Kartan kohdetiedot', dismiss: 'Sulje kohdetiedot', matches: 'Kohteet tässä sijainnissa', pin: 'Kiinnitä tiedot', unpin: 'Poista kiinnitys', pinned: 'Kiinnitetyt tiedot', zoom: 'Tarkenna alueeseen', copy: 'Kopioi karttalinkki', copied: 'Karttalinkki kopioitu', copyFallback: 'Kopioi tämä karttalinkki', exportCsv: 'Lataa CSV', exportGeoJson: 'Lataa GeoJSON', pinUnavailable: 'Kiinnitetty alue ei näy kartan nykyisellä tarkkuudella.' },
  sv: { legend: 'Teckenförklaring', top: 'Översta lagret först', moveUp: 'Flytta upp', moveDown: 'Flytta ned', unmeasured: 'Ej uppmätt', noData: 'Uppgift saknas', measured: 'Uppmätt noll', points: 'Kartlagt serviceställe', inspect: 'Undersök kartans mitt', noHit: 'Inga synliga objekt i kartans mitt.', inspected: 'Objekt på kartan', dismiss: 'Stäng objektinformationen', matches: 'Objekt på platsen', pin: 'Fäst uppgifterna', unpin: 'Lossa uppgifterna', pinned: 'Fästa uppgifter', zoom: 'Zooma till området', copy: 'Kopiera kartlänk', copied: 'Kartlänken kopierades', copyFallback: 'Kopiera den här kartlänken', exportCsv: 'Ladda ned CSV', exportGeoJson: 'Ladda ned GeoJSON', pinUnavailable: 'Det fästa området är inte tillgängligt på kartans nuvarande detaljnivå.' },
} as const;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag); node.className = cls; node.textContent = text; return node;
}
const empty = (): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: [] });
const themePreferenceKey = 'kotihiiri-map-theme';
const appearanceCopy = {
  en: { dark: 'Dark mode', settings: 'Map settings', more: 'More', normalized: 'Normalized score', low: '0 · Lower', high: '100 · Higher' },
  fi: { dark: 'Tumma tila', settings: 'Kartan asetukset', more: 'Lisää', normalized: 'Normalisoidut pisteet', low: '0 · Matala', high: '100 · Korkea' },
  sv: { dark: 'Mörkt läge', settings: 'Kartinställningar', more: 'Mer', normalized: 'Normaliserad poäng', low: '0 · Lägre', high: '100 · Högre' },
};
const pageSize = 30;
let sidebarSequence = 0;
type MapHit = { layer: MapLayer; id: string };
type AmenityCell = Dataset['cells']['features'][number];

function polygonPoint(geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon): GeoJSON.Position | undefined {
  let point: GeoJSON.Position | undefined, size = 0;
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  for (const rings of polygons) {
    let south = Infinity, north = -Infinity;
    for (const [, lat] of rings[0] ?? []) { south = Math.min(south, lat); north = Math.max(north, lat); }
    if (!(north > south)) continue;
    const lat = (south + north) / 2, crossings: number[] = [];
    // Pair the intersections of a scan line with the rings to avoid placing heat in holes.
    for (const ring of rings) for (let i = 0; i < ring.length; i++) {
      const [left, bottom] = ring[i], [right, top] = ring[(i + 1) % ring.length];
      if ((bottom > lat) !== (top > lat)) crossings.push(left + (lat - bottom) * (right - left) / (top - bottom));
    }
    crossings.sort((a, b) => a - b);
    for (let i = 0; i + 1 < crossings.length; i += 2) {
      const span = (crossings[i + 1] - crossings[i]) * (north - south);
      if (span > size) { size = span; point = [(crossings[i] + crossings[i + 1]) / 2, lat]; }
    }
  }
  return point;
}

export function mountMapPlatform(options: MapPlatformOptions): MapPlatformInstance {
  const fetcher = options.fetch ?? fetch;
  const view = options.container.ownerDocument.defaultView;
  const systemTheme = view?.matchMedia?.('(prefers-color-scheme: dark)');
  let preferredTheme: 'light' | 'dark' | undefined;
  try {
    const stored = view?.localStorage.getItem(themePreferenceKey);
    if (stored === 'light' || stored === 'dark') preferredTheme = stored;
  } catch { /* The map can run in embeds with storage disabled. */ }
  const isDark = () => state.presentation === 'professional' && (preferredTheme ? preferredTheme === 'dark' : systemTheme?.matches === true);
  const basemap = () => state.presentation === 'playful' ? { ...mapTheme, outline: '#f3dfb0', missing: '#777866', unmeasured: '#c3ab91' } : isDark() ? darkBasemap : lightBasemap;
  let state = normalizePlatformState(options.initialState ?? {}), locale = options.locale;
  let platform: LoadedPlatformDataset | null = null, amenity: Dataset | null = null, map: LibreMap | null = null;
  let disposed = false, mapLoaded = false, dataError = false, platformDataFailed = false, amenityDataFailed = false, mapFailed = false;
  let initialLoading = true, regionLoading = false;
  let pendingRegion: Promise<void> | null = null, pendingRegionCode: string | null = null;
  const mapMarkers: { marker: maplibregl.Marker; oasis: boolean; width?: number }[] = [];
  let markerStyle = '';
  let controller = new AbortController(), regionController = new AbortController(), listLimit = pageSize;
  let surfaceController = new AbortController(), surfaceKey = '', surfaceVisible = false, surfaceFailed = false;
  let settleMapReady: (() => void) | undefined;
  const surfaceUrls = new Map<string, string>();
  const cellLookup = new Map<string, AmenityCell>(), placeLookup = new Map<string, Dataset['places'][number]>();
  const rowLookup = { atlas: new Map<string, PlatformRow>(), livability: new Map<string, PlatformRow>() };
  const heatPoints = new WeakMap<GeoJSON.Polygon | GeoJSON.MultiPolygon, GeoJSON.Position>();
  const sourceInputs = new Map<string, readonly unknown[]>();
  const styleProperties = new Map<string, string | number>();
  const resultButtons = new Map<string, HTMLButtonElement[]>();
  let layerOrderKey = '', atlasHistoryRevision = 0, searchQuery = '';
  let hoverFrame: number | undefined;
  let scoreHeatAvailable = false, lastHover = '', dismissedHover = '', renderedResolution = '';
  let hoverLeaveTimer: ReturnType<typeof setTimeout> | undefined;
  let inspectionHits: MapHit[] = [], inspectorDismissed = false, centreWasEmpty = false;
  let pinnedEvidence: { key: string; data: MapEvidence } | undefined;
  let selectedDetailError = false;
  let vectorUrl = '', vectorProtocol: ReturnType<typeof acquireVectorProtocol> | undefined;
  let atlasPanel: Awaited<ReturnType<typeof import('./atlas.ts')['mountPlatformAtlas']>> | undefined;
  let atlasPanelLoading = false, atlasPanelLocale = locale, atlasPanelPno: string | undefined;
  const atlasHistoryPending = new Set<string>();
  const atlasPanelAbort = new AbortController();
  let prioritiesOpen = false, placesListOpen = false, placeListLimit = pageSize;
  const openLayerLegends = new Set<MapLayer>();
  const root = el('section', 'map-platform'); root.setAttribute('aria-label', 'Finland map platform');
  const heading = el('header', 'mp-heading'), tabs = el('nav', 'mp-tabs'), notice = el('p', 'mp-notice');
  const layout = el('div', 'mp-layout'), sidebar = el('aside', 'mp-sidebar'), controls = el('div'), details = el('section', 'mp-details'), list = el('div', 'mp-list');
  sidebar.id = `mp-settings-${++sidebarSequence}`;
  const themeButton = el('button', 'mp-button mp-theme-toggle');
  const settingsButton = el('button', 'mp-button mp-mobile-settings');
  const mapColumn = el('div', 'mp-map-column'), canvas = el('div', 'mp-map'), status = el('p', 'mp-status'); status.setAttribute('role', 'status');
  const mapTools = el('div', 'mp-map-tools'), expandMap = el('button', 'mp-button mp-expand-map');
  const mapActions = el('div', 'mp-map-actions'), sidebarToggle = el('button', 'mp-button');
  const moreTools = el('details', 'mp-more-tools'), moreSummary = el('summary', 'mp-button'), moreActions = el('div', 'mp-more-actions');
  const compareMaps = el('button', 'mp-button mp-compare-maps');
  const inspectCentre = el('button', 'mp-button mp-inspect-centre'), copyMap = el('button', 'mp-button mp-copy-map');
  const inspector = el('section', 'mp-inspector'), mapLink = el('label', 'mp-map-link'), mapLinkText = el('span'), mapLinkValue = el('input');
  const wheelLabel = el('label', 'mp-wheel'), wheelToggle = el('input'), wheelText = el('span');
  const mapSlot = el('div'), expandedMap = el('dialog', 'mp-expanded-map');
  const compass = el('span', 'mp-compass'); compass.innerHTML = compassSvg; compass.setAttribute('aria-hidden', 'true');
  const legend = el('div', 'mp-legend'), sources = el('details', 'mp-sources'), attribution = el('footer', 'mp-attribution');
  const live = el('span', 'mp-sr'); live.setAttribute('aria-live', 'polite');
  const atlasContainer = el('div', 'mp-atlas-workspace'); atlasContainer.hidden = true;
  expandMap.type = sidebarToggle.type = 'button'; expandMap.setAttribute('aria-haspopup', 'dialog');
  wheelToggle.type = 'checkbox'; wheelLabel.append(wheelToggle, wheelText);
  themeButton.type = settingsButton.type = 'button';
  settingsButton.setAttribute('aria-controls', sidebar.id);
  mapActions.append(settingsButton, sidebarToggle, expandMap); mapTools.setAttribute('role', 'group'); mapTools.append(mapActions);
  compareMaps.type = 'button'; compareMaps.setAttribute('aria-haspopup', 'dialog'); mapActions.append(compareMaps);
  inspectCentre.type = copyMap.type = 'button';
  moreActions.append(inspectCentre, copyMap, wheelLabel); moreTools.append(moreSummary, moreActions); mapActions.append(moreTools);
  inspector.hidden = mapLink.hidden = true; mapLinkValue.readOnly = true; mapLinkValue.type = 'url'; mapLink.append(mapLinkText, mapLinkValue);
  mapColumn.append(mapTools, status, canvas, compass, legend, inspector, mapLink); sidebar.append(controls, details, list); layout.append(mapColumn, sidebar); mapSlot.append(layout);
  root.append(heading, tabs, mapSlot, notice, atlasContainer, attribution, sources, live, expandedMap); options.container.append(root);
  const mapTooltip = el('div', 'mp-map-tooltip'); mapTooltip.hidden = true; mapTooltip.setAttribute('role', 'tooltip'); mapColumn.append(mapTooltip);
  const t = () => copy[locale];
  const mt = () => mapCopy[locale];
  const at = () => appearanceCopy[locale];
  const numberFormatters = {
    en: new Intl.NumberFormat('en', { maximumFractionDigits: 1 }),
    fi: new Intl.NumberFormat('fi', { maximumFractionDigits: 1 }),
    sv: new Intl.NumberFormat('sv', { maximumFractionDigits: 1 }),
  };
  function formatValue(value: number, unit: string) {
    const number = value !== 0 && Math.abs(value) < .1
      ? new Intl.NumberFormat(locale, { maximumSignificantDigits: 2 }).format(value)
      : numberFormatters[locale].format(value);
    return `${number}${unit === '%' ? '' : ' '}${unit}`.trim();
  }
  function applyTheme() {
    root.dataset.theme = isDark() ? 'dark' : 'light';
    themeButton.setAttribute('aria-pressed', String(isDark()));
    updateMapAppearance();
    drawLegend();
    if (comparison?.open) comparison.setDark(isDark());
  }
  themeButton.addEventListener('click', () => {
    preferredTheme = isDark() ? 'light' : 'dark';
    try { view?.localStorage.setItem(themePreferenceKey, preferredTheme); } catch { /* Storage is optional. */ }
    applyTheme();
  });
  systemTheme?.addEventListener('change', applyTheme);
  settingsButton.addEventListener('click', () => {
    sidebar.tabIndex = -1;
    sidebar.focus();
  });
  const comparisonLabels = {
    en: { button: 'Compare maps', error: 'Map comparison could not be opened.' },
    fi: { button: 'Vertaile karttoja', error: 'Karttojen vertailua ei voitu avata.' },
    sv: { button: 'Jämför kartor', error: 'Kartjämförelsen kunde inte öppnas.' },
  };
  let comparison: ReturnType<typeof import('./comparison.ts')['mountMapComparison']> | undefined;
  let comparisonLoading = false, comparisonLocale = locale;
  compareMaps.addEventListener('click', () => {
    if (comparisonLoading || comparison?.open || disposed) return;
    comparisonLoading = true; drawMapTools();
    void import('./comparison.ts').then(({ mountMapComparison }) => {
      if (disposed) return;
      comparisonLocale = locale;
      comparison = mountMapComparison(root, compareMaps, { state, locale, amenity, platform, municipalities: municipalities(), fetcher, hydrateAtlas: atlasPanel?.hydrateHistory, dark: isDark() });
    }).catch(() => { if (!disposed) live.textContent = comparisonLabels[locale].error; })
      .finally(() => { comparisonLoading = false; if (!disposed) drawMapTools(); });
  });
  let selectedAddress: { match: AddressMatch; cellId: string } | undefined, addressMarker: maplibregl.Marker | undefined;
  let walkingProfile: WalkingProfile = 'standard', walkingCoverageOpen = false;
  function syncAddressMarker() {
    addressMarker?.remove(); addressMarker = undefined;
    if (!selectedAddress || !map || !mapLoaded) return;
    const pin = el('span', 'mp-address-marker'); pin.setAttribute('aria-hidden', 'true');
    addressMarker = new maplibregl.Marker({ element: pin }).setLngLat(selectedAddress.match.coordinates).addTo(map);
  }
  const addressSearch = options.addressSearch && mountAddressSearch(options.addressSearch,
    (address, signal) => resolveAddressCoverage(amenity, address, signal, (catalog, code, signal) => loadMunicipality(catalog, code, signal, fetcher)),
    (match, coverage) => {
      if (coverage.state !== 'sampled' && coverage.state !== 'withheld') {
        if (selectedAddress) { selectedAddress = undefined; syncAddressMarker(); setState({ featureId: null }); }
        return;
      }
      if (coverage.data !== amenity) {
        amenity = coverage.data; amenityDataFailed = false;
        (map?.getSource('mp-context') as GeoJSONSource | undefined)?.setData(amenity.context);
      }
      const { cell_id: cellId, municipality_code: municipalityCode } = coverage.cell.properties;
      selectedAddress = { match, cellId };
      setState({ domain: 'amenity', municipalityCode, featureId: cellId, metricId: null, showPrimaryLayer: true });
      syncMapDecorations(); syncAddressMarker();
      if (mapLoaded) fitGeometry(coverage.cell.geometry);
      details.tabIndex = -1;
      details.focus();
    });
  const et = () => evidenceCopy[locale];
  function drawMapTools() {
    mapTools.setAttribute('aria-label', mt().tools);
    expandedMap.setAttribute('aria-label', mt().tools);
    expandMap.textContent = expandedMap.open ? mt().exit : mt().expand;
    sidebarToggle.hidden = !expandedMap.open;
    sidebarToggle.textContent = sidebar.hidden ? mt().showSidebar : mt().hideSidebar;
    sidebarToggle.setAttribute('aria-expanded', String(!sidebar.hidden));
    settingsButton.textContent = at().settings;
    moreSummary.textContent = at().more;
    settingsButton.hidden = !!expandedMap.open;
    sidebar.setAttribute('aria-label', at().settings);
    wheelText.textContent = mt().wheel;
    wheelToggle.checked = state.scrollZoom;
    wheelToggle.disabled = mapFailed;
    expandMap.disabled = mapFailed && !expandedMap.open;
    compareMaps.textContent = comparisonLabels[locale].button;
    compareMaps.disabled = comparisonLoading || (state.domain === 'amenity'
      ? !amenity || !(amenity.catalog || amenity.cells.features.length)
      : !(platform?.domainCoverage?.[state.domain]?.feature_count || platform?.features.some(row => row.domain === state.domain)));
    if (comparison?.open && comparisonLocale !== locale) { comparisonLocale = locale; comparison.setLocale(locale); }
    inspectCentre.textContent = et().inspect; inspectCentre.disabled = !mapLoaded || mapFailed;
    copyMap.textContent = et().copy; mapLinkText.textContent = et().copyFallback;
  }
  expandMap.addEventListener('click', () => {
    if (expandedMap.open) { expandedMap.close(); return; }
    mapSlot.style.minHeight = `${layout.offsetHeight}px`;
    expandedMap.append(layout);
    expandedMap.showModal();
    drawMapTools();
    map?.resize();
    expandMap.focus({ preventScroll: true });
  });
  expandedMap.addEventListener('close', () => {
    if (disposed) return;
    mapSlot.append(layout);
    mapSlot.style.minHeight = '';
    sidebar.hidden = false; layout.classList.toggle('mp-map-only', false);
    drawMapTools();
    map?.resize();
    expandMap.focus({ preventScroll: true });
  });
  sidebarToggle.addEventListener('click', () => {
    sidebar.hidden = !sidebar.hidden;
    layout.classList.toggle('mp-map-only', sidebar.hidden);
    drawMapTools(); map?.resize();
  });
  wheelToggle.addEventListener('change', () => setState({ scrollZoom: wheelToggle.checked }));
  inspectCentre.addEventListener('click', () => {
    if (!mapLoaded || !map) return;
    moreTools.open = false;
    inspectHits(mapHits(new maplibregl.Point(canvas.clientWidth / 2, canvas.clientHeight / 2)), true);
  });
  copyMap.addEventListener('click', async () => {
    if (!mapLink.hidden) { mapLink.hidden = true; return; }
    const href = writePlatformState(new URL(document.defaultView?.location.href ?? document.baseURI), state).href;
    try {
      const clipboard = document.defaultView?.navigator.clipboard;
      if (!clipboard) throw new Error('Clipboard unavailable');
      await clipboard.writeText(href);
      if (!disposed) { copyMap.textContent = et().copied; live.textContent = et().copied; }
    } catch {
      if (disposed) return;
      moreTools.open = false;
      mapLink.hidden = false; mapLinkValue.value = href; mapLinkValue.focus(); mapLinkValue.select();
    }
  });
  mapLink.addEventListener('keydown', event => { if (event.key === 'Escape') { mapLink.hidden = true; moreSummary.focus(); } });
  function dismissHoverOnEscape(event: KeyboardEvent) {
    if (event.key !== 'Escape') return;
    if (moreTools.open && (moreTools.contains(document.activeElement) || document.activeElement === canvas)) {
      moreTools.open = false; moreSummary.focus(); event.preventDefault(); return;
    }
    if (mapTooltip.hidden) return;
    dismissedHover = lastHover; hideMapHover(); event.preventDefault();
  }
  document.addEventListener?.('keydown', dismissHoverOnEscape);
  mapTooltip.addEventListener('pointerenter', () => clearTimeout(hoverLeaveTimer));
  mapTooltip.addEventListener('pointerleave', deferHoverExit);
  const getState = (): PlatformState => structuredClone(state);
  const mapResolution = () => (map?.getZoom() ?? state.camera?.[2] ?? 0) >= 12 ? 'h3_r9' as const : 'h3_r8' as const;
  const needsLivabilityResolution = () => state.domain === 'livability' || domainShown('livability');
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
        void atlasPanel.hydrateHistory(current.features).then(() => { if (!disposed && platform === current) { atlasHistoryRevision++; draw(); } }).catch(() => { if (!disposed && platform === current) { dataError = true; drawStatus(); } }).finally(() => atlasHistoryPending.delete(key));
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
    if (state.domain === 'amenity') {
      if (state.metricId && !CATEGORIES.some(category => category === state.metricId)) state.metricId = null;
      return;
    }
    if (!platform || platform.catalog && platform.loadedMunicipalityCode !== state.municipalityCode) return;
    const rows = features();
    const available = metrics();
    if (available.some(m => m.id === state.metricId)) return;
    const eligible = available.filter(m => !m.enriched_only || rows.some(row => row.tier !== 'core'));
    state.metricId = eligible.some(m => m.direction !== 'neutral' && m.default_weight > 0)
      ? null
      : eligible.find(m => rows.some(row => values(row)[m.id] != null))?.id ?? eligible[0]?.id ?? null;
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
  function displayedRows(domain: 'atlas' | 'livability') {
    const resolution = mapResolution();
    return features(domain).filter(f => !f.spatial_resolution?.startsWith('h3_') || f.spatial_resolution === resolution);
  }
  function currentAmenityRegion() {
    return !!amenity && (!amenity.catalog || !!amenity.manifest.pilot_codes?.includes(state.municipalityCode ?? ''));
  }
  function displayedCells() {
    return currentAmenityRegion() ? amenity!.cells.features.filter(f => !state.municipalityCode || f.properties.municipality_code === state.municipalityCode) : [];
  }
  function values(feature: PlatformRow, year = state.year): Record<string, number | null> {
    return year === null || feature.domain !== 'atlas' ? feature.metrics : feature.years?.[String(year)] ?? {};
  }
  function mappedMetric(domain: MapDomain, domainMetrics: PlatformMetric[]) {
    if (domain === state.domain) return domainMetrics.find(m => m.id === state.metricId);
    return domainMetrics.every(m => m.direction === 'neutral') ? domainMetrics[0] : undefined;
  }
  function score(feature: PlatformRow, domainMetrics = metrics(feature.domain), metric: PlatformMetric | null | undefined = mappedMetric(feature.domain, domainMetrics), year = state.year, weights = state.weights): number | null {
    if (metric) {
      if (feature.tier === 'core' && metric.enriched_only) return null;
      return normalizeMetric(values(feature, year)[metric.id], metric.direction === 'neutral' ? { ...metric, direction: 'higher_is_better' } : metric);
    }
    if (metric === undefined && feature.domain === state.domain && state.metricId) return null;
    const eligible = feature.tier === 'core' ? domainMetrics.filter(m => !m.enriched_only) : domainMetrics;
    return qualityIndex(values(feature, year), eligible, weights);
  }
  function amenityUnmeasured(feature: AmenityCell) { return feature.properties.land_context !== 'residential_mixed'; }
  function amenityScore(feature: AmenityCell, metricId = state.domain === 'amenity' ? state.metricId : null): number | null {
    if (amenityUnmeasured(feature)) return null;
    if (!metricId) return feature.properties.score;
    const category = metricId as typeof CATEGORIES[number];
    const value = feature.properties.category_scores?.[category] ?? amenity?.details[feature.properties.cell_id]?.categories[category]?.score;
    return value === undefined ? null : value * 100;
  }
  function fitGeometry(geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon, maxZoom = 14) {
    const coordinates = geometry.type === 'Polygon' ? geometry.coordinates.flat() : geometry.coordinates.flat(2);
    if (!coordinates.length) return;
    let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
    for (const [lng, lat] of coordinates) { west = Math.min(west, lng); south = Math.min(south, lat); east = Math.max(east, lng); north = Math.max(north, lat); }
    map?.fitBounds([[west, south], [east, north]], { padding: 50, maxZoom, duration: 0 });
  }
  function fitSelection() {
    if (!mapLoaded) return;
    const place = state.domain === 'amenity' ? amenity?.places.find(p => p.id === state.featureId) : null;
    if (place) { map?.easeTo({ center: place.coordinates, zoom: 14, duration: 0 }); return; }
    const feature = features().find(f => f.id === state.featureId);
    const cell = state.domain === 'amenity' ? amenity?.cells.features.find(f => f.properties.cell_id === state.featureId) : null;
    if (feature?.geometry || cell) { fitGeometry((feature?.geometry ?? cell!.geometry), feature?.spatial_resolution === 'h3_r8' ? 11 : 14); return; }
    if (feature?.center) { map?.easeTo({ center: feature.center, zoom: feature.spatial_resolution === 'h3_r9' ? 14 : 11, duration: 0 }); return; }
    const vector = platform?.vectorSources?.find(v => v.municipality_code === state.municipalityCode);
    if (state.domain === 'livability' && vector) { const b = vector.bounds; map?.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 30, maxZoom: 12, duration: 0 }); return; }
    const bounds = amenity?.manifest.focus_bounds?.[state.municipalityCode ?? ''] ?? amenity?.municipalities.find(m => m.code === state.municipalityCode)?.bounds;
    if (bounds) map?.fitBounds([[bounds[0], bounds[1]], [bounds[2], bounds[3]]], { padding: 30, maxZoom: 12, duration: 0 });
    else if (features()[0]?.geometry) fitGeometry(features()[0].geometry!);
  }
  function paint(value: ExpressionSpecification = ['get', 'score'], coverage = false): ExpressionSpecification {
    const stops = (state.presentation === 'playful' ? mapTheme.stops : scoreStops).flat();
    const colors = basemap();
    const scoreColor = ['case', ['<', ['coalesce', value, -1], 0], colors.missing, ['interpolate', ['linear'], ['coalesce', value, 0], ...stops]] as ExpressionSpecification;
    return coverage ? ['case', ['==', ['get', 'unmeasured'], true], colors.unmeasured, scoreColor] : scoreColor;
  }
  function placesShown() {
    return state.showPlaces || (state.domain === 'amenity' && state.showPrimaryLayer && amenity?.manifest.kind === 'source_preview');
  }
  function layerOpacity(layer: MapLayer) {
    return state.layerOpacity[layer] ?? (layer === 'places' ? 1 : layer === state.domain ? .8 : layer === 'amenity' ? .18 : .28);
  }
  function domainShown(domain: MapDomain) {
    return domain === state.domain ? state.showPrimaryLayer : state.overlays.includes(domain);
  }
  function orderedLayers(): MapLayer[] {
    const defaults: MapLayer[] = [...DOMAINS.filter(domain => domain !== state.domain), state.domain, 'places'];
    return [...new Set([...state.layerOrder, ...defaults])];
  }
  function rasterSurface() {
    if (state.domain !== 'amenity' || state.presentation !== 'playful' || !currentAmenityRegion() || !amenity) return;
    const metric = state.metricId ?? 'access';
    const artifact = amenity.manifest.artifacts[`surface_${metric}`], coordinates = amenity.manifest.surface_coordinates;
    if (artifact && coordinates) return { artifact, coordinates, manifestUrl: amenity.manifestUrl, key: `${amenity.manifest.release_id}:${metric}` };
  }
  function scoreHeatHasData() {
    if (state.domain === 'amenity') return displayedCells().some(f => (amenityScore(f) ?? 0) > 0 && heatPoint(f.geometry));
    const domainMetrics = metrics();
    return displayedRows(state.domain).some(f => (score(f, domainMetrics) ?? 0) > 0 && (f.center || f.geometry && heatPoint(f.geometry)));
  }
  function expectsRasterSurface() {
    const surface = rasterSurface();
    return !!surface && !(surface.key === surfaceKey && surfaceFailed);
  }
  function heatmapAvailable() { return expectsRasterSurface() || scoreHeatHasData(); }
  function usesScoreHeatmap() { return state.renderMode === 'heatmap' && !expectsRasterSurface() && (mapLoaded ? scoreHeatAvailable : scoreHeatHasData()); }
  function heatPoint(geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon) {
    const cached = heatPoints.get(geometry);
    if (cached) return cached;
    const coordinates = polygonPoint(geometry);
    if (coordinates) heatPoints.set(geometry, coordinates);
    return coordinates;
  }
  function syncVectorSource() {
    if (!map) return;
    const ref = domainShown('livability') ? platform?.vectorSources?.find(v => v.municipality_code === state.municipalityCode) : undefined;
    if ((ref?.url ?? '') === vectorUrl) return;
    map.removeLayer('mp-livability-outline'); map.removeLayer('mp-livability-fill'); map.removeSource('mp-livability');
    sourceInputs.delete('mp-livability'); layerOrderKey = '';
    for (const key of styleProperties.keys()) if (key.startsWith('mp-livability-')) styleProperties.delete(key);
    if (mapFailed) { mapFailed = false; drawStatus(); }
    if (ref && !vectorProtocol) vectorProtocol = acquireVectorProtocol(maplibregl);
    vectorProtocol?.use(ref); vectorUrl = ref?.url ?? '';
    map.addSource('mp-livability', ref ? { type: 'vector', tiles: [`pmtiles://${ref.url}/{z}/{x}/{y}`], minzoom: ref.minzoom, maxzoom: ref.maxzoom, bounds: ref.bounds, promoteId: 'id' } : { type: 'geojson', data: empty() });
    const sourceLayer = ref ? { 'source-layer': ref.source_layer } : {};
    map.addLayer({ id: 'mp-livability-fill', type: 'fill', source: 'mp-livability', ...sourceLayer, paint: { 'fill-color': paint(), 'fill-opacity': .8 } });
    map.addLayer({ id: 'mp-livability-outline', type: 'line', source: 'mp-livability', ...sourceLayer, paint: { 'line-color': '#159eaf', 'line-width': 1 } });
  }
  function sourceChanged(id: string, inputs: readonly unknown[]) {
    const previous = sourceInputs.get(id);
    if (previous?.length === inputs.length && inputs.every((value, index) => previous[index] === value)) return false;
    sourceInputs.set(id, inputs);
    return true;
  }
  function updateMap() {
    if (!mapLoaded || !map) return;
    renderedResolution = mapResolution();
    syncVectorSource();
    const code = state.municipalityCode;
    const amenityMetric = state.domain === 'amenity' ? state.metricId : null;
    const setGeoJSON = (id: string, features: GeoJSON.Feature[]) => {
      (map!.getSource(id) as GeoJSONSource).setData({ type: 'FeatureCollection', features });
    };
    if (sourceChanged('mp-amenity', [amenity, code, amenityMetric])) {
      cellLookup.clear();
      setGeoJSON('mp-amenity', displayedCells().map(f => {
        const id = f.properties.cell_id;
        cellLookup.set(id, f);
        return { ...f, properties: { id, score: amenityScore(f), unmeasured: amenityUnmeasured(f) } };
      }));
    }
    if (placesShown() && sourceChanged('mp-place-data', [amenity, code, amenityMetric])) {
      placeLookup.clear();
      const places = currentAmenityRegion() ? amenity!.places.filter(p => (!code || p.municipality_code === code) && (!amenityMetric || (p.categories ?? [p.category]).includes(amenityMetric as typeof CATEGORIES[number]))) : [];
      setGeoJSON('mp-place-data', places.map(p => {
        placeLookup.set(p.id, p);
        return { type: 'Feature', geometry: { type: 'Point', coordinates: p.coordinates }, properties: { id: p.id } };
      }));
    }
    const weights = JSON.stringify(state.weights);
    const domainInputs = (domain: 'atlas' | 'livability') => [
      platform, code, state.domain === domain, state.domain === domain ? state.metricId : null, weights,
      ...(domain === 'atlas' ? [state.year, atlasHistoryRevision] : [renderedResolution, vectorUrl]),
    ];
    for (const domain of ['atlas', 'livability'] as const) {
      const id = `mp-${domain}`;
      if (!sourceChanged(id, domainInputs(domain))) continue;
      const rows = displayedRows(domain);
      rowLookup[domain] = new Map(rows.map(row => [row.id, row]));
      if (domain === 'livability' && vectorUrl) continue;
      const domainMetrics = metrics(domain), metric = mappedMetric(domain, domainMetrics);
      setGeoJSON(id, rows.flatMap(f => f.geometry ? [{ type: 'Feature', id: f.id, geometry: f.geometry, properties: { id: f.id, score: score(f, domainMetrics, metric) } }] : []));
    }
    const useHeat = state.renderMode === 'heatmap' && state.showPrimaryLayer && !expectsRasterSurface();
    const heatInputs = !useHeat ? [false] : (state.domain === 'amenity' ? [state.domain, amenity, code, amenityMetric] : [state.domain, ...domainInputs(state.domain)]);
    if (sourceChanged('mp-score-heat', heatInputs)) {
      const selectedHeat: GeoJSON.Feature<GeoJSON.Point>[] = [];
      const addHeatPoint = (value: number | null, geometry?: GeoJSON.Polygon | GeoJSON.MultiPolygon, center?: GeoJSON.Position) => {
        if (value === null || value === 0) return;
        const coordinates = center ?? (geometry && heatPoint(geometry));
        if (coordinates) selectedHeat.push({ type: 'Feature', geometry: { type: 'Point', coordinates }, properties: { score: value } });
      };
      if (useHeat && state.domain === 'amenity') {
        for (const cell of cellLookup.values()) addHeatPoint(amenityScore(cell), cell.geometry);
      } else if (useHeat && state.domain !== 'amenity') {
        const domainMetrics = metrics(), metric = mappedMetric(state.domain, domainMetrics);
        for (const row of rowLookup[state.domain].values()) addHeatPoint(score(row, domainMetrics, metric), row.geometry, row.center);
      }
      setGeoJSON('mp-score-heat', selectedHeat);
      scoreHeatAvailable = selectedHeat.length > 0;
    }
    orderMapLayers();
    void updateSurface();
    updateMapAppearance();
  }
  function orderMapLayers() {
    if (!map) return;
    const layers = orderedLayers(), raster = !!map.getLayer('mp-heat');
    const roadsOnTop = raster && state.showPrimaryLayer && state.renderMode === 'heatmap' && expectsRasterSurface();
    const next = [state.domain, raster, roadsOnTop, ...layers].join(':');
    if (next === layerOrderKey) return;
    layerOrderKey = next;
    map.moveLayer('mp-roads', 'mp-amenity-fill');
    for (const layer of layers) {
      if (layer === 'places') { map.moveLayer('mp-places'); continue; }
      map.moveLayer(`mp-${layer}-fill`);
      if (layer === 'amenity' && raster) {
        map.moveLayer('mp-heat');
        if (roadsOnTop) map.moveLayer('mp-roads');
      }
      if (layer === state.domain) map.moveLayer('mp-score-heat');
      map.moveLayer(`mp-${layer}-outline`);
    }
  }
  function updateMapAppearance() {
    if (!mapLoaded || !map) return;
    const colors = basemap();
    const setStyle = (id: string, property: Parameters<LibreMap['setPaintProperty']>[1] | 'visibility', value: ExpressionSpecification | string | number) => {
      const key = `${id}:${property}`, signature = Array.isArray(value) ? JSON.stringify(value) : value;
      if (styleProperties.get(key) === signature) return;
      styleProperties.set(key, signature);
      if (property === 'visibility') map!.setLayoutProperty(id, property, value as 'visible' | 'none');
      else map!.setPaintProperty(id, property, value);
    };
    const showHeat = usesScoreHeatmap() && state.showPrimaryLayer && layerOpacity(state.domain) > 0;
    const showRaster = surfaceVisible && state.showPrimaryLayer && layerOpacity('amenity') > 0;
    setStyle('mp-background', 'background-color', colors.water);
    setStyle('mp-land', 'fill-color', colors.land);
    setStyle('mp-roads', 'line-color', colors.road);
    setStyle('mp-roads', 'line-opacity', state.presentation === 'playful' ? .55 : .38);
    setStyle('mp-score-heat', 'visibility', showHeat ? 'visible' : 'none');
    setStyle('mp-score-heat', 'heatmap-opacity', layerOpacity(state.domain));
    setStyle('mp-score-heat', 'heatmap-intensity', state.domain === 'amenity' ? .55 : 1);
    if (map.getLayer('mp-heat')) {
      setStyle('mp-heat', 'visibility', showRaster ? 'visible' : 'none');
      setStyle('mp-heat', 'raster-opacity', layerOpacity('amenity'));
    }
    for (const domain of DOMAINS) {
      const active = state.domain === domain, opacity = layerOpacity(domain);
      const visibility = domainShown(domain) && opacity > 0 ? 'visible' : 'none';
      const heat = active && (showHeat || showRaster);
      const domainMetrics = metrics(domain);
      setStyle(`mp-${domain}-fill`, 'visibility', visibility);
      setStyle(`mp-${domain}-outline`, 'visibility', visibility);
      setStyle(`mp-${domain}-fill`, 'fill-color', paint(domain === 'livability' && vectorUrl ? vectorScoreExpression(domainMetrics, mappedMetric(domain, domainMetrics)?.id ?? null, state.weights, rowLookup.livability.values().next().value?.tier === 'core') : undefined, domain === 'amenity'));
      setStyle(`mp-${domain}-fill`, 'fill-opacity', heat ? 0 : opacity);
      setStyle(`mp-${domain}-outline`, 'line-color', colors.outline);
      setStyle(`mp-${domain}-outline`, 'line-opacity', opacity);
      setStyle(`mp-${domain}-outline`, 'line-width', ['case', ['==', ['get', 'id'], active ? state.featureId ?? '' : ''], 3, heat ? 0 : domain === 'amenity' ? .35 : 1]);
    }
    const placeOpacity = layerOpacity('places');
    setStyle('mp-places', 'visibility', placesShown() && placeOpacity > 0 ? 'visible' : 'none');
    setStyle('mp-places', 'circle-opacity', placeOpacity);
    setStyle('mp-places', 'circle-stroke-opacity', placeOpacity);
    if (map.cooperativeGestures.isEnabled() === state.scrollZoom) {
      if (state.scrollZoom) map.cooperativeGestures.disable();
      else map.cooperativeGestures.enable();
    }
    const nextMarkerStyle = [state.presentation, state.municipalityCode, state.domain, state.metricId, state.showPrimaryLayer, layerOpacity('amenity')].join(':');
    if (nextMarkerStyle !== markerStyle) {
      if (nextMarkerStyle.split(':', 1)[0] !== markerStyle.split(':', 1)[0]) for (const entry of mapMarkers) entry.width = undefined;
      markerStyle = nextMarkerStyle;
      for (const entry of mapMarkers) if (entry.oasis) entry.marker.getElement().style.opacity = String(layerOpacity('amenity'));
      arrangeMarkers();
    }
  }
  function mapHits(point: Point): MapHit[] {
    const layers = DOMAINS.filter(d => domainShown(d) && layerOpacity(d) > 0).map(d => `mp-${d}-fill`);
    if (placesShown() && layerOpacity('places') > 0) layers.push('mp-places');
    if (!layers.length) return [];
    const hits: MapHit[] = [], seen = new Set<string>();
    for (const feature of map?.queryRenderedFeatures(point, { layers }) ?? []) {
      const id = feature.properties.id;
      const layer = feature.layer.id === 'mp-places' ? 'places' : DOMAINS.find(d => feature.layer.id === `mp-${d}-fill`);
      if (typeof id !== 'string' || !layer) continue;
      const key = `${layer}:${id}`;
      if (seen.has(key)) continue;
      const lookup = layer === 'places' ? placeLookup : layer === 'amenity' ? cellLookup : rowLookup[layer];
      if (!lookup.has(id)) continue;
      hits.push({ layer, id }); seen.add(key);
    }
    return hits;
  }
  function mapHitSummary({ layer, id }: MapHit) {
    if (layer === 'places') {
      const place = placeLookup.get(id);
      if (!place) return;
      return { name: displayName(place.names, locale), data: (place.categories ?? [place.category]).map(category => categoryNames[locale][category]).join(' · ') };
    }
    if (layer === 'amenity') {
      const cell = cellLookup.get(id);
      if (!cell) return;
      const metric = state.domain === 'amenity' && state.metricId ? categoryNames[locale][state.metricId as typeof CATEGORIES[number]] : undefined;
      const value = amenityScore(cell);
      return { name: cell.properties.nearby_name ?? id, data: `${metric ?? t().score} · ${value === null ? amenityUnmeasured(cell) ? et().unmeasured : t().noData : `${Math.round(value)} / 100`}` };
    }
    const feature = rowLookup[layer].get(id);
    if (!feature) return;
    const metric = mappedMetric(layer, metrics(layer));
    const value = metric ? values(feature)[metric.id] : score(feature);
    const units = metric ? metric.unit : '/ 100';
    const formatted = value == null ? t().noData : formatValue(value, units);
    return { name: [feature.pno, displayName(feature.names, locale)].filter(Boolean).join(' '), data: `${metric?.labels[locale] ?? t().quality} · ${formatted}` };
  }
  function hideMapHover() {
    clearTimeout(hoverLeaveTimer);
    if (hoverFrame !== undefined) { view?.cancelAnimationFrame(hoverFrame); hoverFrame = undefined; }
    const mapCanvas = map?.getCanvas();
    if (mapCanvas) mapCanvas.style.cursor = '';
    mapTooltip.hidden = true;
    lastHover = '';
  }
  function deferHoverExit() {
    clearTimeout(hoverLeaveTimer);
    hoverLeaveTimer = setTimeout(() => { dismissedHover = ''; hideMapHover(); }, 220);
  }
  function showMapHover(hits: MapHit[], point: Point) {
    if (!map || !hits.length) { if (mapTooltip.hidden) dismissedHover = ''; else deferHoverExit(); return; }
    clearTimeout(hoverLeaveTimer);
    const key = JSON.stringify(hits);
    if (key === lastHover || key === dismissedHover) return;
    dismissedHover = '';
    mapTooltip.replaceChildren();
    for (const hit of hits.slice(0, 4)) {
      const summary = mapHitSummary(hit);
      if (!summary) continue;
      const row = el('div');
      row.append(el('span', 'mp-map-tooltip-layer', layerName(hit.layer)), el('strong', '', summary.name), el('span', '', summary.data));
      mapTooltip.append(row);
    }
    lastHover = key;
    mapTooltip.hidden = !mapTooltip.children.length;
    if (mapTooltip.hidden) return;
    map.getCanvas().style.cursor = 'pointer';
    const gap = 12, width = mapTooltip.offsetWidth, height = mapTooltip.offsetHeight;
    const offsetX = point.x + gap + width <= canvas.clientWidth ? point.x + gap : point.x - width - gap;
    const offsetY = point.y + gap + height <= canvas.clientHeight ? point.y + gap : point.y - height - gap;
    mapTooltip.style.left = `${canvas.offsetLeft + Math.max(4, offsetX)}px`;
    mapTooltip.style.top = `${canvas.offsetTop + Math.max(4, offsetY)}px`;
  }
  function inspectHits(hits: MapHit[], keyboard = false) {
    inspectionHits = hits; inspectorDismissed = false; centreWasEmpty = keyboard && !hits.length;
    if (hits[0]) selectMapHit(hits[0]); else drawInspection();
    if (keyboard && !inspector.hidden) inspector.querySelector<HTMLElement>('[data-focus-key="dismiss-inspection"]')?.focus({ preventScroll: true });
  }
  function selectMapHit({ layer, id }: MapHit) {
    inspectorDismissed = false; centreWasEmpty = false;
    const domain = layer === 'places' ? 'amenity' : layer;
    if (domain === state.domain) { setState({ featureId: id }, false); return; }
    setState({
      domain, featureId: id, showPrimaryLayer: domainShown(domain),
      overlays: state.showPrimaryLayer ? [...state.overlays, state.domain] : state.overlays.filter(d => d !== state.domain),
    }, false);
  }
  function inspectionReference(): MapPin | undefined {
    if (!state.featureId) return;
    const layer = state.domain === 'amenity' && amenity?.places.some(place => place.id === state.featureId) ? 'places' : state.domain;
    return { layer, id: state.featureId, metricId: layer === 'places' ? null : state.metricId, year: layer === 'atlas' ? state.year : null,
      ...(!state.metricId && (layer === 'atlas' || layer === 'livability') ? { weights: state.weights } : {}),
    };
  }
  function readEvidence(reference: MapPin): MapEvidence | undefined {
    const { layer, id, metricId, year } = reference;
    const common = { layer, area_id: id, measure_id: metricId, representative_coordinates: null, observation_year: null };
    if (layer === 'amenity' || layer === 'places') {
      if (!amenity) return;
      const manifest = amenity.manifest;
      const release = {
        release_id: manifest.release_id, release_date: manifest.source_date ?? null,
        publication_state: manifest.kind === 'fixture' ? 'fixture' : manifest.publication_state,
        source_vintages: manifest.source_date ? [manifest.source_date] : [],
        sources: manifest.attribution.map(({ label, url, licence }) => ({ name: label, url, license: licence })),
      };
      if (layer === 'places') {
        const place = placeLookup.get(id) ?? amenity.places.find(place => place.id === id);
        if (!place) return;
        return { ...common, ...release, area_name: displayName(place.names, locale), municipality_code: place.municipality_code,
          measure_name: (place.categories ?? [place.category]).map(category => categoryNames[locale][category]).join(' · '),
          value: null, unit: '', normalized_score: null, coverage: 'inventory', spatial_resolution: 'point',
          coverage_notes: [...manifest.limitations, `Source feature: ${place.source_id}`], geometry: { type: 'Point', coordinates: place.coordinates },
        };
      }
      const cell = cellLookup.get(id) ?? displayedCells().find(f => f.properties.cell_id === id);
      if (!cell) return;
      const category = CATEGORIES.find(category => category === metricId);
      const value = amenityScore(cell, metricId);
      return { ...common, ...release, area_name: cell.properties.nearby_name ?? id, municipality_code: cell.properties.municipality_code,
        measure_name: category ? categoryNames[locale][category] : t().score, value, unit: 'score_0_100', normalized_score: value,
        coverage: value !== null ? 'observed' : amenityUnmeasured(cell) ? 'unmeasured' : 'missing', spatial_resolution: manifest.grid_m ? `${manifest.grid_m} m grid` : null,
        coverage_notes: [...manifest.limitations, `Land context: ${cell.properties.land_context}`, `Cell quality: ${cell.properties.quality}`], geometry: cell.geometry,
      };
    }
    const row = rowLookup[layer].get(id) ?? platform?.features.find(f => f.domain === layer && f.id === id);
    if (!row || !platform) return;
    const domainMetrics = metrics(layer), metric = domainMetrics.find(m => m.id === metricId);
    const weights = reference.weights ?? state.weights;
    const normalized = metricId && !metric ? null : score(row, domainMetrics, metric ?? null, year, weights);
    const value = metricId ? metric && (row.tier !== 'core' || !metric.enriched_only) ? values(row, year)[metric.id] ?? null : null : normalized;
    const selectedMetrics = metric ? [metric] : domainMetrics.filter(m => m.direction !== 'neutral' && (row.tier !== 'core' || !m.enriched_only) && (weights[m.id] ?? m.default_weight) > 0);
    const vintages = [...new Set(selectedMetrics.flatMap(m => m.vintage ? [m.vintage] : []))];
    const coverage = platform.domainCoverage?.[layer];
    const boundary = layer === 'atlas' ? platform.atlasWorkspace?.geometry_release_id : undefined;
    return { ...common, area_name: [row.pno, displayName(row.names, locale)].filter(Boolean).join(' '), municipality_code: row.municipality_code,
      measure_name: metric?.labels[locale] ?? t().quality, observation_year: year ?? (layer === 'atlas' && metric?.vintage && /^\d{4}$/.test(metric.vintage) ? Number(metric.vintage) : null),
      value, unit: metric?.unit ?? 'score_0_100', normalized_score: normalized, coverage: value === null ? 'missing' : 'observed',
      spatial_resolution: row.spatial_resolution ?? metric?.resolution ?? null, source_vintages: vintages,
      release_id: platform.catalog?.manifest.release_id ?? null, release_date: platform.generated_at, publication_state: coverage?.publication_state ?? platform.publication_state,
      coverage_notes: [...(coverage?.limitations ?? platform.limitations), ...(boundary ? [`Geography release: ${boundary}`] : []), ...(!row.geometry ? ['Area geometry is not present in the verified feature index. Representative coordinates are supplied when available.'] : [])],
      sources: [...new Map(selectedMetrics.map(m => [m.source.url, m.source])).values()], representative_coordinates: row.center ?? null, geometry: row.geometry ?? null,
      ...(!metricId ? { model_weights: Object.fromEntries(selectedMetrics.map(m => [m.id, weights[m.id] ?? m.default_weight])) } : {}),
    };
  }
  function zoomToEvidence(data: MapEvidence) {
    if (!mapLoaded || !map) return;
    const maxZoom = data.spatial_resolution === 'h3_r8' ? 11 : 14;
    if (data.geometry?.type === 'Polygon' || data.geometry?.type === 'MultiPolygon') { fitGeometry(data.geometry, maxZoom); return; }
    const center = data.geometry?.type === 'Point' ? data.geometry.coordinates : data.representative_coordinates;
    if (center) map.easeTo({ center: [center[0], center[1]], zoom: maxZoom, duration: 0 });
  }
  function drawInspection() {
    inspector.replaceChildren(); inspector.setAttribute('aria-label', et().inspected);
    const selected = inspectorDismissed ? undefined : inspectionReference();
    const selectedData = selected ? readEvidence(selected) : undefined;
    const pinKey = JSON.stringify(state.pin);
    if (state.pin && pinnedEvidence?.key !== pinKey) {
      const data = readEvidence(state.pin);
      pinnedEvidence = data ? { key: pinKey, data } : undefined;
    }
    inspector.hidden = !state.pin && !selectedData && !centreWasEmpty;
    if (inspector.hidden) return;
    function button(label: string, action: () => void, focusKey: string) {
      const control = el('button', 'mp-button', label); control.type = 'button'; control.dataset.focusKey = focusKey;
      control.addEventListener('click', action); return control;
    }
    function evidenceRow(data: MapEvidence, pinned: boolean, reference: MapPin) {
      const row = el('div', 'mp-inspector-evidence');
      const formatted = data.value === null ? data.coverage === 'unmeasured' ? et().unmeasured : et().noData : formatValue(data.value, data.unit === 'score_0_100' ? '/ 100' : data.unit);
      row.append(el('strong', '', data.area_name), el('p', '', data.coverage === 'inventory' ? data.measure_name : `${data.measure_name} · ${formatted}`));
      const actions = el('div', 'mp-inspector-actions'), suffix = pinned ? 'pin' : 'selected';
      if (pinned) actions.append(button(et().unpin, () => { pinnedEvidence = undefined; setState({ pin: null }); (inspector.querySelector<HTMLElement>('[data-focus-key="pin-evidence"]') ?? moreSummary).focus(); }, 'unpin-evidence'));
      else actions.append(button(et().pin, () => { setState({ pin: reference }); inspector.querySelector<HTMLElement>('[data-focus-key="unpin-evidence"]')?.focus(); }, 'pin-evidence'));
      if (mapLoaded && (data.geometry || data.representative_coordinates)) actions.append(button(et().zoom, () => zoomToEvidence(data), `zoom-${suffix}`));
      actions.append(button(et().exportCsv, () => downloadEvidence(data, 'csv'), `csv-${suffix}`), button(et().exportGeoJson, () => downloadEvidence(data, 'geojson'), `geojson-${suffix}`));
      row.append(actions); return row;
    }
    const header = el('div', 'mp-inspector-header');
    header.append(el('h3', '', state.pin ? et().pinned : et().inspected));
    if (!inspectorDismissed && (selectedData || centreWasEmpty || inspectionHits.length > 1)) header.append(button(et().dismiss, () => { inspectorDismissed = true; centreWasEmpty = false; inspectionHits = []; drawInspection(); moreSummary.focus(); }, 'dismiss-inspection'));
    inspector.append(header);
    if (state.pin) {
      if (pinnedEvidence) inspector.append(evidenceRow(pinnedEvidence.data, true, state.pin));
      else inspector.append(el('p', '', et().pinUnavailable), button(et().unpin, () => { setState({ pin: null }); moreSummary.focus(); }, 'unpin-evidence'));
    }
    if (selectedData && selected && pinKey !== JSON.stringify(selected)) inspector.append(evidenceRow(selectedData, false, selected));
    if (centreWasEmpty) inspector.append(el('p', '', et().noHit));
    if (!inspectorDismissed && inspectionHits.length > 1) {
      const choices = el('fieldset', 'mp-inspector-matches'); choices.append(el('legend', '', et().matches));
      for (const [index, hit] of inspectionHits.entries()) {
        const summary = mapHitSummary(hit); if (!summary) continue;
        const control = button(`${layerName(hit.layer)} · ${summary.name}`, () => selectMapHit(hit), `inspect-hit-${index}`);
        control.setAttribute('aria-pressed', String(hit.id === selected?.id && hit.layer === selected.layer)); choices.append(control);
      }
      inspector.append(choices);
    }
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
      const hit = { layer: 'amenity', id: f.properties.cell_id } as const;
      const preview = () => { if (map) showMapHover([hit], map.project(f.geometry.coordinates)); };
      marker.addEventListener('mouseenter', preview); marker.addEventListener('focus', preview);
      marker.addEventListener('mouseleave', hideMapHover); marker.addEventListener('blur', hideMapHover);
      marker.addEventListener('click', e => { e.stopPropagation(); selectMapHit(hit); });
      mapMarkers.push({ marker: new maplibregl.Marker({ element: marker, anchor: 'bottom' }).setLngLat(f.geometry.coordinates).addTo(map), oasis: true });
    }
    mapMarkers.sort((a, b) => Number(b.oasis) - Number(a.oasis));
    arrangeMarkers();
  }
  function arrangeMarkers() {
    if (!map) return;
    const occupied: { x: number; y: number; width: number }[] = [];
    const size = map.getContainer().getBoundingClientRect();
    const currentRegion = !amenity?.catalog || amenity.manifest.pilot_codes?.includes(state.municipalityCode ?? '');
    const showOases = state.domain === 'amenity' && !state.metricId && state.showPrimaryLayer && layerOpacity('amenity') > 0;
    for (const entry of mapMarkers) {
      const point = map.project(entry.marker.getLngLat()), node = entry.marker.getElement();
      const width = entry.width ??= entry.oasis ? 44 : Math.max(60, node.getBoundingClientRect().width);
      const visible = currentRegion && (!entry.oasis || showOases) && point.x > width / 2 && point.x < size.width - width / 2 && point.y > 20 && point.y < size.height - 28 && !occupied.some(p => Math.abs(p.x - point.x) < (p.width + width) / 2 + 10 && Math.abs(p.y - point.y) < 30);
      const visibility = visible ? 'visible' : 'hidden';
      if (node.style.visibility !== visibility) node.style.visibility = visibility;
      if (visible) occupied.push({ x: point.x, y: point.y, width });
    }
  }
  async function updateSurface() {
    if (!mapLoaded || !map) return;
    const surface = state.renderMode === 'heatmap' && state.showPrimaryLayer ? rasterSurface() : undefined;
    const key = surface?.key ?? '';
    if (key === surfaceKey) return;
    surfaceKey = key; surfaceController.abort(); surfaceController = new AbortController(); const signal = surfaceController.signal;
    surfaceVisible = false; surfaceFailed = false;
    if (map.getLayer('mp-heat')) {
      map.removeLayer('mp-heat'); map.removeSource('mp-heat');
      styleProperties.delete('mp-heat:visibility'); styleProperties.delete('mp-heat:raster-opacity');
      orderMapLayers();
    }
    if (!surface) return;
    const activeMap = map;
    try {
      let url = surfaceUrls.get(key);
      if (!url) {
        const blob = await loadImageArtifact(surface.artifact, surface.manifestUrl, signal, fetcher);
        if (disposed || signal.aborted) return;
        url = URL.createObjectURL(blob); surfaceUrls.set(key, url);
      }
      if (disposed || signal.aborted || map !== activeMap) return;
      activeMap.addSource('mp-heat', { type: 'image', url, coordinates: surface.coordinates });
      activeMap.addLayer({ id: 'mp-heat', type: 'raster', source: 'mp-heat', paint: { 'raster-opacity': layerOpacity('amenity'), 'raster-fade-duration': 0, 'raster-resampling': 'linear' } });
      surfaceVisible = true;
      orderMapLayers(); updateMapAppearance();
    } catch {
      if (!disposed && !signal.aborted) { surfaceFailed = true; updateMap(); drawLegend(); }
    }
  }
  function drawStatus() {
    const loading = initialLoading || regionLoading;
    drawMapTools(); status.replaceChildren(); status.hidden = !loading && !dataError && !mapFailed;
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
  function layerName(layer: MapLayer) { return layer === 'places' ? mt().places : t()[layer]; }
  function layerLegend(layer: MapLayer) {
    const content = el('div', 'mp-layer-legend-body');
    const scale = el('span', 'mp-gradient');
    const colors = basemap();
    scale.setAttribute('aria-hidden', 'true');
    function appendScale(stops: readonly (readonly [number, string])[], low: string, high: string) {
      scale.style.background = `linear-gradient(90deg,${stops.map(([value, color]) => `${color} ${value}%`).join(',')})`;
      const endpoints = el('div', 'mp-scale-endpoints');
      endpoints.append(el('span', '', low), el('span', '', high));
      content.append(scale, endpoints);
    }
    const key = (label: string, color: string, point = false) => {
      const entry = el('span', 'mp-legend-key'), swatch = el('i', point ? 'mp-legend-point' : '');
      swatch.style.backgroundColor = color; swatch.setAttribute('aria-hidden', 'true');
      entry.append(swatch, document.createTextNode(label)); return entry;
    };
    if (layer === 'places') { content.append(key(et().points, '#123d4b', true)); return content; }
    const metric = mappedMetric(layer, metrics(layer));
    const category = CATEGORIES.find(category => category === state.metricId);
    const name = metric?.labels[locale] ?? (layer === 'amenity' ? category && state.domain === layer ? categoryNames[locale][category] : t().score : t().quality);
    if (layer === state.domain && usesScoreHeatmap()) {
      content.append(el('strong', '', `${name} · ${mt().heatmap}`));
      appendScale(heatStops.slice(1).map(([value, color]) => [(value - .12) / .88 * 100, color] as const), mt().intensityLow, mt().intensityHigh);
      content.append(el('span', 'mp-legend-note', mt().concentration));
      return content;
    }
    content.append(el('strong', '', name));
    const hasObserved = layer === 'amenity' ? displayedCells().some(f => amenityScore(f) !== null) : displayedRows(layer).some(f => score(f) !== null);
    const raster = layer === 'amenity' && state.renderMode === 'heatmap' && expectsRasterSurface();
    if (hasObserved || raster) {
      const stops = state.presentation === 'playful' ? mapTheme.stops as [number, string][] : scoreStops;
      if (metric?.direction === 'neutral' && metric.p05 !== null && metric.p95 !== null) {
        appendScale(stops, formatValue(metric.p05, metric.unit), formatValue(metric.p95, metric.unit));
      } else {
        if (metric) content.append(el('span', 'mp-legend-note', at().normalized));
        appendScale(stops, at().low, at().high);
      }
    }
    if (!raster) {
      const keys = el('div', 'mp-legend-keys'); keys.append(key(et().noData, colors.missing));
      if (layer === 'amenity') {
        keys.append(key(et().unmeasured, colors.unmeasured));
        if (hasObserved) keys.append(key(et().measured, state.presentation === 'playful' ? String(mapTheme.stops[0][1]) : scoreStops[0][1]));
      }
      content.append(keys);
    }
    return content;
  }
  function drawLegend() {
    const visible = (layer: MapLayer) => (layer === 'places' ? placesShown() : domainShown(layer) && !(layer === 'amenity' && amenity?.manifest.kind === 'source_preview')) && layerOpacity(layer) > 0;
    const visibleLayers = orderedLayers().reverse().filter(visible);
    const layer = visibleLayers.find(layer => layer !== 'places') ?? visibleLayers[0];
    legend.hidden = !layer;
    if (layer) legend.replaceChildren(layerLegend(layer));
  }
  function layerControls() {
    const group = el('fieldset', 'mp-overlays'); group.append(el('legend', '', mt().layers));
    const sourceInventory = state.domain === 'amenity' && amenity?.manifest.kind === 'source_preview';
    const order = orderedLayers().reverse();
    const choices = order.filter(layer => !(layer === 'amenity' && amenity?.manifest.kind === 'source_preview'));
    const enabled = choices.filter(layer => layer === 'places' ? placesShown() : domainShown(layer));
    if (enabled.length > 1) group.append(el('p', 'mp-muted mp-layer-order-caption', et().top));
    for (const layer of choices) {
      const primary = layer === state.domain;
      const name = layerName(layer);
      const label = el('label', 'mp-layer-toggle'), check = el('input'); check.type = 'checkbox'; check.dataset.focusKey = `overlay-${layer}`;
      check.checked = enabled.includes(layer);
      check.addEventListener('change', () => {
        if (layer === 'places' && sourceInventory) setState({ showPrimaryLayer: check.checked, showPlaces: false });
        else if (primary) setState({ showPrimaryLayer: check.checked });
        else if (layer === 'places') setState({ showPlaces: check.checked });
        else setState({ overlays: check.checked ? [...state.overlays, layer] : state.overlays.filter(domain => domain !== layer) });
      });
      label.append(check, document.createTextNode(name));
      const row = el('div', 'mp-layer-row'); row.append(label); group.append(row);
      if (!check.checked) continue;
      const position = enabled.indexOf(layer);
      if (enabled.length > 1) {
        for (const [step, symbol, action] of [[-1, '↑', et().moveUp], [1, '↓', et().moveDown]] as const) {
          const move = el('button', 'mp-layer-move', symbol); move.type = 'button'; move.dataset.focusKey = `order-${layer}-${step}`;
          move.title = `${action} · ${name}`; move.setAttribute('aria-label', move.title);
          const neighbor = enabled[position + step]; move.disabled = !neighbor;
          move.addEventListener('click', () => {
            if (!neighbor) return;
            const reordered = [...order], from = reordered.indexOf(layer), to = reordered.indexOf(neighbor);
            [reordered[from], reordered[to]] = [reordered[to], reordered[from]];
            setState({ layerOrder: reordered.reverse() });
            if (!enabled[position + 2 * step]) root.querySelector<HTMLElement>(`[data-focus-key="order-${layer}-${-step}"]`)?.focus({ preventScroll: true });
          });
          row.append(move);
        }
      }
      const opacity = el('label', 'mp-opacity'), input = el('input'); input.type = 'range'; input.min = '0'; input.max = '100'; input.step = '1';
      input.value = String(Math.round(layerOpacity(layer) * 100)); input.dataset.focusKey = `opacity-${layer}`;
      input.setAttribute('aria-label', `${name} · ${mt().opacity}`);
      const value = el('output', '', `${input.value}%`);
      const layerKey = el('details', 'mp-layer-key'), labelKey = el('summary', '', et().legend);
      layerKey.open = openLayerLegends.has(layer); layerKey.hidden = input.value === '0';
      labelKey.dataset.focusKey = `legend-${layer}`; labelKey.setAttribute('aria-label', `${et().legend} · ${name}`);
      layerKey.addEventListener('toggle', () => { if (root.contains(layerKey)) { if (layerKey.open) openLayerLegends.add(layer); else openLayerLegends.delete(layer); } });
      layerKey.append(labelKey, layerLegend(layer));
      input.addEventListener('input', () => {
        state = normalizePlatformState({ layerOpacity: { ...state.layerOpacity, [layer]: Number(input.value) / 100 } }, state);
        layerKey.hidden = input.value === '0';
        value.textContent = `${input.value}%`; updateMapAppearance(); drawLegend(); emit();
      });
      opacity.append(el('span', '', mt().opacity), input, value); group.append(opacity, layerKey);
    }
    if (state.overlays.some(domain => domain !== state.domain)) group.append(el('p', 'mp-muted', mt().overlap));
    return group;
  }
  function draw() {
    if (disposed) return;
    const focusKey = root.contains(document.activeElement) ? (document.activeElement as HTMLElement)?.dataset.focusKey : undefined;
    root.lang = locale; root.dataset.presentation = state.presentation; root.dataset.domain = state.domain; root.dataset.theme = isDark() ? 'dark' : 'light';
    heading.replaceChildren();
    const title = el('h2', '', t().title), appearance = el('div', 'mp-appearance');
    const modes = el('div', 'mp-modes'); modes.setAttribute('role', 'group'); modes.setAttribute('aria-label', locale === 'fi' ? 'Näkymä' : locale === 'sv' ? 'Visning' : 'Presentation');
    for (const mode of ['professional', 'playful'] as const) { const button = el('button', 'mp-button', t()[mode]); button.type = 'button'; button.dataset.focusKey = `mode-${mode}`; button.setAttribute('aria-pressed', String(state.presentation === mode)); button.addEventListener('click', () => setState({ presentation: mode })); modes.append(button); }
    themeButton.textContent = at().dark; themeButton.dataset.focusKey = 'theme';
    themeButton.hidden = state.presentation !== 'professional';
    themeButton.setAttribute('aria-pressed', String(isDark()));
    appearance.append(modes, themeButton);
    heading.append(title, appearance); tabs.replaceChildren(); tabs.setAttribute('aria-label', locale === 'fi' ? 'Karttataso' : locale === 'sv' ? 'Kartlager' : 'Map lens');
    for (const domain of DOMAINS) { const button = el('button', 'mp-tab', t()[domain]); button.type = 'button'; button.dataset.domain = domain; button.dataset.focusKey = `domain-${domain}`; button.setAttribute('aria-pressed', String(state.domain === domain)); button.addEventListener('click', () => { if (domain !== state.domain) setState({ domain, metricId: null, featureId: null, year: null }); }); tabs.append(button); }
    const activeDomains = state.overlays.filter(domain => domain !== state.domain);
    if (state.showPrimaryLayer) activeDomains.push(state.domain);
    const showFixture = activeDomains.some(isFixture);
    const sourceInventory = state.domain === 'amenity' && amenity?.manifest.kind === 'source_preview';
    const coverage = state.domain === 'amenity' ? undefined : platform?.domainCoverage?.[state.domain];
    const observed = locale === 'fi' ? 'Viralliset lähdeaineistot · kehitysversio. Lähdevuosi ja aluejako näkyvät mittarien tiedoissa.' : locale === 'sv' ? 'Officiella källdata · utvecklingsversion. Källår och geografisk upplösning visas för varje mått.' : 'Official source data · development release. Source vintage and geographic resolution appear with each measure.';
    const backbone = state.domain === 'livability' && !!features().length && !features().some(f => Object.values(f.metrics).some(v => v !== null));
    const backboneText = locale === 'fi' ? 'Asuttuun väestöruudukkoon perustuva aluejako on valmis. Asuttavuusmittarit ovat vielä saatavuutta vailla.' : locale === 'sv' ? 'Områdesindelningen bygger på verkliga befolkade rutor. Livskvalitetsmåtten har ännu inte hämtats.' : 'Real population-based neighbourhood grid. Livability indicators have not yet been acquired.';
    const inventoryNote = locale === 'fi' ? 'Palvelupisteet ovat lähdeaineiston kohteita.' : locale === 'sv' ? 'Serviceställena är objekt i källmaterialet.' : 'Amenity points come from the source inventory.';
    const primaryNotice = state.domain === 'amenity'
      ? sourceInventory ? inventoryNote : t().provisional
      : !coverage || coverage.publication_state === 'unavailable' || !features().length ? t().unavailable : backbone ? backboneText : observed;
    const notes: string[] = [showFixture ? t().fixture : primaryNotice];
    if (showFixture && state.domain === 'amenity') notes.push(primaryNotice);
    else if (state.domain !== 'amenity' && activeDomains.includes('amenity')) notes.push(t().provisional);
    notice.classList.toggle('mp-fixture', showFixture); notice.textContent = notes.join(' ');
    controls.replaceChildren();
    if (addressSearch) { addressSearch.update(locale); controls.append(addressSearch.form); }
    const label = el('label', 'mp-label', t().search), search = el('input', 'mp-input'); search.type = 'search'; search.placeholder = 'Turku / Åbo, 20100…';
    search.value = searchQuery; search.dataset.focusKey = 'area-search'; label.append(search); controls.append(label);
    const results = el('div', 'mp-search-results'); controls.append(results);
    function drawSearchResults() {
      results.replaceChildren(); const query = normaliseSearch(searchQuery.trim()); if (!query) return;
      const areas = platform?.searchIndex?.areas ?? platform?.features.filter(f => f.domain === 'atlas') ?? [];
      const hits = areas.filter(f => [f.pno ?? '', ...Object.values(f.names)].some(n => normaliseSearch(n).includes(query))).slice(0, 8);
      for (const f of hits) { const button = el('button', 'mp-result', `${f.pno ?? ''} ${f.names[locale]}`); button.type = 'button'; button.addEventListener('click', () => { searchQuery = search.value = ''; drawSearchResults(); setState({ domain: 'atlas', municipalityCode: f.municipality_code, featureId: f.id, metricId: null }); }); results.append(button); }
      for (const m of municipalities().filter(m => Object.values(m.names).some(n => normaliseSearch(n).includes(query))).slice(0, 8)) { const button = el('button', 'mp-result', displayName(m.names, locale)); button.type = 'button'; button.addEventListener('click', () => { searchQuery = search.value = ''; drawSearchResults(); setState({ municipalityCode: m.code, featureId: null }); }); results.append(button); }
    }
    search.addEventListener('input', () => { searchQuery = search.value; drawSearchResults(); });
    if (searchQuery) drawSearchResults();
    const municipalityLabel = el('label', 'mp-label', t().municipality), municipality = el('select', 'mp-input'); municipality.dataset.focusKey = 'municipality';
    for (const m of municipalities()) { const option = el('option', '', displayName(m.names, locale)); option.value = m.code; municipality.append(option); }
    municipality.value = state.municipalityCode ?? ''; municipality.addEventListener('change', () => setState({ municipalityCode: municipality.value, featureId: null })); municipalityLabel.append(municipality); controls.append(municipalityLabel);
    const layerLabel = el('label', 'mp-label', t().layer), layer = el('select', 'mp-input'); layer.dataset.focusKey = 'metric';
    const quality = el('option', '', state.domain === 'amenity' ? t().score : t().quality); quality.value = ''; quality.disabled = state.domain !== 'amenity' && !metrics().some(m => m.direction !== 'neutral' && m.default_weight > 0); layer.append(quality);
    if (state.domain === 'amenity') for (const category of CATEGORIES) { const option = el('option', '', categoryNames[locale][category]); option.value = category; layer.append(option); }
    else for (const m of metrics()) { const option = el('option', '', `${m.labels[locale]}${m.unit ? ` (${m.unit})` : ''}`); option.value = m.id; option.disabled = !!m.enriched_only && features().every(f => f.tier === 'core'); layer.append(option); }
    layer.value = state.metricId ?? ''; layer.addEventListener('change', () => setState({ metricId: layer.value || null })); layerLabel.append(layer); controls.append(layerLabel);
    if (!sourceInventory) {
      const views = el('div', 'mp-modes mp-render-modes'); views.setAttribute('role', 'group'); views.setAttribute('aria-label', mt().display);
      const canShowHeatmap = heatmapAvailable();
      for (const mode of ['heatmap', 'cells'] as const) {
        const button = el('button', 'mp-button', mt()[mode]); button.type = 'button'; button.dataset.focusKey = `render-${mode}`;
        button.disabled = mode === 'heatmap' && !canShowHeatmap;
        button.setAttribute('aria-pressed', String(mode === (canShowHeatmap ? state.renderMode : 'cells')));
        button.addEventListener('click', () => { if (mode !== state.renderMode) setState({ renderMode: mode }); }); views.append(button);
      }
      controls.append(views);
    }
    if (state.domain === 'atlas') {
      const years = [...new Set(features().flatMap(f => Object.keys(f.years ?? {})))].sort();
      if (years.length) { const yearLabel = el('label', 'mp-label', t().year), year = el('select', 'mp-input'); year.dataset.focusKey = 'year'; const latest = el('option', '', t().latest); latest.value = ''; year.append(latest); for (const value of years) { const option = el('option', '', value); option.value = value; year.append(option); } year.value = state.year?.toString() ?? ''; year.addEventListener('change', () => setState({ year: year.value ? Number(year.value) : null })); yearLabel.append(year); controls.append(yearLabel); }
    }
    controls.append(layerControls());
    if (state.domain !== 'amenity' && metrics().some(m => m.direction !== 'neutral' && m.default_weight > 0)) {
      const priorities = el('details', 'mp-priorities'), summary = el('summary', '', t().weights); summary.dataset.focusKey = 'priorities'; priorities.open = prioritiesOpen;
      priorities.addEventListener('toggle', () => { if (root.contains(priorities)) prioritiesOpen = priorities.open; }); priorities.append(summary);
      for (const m of metrics().filter(m => m.direction !== 'neutral')) {
        const label = el('label', 'mp-weight'), name = el('span', '', m.labels[locale]), input = el('input'); input.type = 'range'; input.min = '0'; input.max = '100'; input.step = '1'; input.value = String(state.weights[m.id] ?? m.default_weight * 100); input.disabled = !!m.enriched_only && features().every(f => f.tier === 'core'); if (input.disabled) label.title = t().disabled;
        const value = el('output', '', input.value); input.addEventListener('input', () => { state = normalizePlatformState({ weights: { ...state.weights, [m.id]: Number(input.value) / 100 } }, state); value.textContent = input.value; updateMap(); drawDetails(); drawList(); emit(); });
        // Shared engine weights are relative; use the same 0..1 units as metadata defaults.
        input.value = String(Math.round((state.weights[m.id] ?? m.default_weight) * 100)); value.textContent = input.value;
        label.append(name, input, value); priorities.append(label);
      }
      const reset = el('button', 'mp-button', t().balanced); reset.type = 'button'; reset.dataset.focusKey = 'reset-priorities'; reset.addEventListener('click', () => { prioritiesOpen = priorities.open; setState({ weights: {} }); }); priorities.append(reset); controls.append(priorities);
    }
    drawStatus(); drawDetails(); drawList(); drawSources(); updateMap(); drawLegend(); drawInspection(); syncAtlasWorkspace();
    if (focusKey && document.activeElement === document.body) root.querySelector<HTMLElement>(`[data-focus-key="${focusKey}"]`)?.focus({ preventScroll: true });
  }
  function drawDetails() {
    details.replaceChildren(el('h3', '', t().details));
    if (state.domain === 'amenity') {
      const audit = walkingCoveragePanel(amenity, state.municipalityCode, locale, walkingCoverageOpen, open => { walkingCoverageOpen = open; });
      if (audit) details.append(audit);
      const place = amenity?.places.find(p => p.id === state.featureId);
      if (place) {
        const categories = (place.categories ?? [place.category]).map(category => categoryNames[locale][category]);
        details.append(el('h4', '', displayName(place.names, locale)), el('p', 'mp-muted', categories.join(' · ')), el('p', 'mp-muted', place.source_id));
        return;
      }
      const feature = amenity?.cells.features.find(f => f.properties.cell_id === state.featureId);
      if (!feature) { details.append(el('p', 'mp-muted', t().choose)); return; }
      details.append(el('h4', '', selectedAddress?.cellId === state.featureId ? selectedAddress.match.label : feature.properties.nearby_name ?? feature.properties.cell_id), el('p', 'mp-score', amenityScore(feature) === null ? t().noData : `${Math.round(amenityScore(feature)!)} / 100`));
      const detail = amenity?.details[feature.properties.cell_id];
      if (detail && amenity?.manifest.kind === 'walking_pilot') details.append(walkingEvidence(detail, amenity, locale, walkingProfile, profile => { walkingProfile = profile; }));
      else if (detail) for (const category of CATEGORIES) { const evidence = detail.categories[category]; details.append(el('p', 'mp-evidence', `${categoryNames[locale][category]} · ${evidence?.nearest_time_s == null ? t().noData : `${Math.ceil(evidence.nearest_time_s / 60)} min`}`)); if (evidence?.places.length) details.append(el('p', 'mp-muted', evidence.places.map(p => p.name).join(' · '))); }
      else if (selectedDetailError) { const retry = el('button', 'mp-button', t().retry); retry.type = 'button'; retry.addEventListener('click', () => { void ensureDetail(); }); details.append(retry); }
      else details.append(el('p', 'mp-muted', t().loading));
      return;
    }
    const feature = features().find(f => f.id === state.featureId);
    if (!feature) { details.append(el('p', 'mp-muted', t().choose)); return; }
    const selectedMetric = metrics().find(m => m.id === state.metricId), raw = selectedMetric ? values(feature)[selectedMetric.id] : null;
    details.append(el('h4', '', `${feature.pno ?? ''} ${feature.names[locale]}`), el('p', 'mp-score', selectedMetric ? raw == null ? t().noData : formatValue(raw, selectedMetric.unit) : score(feature) === null ? t().noData : `${score(feature)} / 100`));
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
      details.append(el('p', 'mp-evidence', `${m.labels[locale]} · ${value == null ? t().noData : formatValue(value, m.unit)}`));
      if (m.vintage) details.append(el('p', 'mp-muted', `${m.source.name} · ${m.vintage} · ${m.resolution} · ${m.coverage_pct?.toFixed(1)}%`));
      if (m.description) details.append(el('p', 'mp-muted', m.description[locale]));
      if (m.normalization) details.append(el('p', 'mp-muted', `${m.normalization.lower_percentile}–${m.normalization.upper_percentile}% · ${m.normalization.footprint.join(', ')}`));
    }
  }
  function drawList() {
    const inventory = state.domain === 'amenity' && amenity?.manifest.kind === 'source_preview';
    resultButtons.clear();
    list.replaceChildren(el('h3', '', inventory ? mt().places : t().areas));
    const metric = metrics().find(m => m.id === state.metricId);
    const category = CATEGORIES.find(category => category === state.metricId);
    const places = (inventory || placesShown() && state.domain === 'amenity') && amenity ? amenity.places
      .filter(p => (!state.municipalityCode || p.municipality_code === state.municipalityCode) && (!category || (p.categories ?? [p.category]).includes(category)))
      : [];
    const cells = state.domain === 'amenity' && !inventory ? displayedCells() : [];
    const statistics = state.domain !== 'amenity' ? features() : [];
    const rowCount = inventory ? places.length : state.domain === 'amenity' ? cells.length : statistics.length;
    const placeRows = (inventory || placesListOpen ? places.slice(0, inventory ? listLimit : placeListLimit) : [])
      .map(p => ({ id: p.id, name: displayName(p.names, locale) }));
    const rows = inventory ? placeRows : state.domain === 'amenity'
      ? cells.slice(0, listLimit).map(f => {
        const score = amenityScore(f);
        return { id: f.properties.cell_id, name: f.properties.nearby_name ?? f.properties.cell_id, value: score === null ? amenityUnmeasured(f) ? et().unmeasured : t().noData : String(Math.round(score)) };
      })
      : statistics.slice(0, listLimit).map(f => {
        const raw = metric ? values(f)[metric.id] : null;
        const index = metric ? null : score(f);
        const value = metric ? raw == null ? t().noData : formatValue(raw, metric.unit) : index === null ? t().noData : String(Math.round(index));
        return { id: f.id, name: `${f.pno ?? ''} ${f.names[locale]}`.trim(), value };
      });
    function appendResults(container: HTMLElement, entries: { id: string; name: string; value?: string }[], count: number, places = false) {
      const limit = places ? placeListLimit : listLimit;
      const prefix = places ? 'place-result' : 'area-result';
      for (const [index, row] of entries.entries()) {
        const button = el('button', 'mp-result', row.value === undefined ? row.name : `${row.name} · ${row.value}`);
        button.type = 'button'; button.dataset.focusKey = `${prefix}-${index}`;
        button.setAttribute('aria-pressed', String(row.id === state.featureId));
        const buttons = resultButtons.get(row.id);
        if (buttons) buttons.push(button); else resultButtons.set(row.id, [button]);
        button.addEventListener('click', () => setState({ featureId: row.id })); container.append(button);
      }
      if (count <= limit) return;
      const more = el('button', 'mp-button', `${t().more} (${limit}/${count})`); more.type = 'button';
      more.addEventListener('click', () => {
        if (places) { placesListOpen = true; placeListLimit += pageSize; } else listLimit += pageSize;
        drawList(); list.querySelector<HTMLElement>(`[data-focus-key="${prefix}-${limit}"]`)?.focus();
      });
      container.append(more);
    }
    if (!inventory && places.length) {
      const points = el('details', 'mp-place-list'), summary = el('summary', '', mt().places);
      summary.dataset.focusKey = 'place-list'; points.open = placesListOpen;
      points.addEventListener('toggle', () => {
        if (!root.contains(points) || placesListOpen === points.open) return;
        placesListOpen = points.open;
        if (points.open && points.children.length === 1) appendResults(points, places.slice(0, placeListLimit).map(p => ({ id: p.id, name: displayName(p.names, locale) })), places.length, true);
      });
      points.append(summary);
      if (placesListOpen) appendResults(points, placeRows, places.length, true);
      list.append(points);
    }
    if (!rows.length) list.append(el('p', 'mp-muted', t().noAreas));
    appendResults(list, rows, rowCount);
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
  function changeRegion(code: string, focus = true): Promise<void> {
    const key = `${code}:${mapResolution()}`;
    if (pendingRegionCode === key && pendingRegion) return pendingRegion;
    const promise = performRegionChange(code, focus); pendingRegion = promise; pendingRegionCode = key;
    void promise.finally(() => { if (pendingRegion === promise) { pendingRegion = null; pendingRegionCode = null; } });
    return promise;
  }
  async function performRegionChange(code: string, focus: boolean) {
    regionController.abort(); regionController = new AbortController(); const signal = regionController.signal;
    const requestedResolution = mapResolution();
    regionLoading = false; drawStatus();
    const needAmenity = !!amenity?.catalog && !amenity.manifest.pilot_codes?.includes(code) && amenity.catalog.manifest.regions.some(r => r.municipality_codes.includes(code));
    const needPlatform = !!platform?.catalog;
    const refocus = needAmenity || !!platform?.catalog && platform.loadedMunicipalityCode !== code;
    if (!needAmenity && !needPlatform) { updateMap(); if (focus) fitSelection(); return; }
    regionLoading = true; drawStatus(); updateMap();
    try {
      const [walking, statistics] = await Promise.allSettled([
        needAmenity ? loadMunicipality(amenity!.catalog!, code, signal, fetcher) : Promise.resolve(amenity),
        needPlatform ? loadPlatformMunicipality(platform!, code, signal, fetcher, requestedResolution) : Promise.resolve(platform),
      ]);
      if (disposed || signal.aborted || state.municipalityCode !== code || needsLivabilityResolution() && requestedResolution !== mapResolution()) return;
      if (walking.status === 'fulfilled' && walking.value && needAmenity) { amenity = walking.value; (map?.getSource('mp-context') as GeoJSONSource | undefined)?.setData(amenity.context); syncMapDecorations(); }
      if (needAmenity) amenityDataFailed = walking.status === 'rejected';
      if (statistics.status === 'fulfilled') { platform = statistics.value; if (needPlatform) platformDataFailed = false; }
      else platformDataFailed = true;
      chooseObservedMetric(); dataError = amenityDataFailed || platformDataFailed;
    }
    catch { if (!disposed && !signal.aborted) dataError = true; }
    finally { if (!disposed && !signal.aborted) { regionLoading = false; draw(); if (refocus && focus) fitSelection(); void ensureDetail(); } }
  }
  function setState(patch: Partial<PlatformState>, focusSelection = true) {
    if (disposed) return;
    const previous = state; state = normalizePlatformState(patch, state);
    const camera = patch.camera && state.camera;
    if (patch.camera && !camera && previous.camera) state.camera = previous.camera;
    if (state.domain !== previous.domain) {
      if (!Object.hasOwn(patch, 'metricId')) state.metricId = null;
      if (!Object.hasOwn(patch, 'featureId')) state.featureId = null;
      if (!Object.hasOwn(patch, 'year')) state.year = null;
      if (!Object.hasOwn(patch, 'showPrimaryLayer')) state.showPrimaryLayer = true;
    }
    if (state.municipalityCode !== previous.municipalityCode) {
      if (!Object.hasOwn(patch, 'featureId')) state.featureId = null;
      if (!Object.hasOwn(patch, 'pin')) state.pin = null;
      listLimit = placeListLimit = pageSize; inspectionHits = []; centreWasEmpty = false;
    }
    if (state.featureId !== previous.featureId) {
      inspectorDismissed = false;
      if (!state.featureId) { inspectionHits = []; centreWasEmpty = false; }
    }
    if ((state.domain !== previous.domain || state.municipalityCode !== previous.municipalityCode || state.featureId !== previous.featureId)
      && (state.domain !== 'amenity' || !selectedAddress || selectedAddress.cellId !== state.featureId)) {
      addressSearch?.clearSelection();
      if (selectedAddress) { selectedAddress = undefined; syncAddressMarker(); }
    }
    if (Object.keys(patch).length === 1 && Object.hasOwn(patch, 'featureId')) {
      const focusKey = inspector.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.focusKey : undefined;
      for (const id of [previous.featureId, state.featureId]) if (id) {
        for (const button of resultButtons.get(id) ?? []) button.setAttribute('aria-pressed', String(id === state.featureId));
      }
      hideMapHover();
      updateMapAppearance(); drawDetails(); drawInspection(); syncAtlasWorkspace();
      if (focusKey) inspector.querySelector<HTMLElement>(`[data-focus-key="${focusKey}"]`)?.focus({ preventScroll: true });
    } else {
      chooseObservedMetric(); hideMapHover(); draw();
    }
    emit();
    if (camera && mapLoaded && map && JSON.stringify(camera) !== JSON.stringify(previous.camera)) map.jumpTo({ center: [camera[0], camera[1]], zoom: camera[2], bearing: camera[3], pitch: camera[4] });
    if (state.municipalityCode !== previous.municipalityCode && state.municipalityCode) void changeRegion(state.municipalityCode, !camera);
    else if (platform?.catalog && state.municipalityCode && needsLivabilityResolution() && platform.loadedResolution !== mapResolution()) void changeRegion(state.municipalityCode, false);
    else if (!camera && focusSelection && state.featureId !== previous.featureId) fitSelection();
    if (state.featureId !== previous.featureId || state.domain !== previous.domain) void ensureDetail();
    live.textContent = `${t()[state.domain]} · ${state.presentation === 'professional' ? t().professional : t().playful}`;
  }
  function startMap(): Promise<void> {
    if (map) { (map.getSource('mp-context') as GeoJSONSource | undefined)?.setData(amenity?.context ?? empty()); updateMap(); return Promise.resolve(); }
    return new Promise(resolve => {
      settleMapReady = resolve;
      try {
        map = new maplibregl.Map({ container: canvas, pixelRatio: mapPixelRatio(view), maxBounds: [[19, 59.4], [31.6, 70.2]], style: { version: 8, transition: { duration: 0, delay: 0 }, sources: {}, layers: [{ id: 'mp-background', type: 'background', paint: { 'background-color': basemap().water } }] }, center: state.camera ? [state.camera[0], state.camera[1]] : [24.8, 64], zoom: state.camera?.[2] ?? 4, bearing: state.camera?.[3] ?? 0, pitch: state.camera?.[4] ?? 0, attributionControl: false, cooperativeGestures: !state.scrollZoom, maxTileCacheSize: 64, maxTileCacheZoomLevels: 2 });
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
          map.addSource('mp-score-heat', { type: 'geojson', data: empty() });
          map.addLayer({ id: 'mp-score-heat', type: 'heatmap', source: 'mp-score-heat', layout: { visibility: 'none' }, paint: {
            'heatmap-weight': ['/', ['get', 'score'], 100],
            'heatmap-color': ['interpolate', ['linear'], ['heatmap-density'], ...heatStops.flat()],
            'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 7, 14, 11, 26, 14, 42, 17, 52],
          } });
          map.addSource('mp-place-data', { type: 'geojson', data: empty() });
          map.addLayer({ id: 'mp-places', type: 'circle', source: 'mp-place-data', paint: { 'circle-radius': 5, 'circle-color': '#123d4b', 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 } });
          map.on('click', event => { moreTools.open = false; const hits = mapHits(event.point); if (hits.length) inspectHits(hits); });
          map.on('mousemove', event => {
            if (map?.isMoving()) return;
            if (!view) { showMapHover(mapHits(event.point), event.point); return; }
            if (hoverFrame !== undefined) view.cancelAnimationFrame(hoverFrame);
            hoverFrame = view.requestAnimationFrame(() => {
              hoverFrame = undefined;
              showMapHover(mapHits(event.point), event.point);
            });
          });
          map.on('movestart', hideMapHover);
          map.on('mouseout', deferHoverExit);
          mapLoaded = true; syncMapDecorations(); syncAddressMarker(); updateMap(); drawLegend(); drawInspection(); drawMapTools();
          map.on('moveend', () => {
            arrangeMarkers();
            if (map && typeof map.getCenter === 'function') {
              const center = map.getCenter();
              state = normalizePlatformState({ camera: [center.lng, center.lat, map.getZoom(), map.getBearing(), map.getPitch()] }, state); emit();
            }
          });
          map.on('zoomend', () => {
            if (!needsLivabilityResolution()) return;
            const resolution = mapResolution();
            if (resolution !== renderedResolution) draw();
            if (platform?.catalog && state.municipalityCode && (platform.loadedResolution !== resolution || pendingRegionCode && pendingRegionCode !== `${state.municipalityCode}:${resolution}`)) void changeRegion(state.municipalityCode, false);
          });
          if (!state.camera) fitSelection();
          arrangeMarkers(); resolve();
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
      loadPlatformDataset(new URL(options.platformDataUrl, document.baseURI).href, signal, fetcher, requestedCode, mapResolution()),
    ]);
    if (disposed || signal.aborted) return;
    amenityDataFailed = results[0].status === 'rejected';
    if (results[0].status === 'fulfilled') amenity = results[0].value; else dataError = true;
    platformDataFailed = results[1].status === 'rejected';
    if (results[1].status === 'fulfilled') platform = results[1].value; else dataError = true;
    chooseObservedMetric(); initialLoading = false; draw(); await startMap();
    while (!disposed && !signal.aborted && state.municipalityCode && (platform?.catalog && (platform.loadedMunicipalityCode !== state.municipalityCode || needsLivabilityResolution() && platform.loadedResolution !== mapResolution()) || amenity?.catalog && !amenity.manifest.pilot_codes?.includes(state.municipalityCode) && amenity.catalog.manifest.regions.some(r => r.municipality_codes.includes(state.municipalityCode!)))) {
      const code = state.municipalityCode; await changeRegion(code, !state.camera);
      if (state.municipalityCode === code) break;
    }
    if (!disposed) void ensureDetail();
  }
  draw(); const ready = loadInitial();
  return { ready, getState, setState, setLocale(next) { if (!disposed && locale !== next && copy[next]) { locale = next; syncMapDecorations(); draw(); } }, setPresentation(presentation) { setState({ presentation }); }, destroy() { if (disposed) return; disposed = true; document.removeEventListener?.('keydown', dismissHoverOnEscape); systemTheme?.removeEventListener('change', applyTheme); hideMapHover(); comparison?.destroy(); addressSearch?.destroy(); addressMarker?.remove(); controller.abort(); regionController.abort(); surfaceController.abort(); atlasPanelAbort.abort(); atlasPanel?.destroy(); settleMapReady?.(); for (const entry of mapMarkers) entry.marker.remove(); mapMarkers.length = 0; map?.remove(); vectorProtocol?.destroy(); for (const url of surfaceUrls.values()) URL.revokeObjectURL(url); surfaceUrls.clear(); map = null; amenity = null; platform = null; root.remove(); } };
}
