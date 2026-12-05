import * as maplibregl from 'maplibre-gl';
import type { ExpressionSpecification, GeoJSONSource, Map as LibreMap, Point } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import './style.css';
import './dashboard.css';
import type { Dataset, Locale } from '../contracts.ts';
import { CATEGORIES } from '../contracts.ts';
import { loadDataset, loadMunicipality, loadDetailBlock, loadImageArtifact } from '../data.ts';
import { categoryNames, displayName } from '../locales.ts';
import { normaliseSearch } from '../state.ts';
import { compassSvg, settlementSvg } from '../atlas-art.ts';
import mapTheme from '../map-theme.json' with { type: 'json' };
import livabilityCities from '../../config/livability-cities.json' with { type: 'json' };
import { loadPlatformDataset, loadPlatformMunicipality, loadPlatformRowEvidence } from './data.ts';
import type { LoadedPlatformDataset, PlatformRow } from './data.ts';
import type { PlatformMetric } from './contracts.ts';
import { acquireVectorProtocol, vectorScoreExpression } from './vector.ts';
import { hasQualityIndex, normalizeMetric, qualityIndex, qualityIndexMetrics } from './engine.ts';
import { DOMAINS, normalizePlatformState, writePlatformState } from './state.ts';
import type { ElectionId, MapDomain, MapLayer, MapPin, PlatformState } from './state.ts';
import { downloadEvidence } from './evidence.ts';
import type { MapEvidence } from './evidence.ts';
import type { MapPlatformInstance, MapPlatformOptions } from './index.ts';
import { resolveAddressCoverage } from './walking.ts';
import type { AddressMatch, WalkingProfile } from './walking.ts';
import { mountAddressSearch, walkingCoveragePanel, walkingEvidence } from './walking-panel.ts';
import { amenityHeatStops, darkBasemap, heatStops, lightBasemap, livabilityHeatStops, mapPixelRatio, playfulHeatStops, playfulLivabilityHeatStops, scoreStops } from './palette.ts';
import { livabilityHeatSurface } from './livability-heat.ts';
import type { HeatSample } from './livability-heat.ts';
import { atlasCopy, atlasHighlights, atlasMetricGroups, exploreAllPostals, explorerCopy } from './atlas-presentation.ts';
import { alandOverview, electionCopy, electionPercent, electionProfile, electionValue, partyName } from './elections.ts';
import type { ElectionData } from './elections.ts';
import type { SelectedPostalProfile } from './area-profile-panel.ts';
import { renderLivabilityReadiness } from './livability-readiness.ts';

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

const dashboardCopy = {
  en: { title: 'Amenity map', fun: 'Fun view', light: 'Light mode', address: 'Address', place: 'Place or postal code', choropleth: 'Choropleth', indicators: 'Key indicators', accessibility: 'Walking accessibility' },
  fi: { title: 'Palvelukartta', fun: 'Leikkisä näkymä', light: 'Vaalea tila', address: 'Osoite', place: 'Paikka tai postinumero', choropleth: 'Aluekartta', indicators: 'Keskeiset indikaattorit', accessibility: 'Kävelysaavutettavuus' },
  sv: { title: 'Servicekartan', fun: 'Lekfull vy', light: 'Ljust läge', address: 'Adress', place: 'Plats eller postnummer', choropleth: 'Områdeskarta', indicators: 'Nyckeltal', accessibility: 'Gångtillgänglighet' },
} as const;
const livabilityGridCopy = { en: 'Livability grid', fi: 'Asuttavuusruudukko', sv: 'Livskvalitetsrutnät' };
const livabilityBetaCopy = { en: 'Livability index (beta)', fi: 'Asuttavuusindeksi (beeta)', sv: 'Livskvalitetsindex (beta)' };
const livabilityHeatCopy = {
  en: 'Colours show smoothed local values. Transparent areas have no estimate. Select a cell to see its exact value.',
  fi: 'Värit kuvaavat tasoitettuja paikallisia arvoja. Läpinäkyvillä alueilla ei ole arviota. Valitse ruutu nähdäksesi sen tarkan arvon.',
  sv: 'Färgerna visar utjämnade lokala värden. Genomskinliga områden saknar ett skattat värde. Välj en ruta för att se dess exakta värde.',
};
const livabilityHeatLayer = 'mp-livability-heat';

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
type ElectionFeature = GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon, { code: string; names?: Record<Locale, string> }>;
type ElectionBoundaries = { sourceUrl: string; base: { features: ElectionFeature[] }; changes2023: { features: ElectionFeature[] } };
const electionStops = [[0, '#e0edf2'], [25, '#aacbd9'], [50, '#6ea7be'], [75, '#347c9d'], [100, '#145075']] as const;
const finlandBounds: [[number, number], [number, number]] = [[19, 59.4], [31.6, 70.2]];
const overviewCityCodes = new Set(['091', '297', '564', '698', '837', '853', '905']);

function polygonPoint(geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon, near?: [number, number]): [number, number] | undefined {
  let point: [number, number] | undefined, best = -Infinity;
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  for (const rings of polygons) {
    let south = Infinity, north = -Infinity;
    for (const [, lat] of rings[0] ?? []) { south = Math.min(south, lat); north = Math.max(north, lat); }
    if (!(north > south)) continue;
    const lat = near && near[1] > south && near[1] < north ? near[1] : (south + north) / 2;
    const crossings: number[] = [];
    // Pair the intersections of a scan line with the rings to avoid placing heat in holes.
    for (const ring of rings) for (let i = 0; i < ring.length; i++) {
      const [left, bottom] = ring[i], [right, top] = ring[(i + 1) % ring.length];
      if ((bottom > lat) !== (top > lat)) crossings.push(left + (lat - bottom) * (right - left) / (top - bottom));
    }
    crossings.sort((a, b) => a - b);
    for (let i = 0; i + 1 < crossings.length; i += 2) {
      const west = crossings[i], east = crossings[i + 1];
      if (west === east) continue;
      const lng = (west + east) / 2;
      const rank = near ? -Math.hypot((lng - near[0]) * Math.cos(lat * Math.PI / 180), lat - near[1]) : (east - west) * (north - south);
      if (rank > best) { best = rank; point = [lng, lat]; }
    }
  }
  return point;
}

export function mountMapPlatform(options: MapPlatformOptions): MapPlatformInstance {
  const fetcher = options.fetch ?? fetch;
  const view = options.container.ownerDocument.defaultView;
  const touchPointer = view?.matchMedia?.('(pointer: coarse)');
  let preferredTheme: 'light' | 'dark' | undefined;
  try {
    const stored = view?.localStorage.getItem(themePreferenceKey);
    if (stored === 'light' || stored === 'dark') preferredTheme = stored;
  } catch { /* The map can run in embeds with storage disabled. */ }
  const isDark = () => state.presentation === 'professional' && preferredTheme !== 'light';
  const basemap = () => state.presentation === 'playful' ? { ...mapTheme, outline: '#f3dfb0', selection: '#d9a521', missing: '#777866', unmeasured: '#c3ab91' } : isDark() ? darkBasemap : lightBasemap;
  const heatPalette = () => state.presentation === 'playful' ? playfulHeatStops : state.domain === 'amenity' ? amenityHeatStops : heatStops;
  const livabilityHeatPalette = () => state.presentation === 'playful' ? playfulLivabilityHeatStops : livabilityHeatStops;
  let state = normalizePlatformState(options.initialState ?? {}), locale = options.locale;
  let platform: LoadedPlatformDataset | null = null, amenity: Dataset | null = null, map: LibreMap | null = null;
  let disposed = false, mapLoaded = false, dataError = false, platformDataFailed = false, amenityDataFailed = false, mapFailed = false;
  let initialLoading = true, regionLoading = false;
  let pendingRegion: Promise<void> | null = null, pendingRegionCode: string | null = null;
  type MapLabel = { marker: maplibregl.Marker; oasis: boolean; width?: number };
  const mapMarkers: MapLabel[] = [], postalMarkers: MapLabel[] = [];
  const overviewMarkers: maplibregl.Marker[] = [];
  let markerStyle = '';
  let controller = new AbortController(), regionController = new AbortController(), listLimit = pageSize;
  let surfaceController = new AbortController(), surfaceKey = '', surfaceVisible = false, surfaceFailed = false;
  let settleMapReady: (() => void) | undefined;
  const surfaceUrls = new Map<string, string>();
  const cellLookup = new Map<string, AmenityCell>(), placeLookup = new Map<string, Dataset['places'][number]>();
  const rowLookup = { atlas: new Map<string, PlatformRow>(), livability: new Map<string, PlatformRow>() };
  const heatPoints = new WeakMap<GeoJSON.Polygon | GeoJSON.MultiPolygon, [number, number]>();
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
  let electionData: ElectionData | undefined, electionBoundaries: ElectionBoundaries | undefined;
  let electionDataLoading = false, electionDataFailed = false, electionBoundariesLoading = false, electionBoundariesFailed = false;
  let historicalBoundaries: ElectionFeature[] | undefined, zoomToElectionOverview = !!state.election && !state.camera;
  let zoomToCountry = !state.municipalityCode && !state.camera;
  let postalBrowserOpen = false, postalQuery = '', politicsOpen = false, profileElection: ElectionId = 'parliamentary';
  let electionBack: MapDomain | undefined;
  let atlasRanked = false, atlasLayersOpen = false;
  const atlasStatisticsOpen = new Set(['atlas_population']);
  const atlasHistoryPending = new Set<string>();
  const atlasPanelAbort = new AbortController();
  let prioritiesOpen = false, placesListOpen = false, placeListLimit = pageSize, professionalLayout: boolean | undefined;
  let indicatorPanel: typeof import('./area-profile-panel.ts') | undefined;
  let indicatorPanelRequest: Promise<void> | undefined;
  let postalProfileLoader: Promise<ReturnType<typeof import('./postal-profile.ts')['createPostalProfileLoader']>> | undefined;
  let selectedPostalProfile: { key: string; data: SelectedPostalProfile } | undefined;
  const openLayerLegends = new Set<MapLayer>();
  const root = el('section', 'map-platform'); root.setAttribute('aria-label', 'Finland map platform');
  const heading = el('header', 'mp-heading'), tabs = el('nav', 'mp-tabs'), notice = el('p', 'mp-notice');
  const playfulTabsSlot = el('div', 'mp-playful-tabs');
  const layout = el('div', 'mp-layout'), sidebar = el('aside', 'mp-sidebar'), controls = el('div', 'mp-sidebar-controls'), details = el('section', 'mp-details'), list = el('div', 'mp-list');
  const areaSearch = el('div', 'mp-area-search'), profile = el('section', 'mp-area-profile'), postalBrowser = el('section', 'mp-postal-browser');
  const indicators = el('section', 'mp-area-indicators'); indicators.hidden = true;
  const livabilityStatus = el('div', 'mp-livability-status'); livabilityStatus.hidden = true;
  const livabilityMeasure = el('div', 'mp-livability-measure'); livabilityMeasure.hidden = true;
  const electionControls = el('div', 'mp-election-controls');
  sidebar.id = `mp-settings-${++sidebarSequence}`;
  postalBrowser.id = `${sidebar.id}-postals`;
  const themeButton = el('button', 'mp-button mp-theme-toggle');
  const settingsButton = el('button', 'mp-button mp-mobile-settings');
  const mapColumn = el('div', 'mp-map-column'), mapFrame = el('div', 'mp-map-frame');
  const canvas = el('div', 'mp-map'), status = el('p', 'mp-status'); status.setAttribute('role', 'status');
  const mapTools = el('div', 'mp-map-tools'), atlasModes = el('div', 'mp-atlas-modes'), expandMap = el('button', 'mp-button mp-expand-map');
  const mapSearch = el('div', 'mp-map-search'), renderModes = el('div', 'mp-toolbar-render');
  const addressPopover = el('details', 'mp-address-popover'), addressSummary = el('summary', 'mp-button'), addressPanel = el('div', 'mp-address-panel');
  addressSummary.dataset.focusKey = 'address-toggle'; addressPopover.append(addressSummary, addressPanel);
  const homeMap = el('button', 'mp-button mp-map-home'); homeMap.type = 'button';
  const mapActions = el('div', 'mp-map-actions'), sidebarToggle = el('button', 'mp-button');
  const layerSettings = el('button', 'mp-button mp-tool-layers'); layerSettings.type = 'button';
  const moreTools = el('details', 'mp-more-tools'), moreSummary = el('summary', 'mp-button'), moreActions = el('div', 'mp-more-actions');
  const compareMaps = el('button', 'mp-button mp-compare-maps');
  const inspectCentre = el('button', 'mp-button mp-inspect-centre'), copyMap = el('button', 'mp-button mp-copy-map');
  const inspector = el('section', 'mp-inspector'), mapLink = el('label', 'mp-map-link'), mapLinkText = el('span'), mapLinkValue = el('input');
  const wheelLabel = el('label', 'mp-wheel'), wheelToggle = el('input'), wheelText = el('span');
  const mapSlot = el('div'), expandedMap = el('dialog', 'mp-expanded-map');
  const cooperativeGestures = () => touchPointer?.matches ? !expandedMap.open : !state.scrollZoom;
  function syncMapGestures() {
    if (!map || map.cooperativeGestures.isEnabled() === cooperativeGestures()) return;
    if (cooperativeGestures()) map.cooperativeGestures.enable();
    else map.cooperativeGestures.disable();
  }
  touchPointer?.addEventListener?.('change', syncMapGestures);
  const compass = el('span', 'mp-compass'); compass.innerHTML = compassSvg; compass.setAttribute('aria-hidden', 'true');
  const legend = el('section', 'mp-legend'), sources = el('details', 'mp-sources'), attribution = el('footer', 'mp-attribution');
  const live = el('span', 'mp-sr'); live.setAttribute('aria-live', 'polite');
  const atlasContainer = el('div', 'mp-atlas-workspace'); atlasContainer.hidden = true;
  expandMap.type = sidebarToggle.type = 'button'; expandMap.setAttribute('aria-haspopup', 'dialog');
  wheelToggle.type = 'checkbox'; wheelLabel.append(wheelToggle, wheelText);
  themeButton.type = settingsButton.type = 'button';
  settingsButton.setAttribute('aria-controls', sidebar.id);
  sidebarToggle.setAttribute('aria-controls', sidebar.id);
  mapActions.append(homeMap, settingsButton, sidebarToggle, layerSettings, expandMap); mapTools.setAttribute('role', 'group'); mapTools.append(mapSearch, addressPopover, renderModes, mapActions, atlasModes);
  compareMaps.type = 'button'; compareMaps.setAttribute('aria-haspopup', 'dialog');
  inspectCentre.type = copyMap.type = 'button';
  moreActions.append(compareMaps, inspectCentre, copyMap, wheelLabel); moreTools.append(moreSummary, moreActions); mapActions.append(moreTools);
  inspector.hidden = mapLink.hidden = true; mapLinkValue.readOnly = true; mapLinkValue.type = 'url'; mapLink.append(mapLinkText, mapLinkValue);
  mapFrame.append(mapTools, status, canvas, compass, inspector, mapLink);
  mapColumn.append(mapFrame, legend);
  sidebar.append(areaSearch, electionControls, profile, postalBrowser, livabilityMeasure, livabilityStatus, details, controls, list); layout.append(mapColumn, sidebar); mapSlot.append(layout);
  root.append(heading, playfulTabsSlot, mapSlot, notice, atlasContainer, attribution, sources, live, expandedMap); options.container.append(root);
  const mapTooltip = el('div', 'mp-map-tooltip'); mapTooltip.hidden = true; mapTooltip.setAttribute('role', 'tooltip'); mapFrame.append(mapTooltip);
  const t = () => copy[locale];
  const explorer = () => explorerCopy[locale];
  const vote = () => electionCopy[locale];
  const mt = () => mapCopy[locale];
  const at = () => appearanceCopy[locale];
  const dt = () => dashboardCopy[locale];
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
    themeButton.setAttribute('aria-pressed', String(!isDark()));
    updateMapAppearance();
    drawLegend();
    if (comparison?.open) comparison.setDark(isDark());
  }
  themeButton.addEventListener('click', () => {
    preferredTheme = isDark() ? 'light' : 'dark';
    try { view?.localStorage.setItem(themePreferenceKey, preferredTheme); } catch { /* Storage is optional. */ }
    applyTheme();
  });
  settingsButton.addEventListener('click', () => {
    sidebar.tabIndex = -1;
    sidebar.focus();
  });
  layerSettings.addEventListener('click', () => {
    const settings = controls.querySelector<HTMLDetailsElement>('.mp-map-options');
    if (!settings) return;
    if (sidebar.hidden) {
      sidebar.hidden = false;
      layout.classList.remove('mp-map-only');
      drawMapTools(); map?.resize();
    }
    settings.open = atlasLayersOpen = true;
    settings.querySelector<HTMLElement>('[data-focus-key="atlas-layers"]')?.focus();
  });
  homeMap.addEventListener('click', () => {
    zoomToCountry = true;
    setState({ municipalityCode: null, featureId: null, postalCode: undefined, election: undefined, camera: undefined });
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
      addressPopover.open = false;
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
    expandMap.title = expandMap.textContent;
    homeMap.textContent = explorer().country;
    homeMap.title = explorer().national;
    layerSettings.textContent = mt().layers;
    layerSettings.hidden = !!state.election || state.presentation === 'playful';
    layerSettings.setAttribute('aria-controls', sidebar.id);
    sidebarToggle.hidden = !expandedMap.open;
    sidebarToggle.textContent = sidebar.hidden ? mt().showSidebar : mt().hideSidebar;
    sidebarToggle.setAttribute('aria-expanded', String(!sidebar.hidden));
    settingsButton.textContent = explorer().area;
    moreSummary.textContent = at().more;
    settingsButton.hidden = !!expandedMap.open;
    sidebar.setAttribute('aria-label', explorer().area);
    wheelText.textContent = mt().wheel;
    wheelToggle.checked = state.scrollZoom;
    wheelToggle.disabled = mapFailed;
    expandMap.disabled = mapFailed && !expandedMap.open;
    compareMaps.textContent = comparisonLabels[locale].button;
    compareMaps.hidden = !!state.election;
    compareMaps.disabled = comparisonLoading || (state.domain === 'amenity'
      ? !amenity || !(amenity.catalog || amenity.cells.features.length)
      : !(platform?.domainCoverage?.[state.domain]?.feature_count || platform?.features.some(row => row.domain === state.domain)));
    if (comparison?.open && comparisonLocale !== locale) { comparisonLocale = locale; comparison.setLocale(locale); }
    inspectCentre.textContent = et().inspect; inspectCentre.disabled = !mapLoaded || mapFailed || (!!state.election && !electionBoundaries);
    copyMap.textContent = et().copy; mapLinkText.textContent = et().copyFallback;
  }
  expandMap.addEventListener('click', () => {
    if (expandedMap.open) { expandedMap.close(); return; }
    hideMapHover();
    mapSlot.style.minHeight = `${layout.offsetHeight}px`;
    sidebar.hidden = true; layout.classList.toggle('mp-map-only', true);
    expandedMap.append(layout);
    expandedMap.showModal();
    syncMapGestures();
    drawMapTools();
    map?.resize();
    expandMap.focus({ preventScroll: true });
  });
  expandedMap.addEventListener('close', () => {
    if (disposed) return;
    hideMapHover();
    mapSlot.append(layout);
    mapSlot.style.minHeight = '';
    sidebar.hidden = false; layout.classList.toggle('mp-map-only', false);
    syncMapGestures();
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
    const point = new maplibregl.Point(canvas.clientWidth / 2, canvas.clientHeight / 2);
    if (state.election) {
      const code = electionHit(point);
      if (code) { setState({ electionMunicipality: code }, false); details.tabIndex = -1; details.focus(); }
      else live.textContent = et().noHit;
    } else {
      const hits = mapHits(point), navigation = (!hits.length || postalBrowserOpen) && navigationHit(point);
      if (navigation) { selectNavigation(navigation); profile.tabIndex = -1; profile.focus(); }
      else inspectHits(hits, true);
    }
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
    atlasContainer.hidden = state.domain !== 'atlas' || !state.municipalityCode || !!state.election || !platform?.atlasWorkspace;
    if (atlasContainer.hidden) return;
    const pno = state.postalCode ?? platform?.features.find(f => f.id === state.featureId)?.pno;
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
  const selectedElection = () => electionData?.elections.find(election => election.id === state.election);
  const electionCode = () => state.electionMunicipality ?? (state.municipalityCode && /^\d{3}$/.test(state.municipalityCode) ? state.municipalityCode : null);
  const electionMeasure = () => {
    const party = selectedElection()?.parties.find(p => p.id === state.electionMeasure);
    return { id: party?.id ?? 'turnout', label: party ? `${partyName(party, locale)} · ${vote().share}` : vote().turnout };
  };
  function electionFeatures() {
    if (!electionBoundaries) return [];
    if (selectedElection()?.year !== 2023) return electionBoundaries.base.features;
    return historicalBoundaries ??= [...new Map([...electionBoundaries.base.features, ...electionBoundaries.changes2023.features]
      .map(feature => [feature.properties.code, feature])).values()];
  }
  function electionMunicipalities() {
    const names = new Map(municipalities().filter(m => /^\d{3}$/.test(m.code)).map(m => [m.code, m.names]));
    for (const { properties } of electionFeatures()) if (properties.names) names.set(properties.code, properties.names);
    for (const [code, municipality] of Object.entries(electionData?.historicalMunicipalities ?? {})) names.set(code, municipality.names);
    return names;
  }
  function fitElectionOverview() {
    if (!mapLoaded || !map || !electionBoundaries) return;
    const bounds: [[number, number], [number, number]] = state.election === 'aland_municipal' ? [[19.05, 59.6], [21.25, 60.55]] : finlandBounds;
    map.resize();
    map.fitBounds(bounds, { padding: 24, duration: 0 });
    zoomToElectionOverview = false;
  }
  function fitCountry() {
    if (!mapLoaded || !map) return;
    zoomToCountry = false;
    map.resize?.();
    map.fitBounds(finlandBounds, { padding: 30, duration: 0 });
  }
  function loadElections() {
    if (!electionData && !electionDataLoading && !electionDataFailed) {
      electionDataLoading = true;
      void import('./election-results.json').then(({ default: data }) => { electionData = data as ElectionData; }, () => { electionDataFailed = true; })
        .finally(() => { electionDataLoading = false; if (!disposed && (state.election || politicsOpen)) draw(); });
    }
  }
  function loadMunicipalBoundaries() {
    if (!electionBoundaries && !electionBoundariesLoading && !electionBoundariesFailed) {
      electionBoundariesLoading = true;
      void import('./election-boundaries.json').then(({ default: data }) => { electionBoundaries = data as ElectionBoundaries; }, () => { electionBoundariesFailed = true; })
        .finally(() => { electionBoundariesLoading = false; if (!disposed) draw(); });
    }
  }
  function emit() { options.onStateChange?.(getState()); }
  function metrics(domain: MapDomain = state.domain): PlatformMetric[] { return platform?.metrics.filter(m => m.domain === domain) ?? []; }
  function indexLabel(domain: MapDomain) {
    if (domain !== 'livability') return t().quality;
    if (platform?.catalog?.manifest.livability_index) return livabilityBetaCopy[locale];
    return hasQualityIndex(metrics(domain)) ? t().quality : livabilityGridCopy[locale];
  }
  function isFixture(domain: MapDomain) { return domain !== 'amenity' && (platform?.domainCoverage?.[domain]?.publication_state ?? platform?.publication_state) === 'fixture'; }
  function chooseObservedMetric() {
    if (state.election) return;
    if (state.domain === 'amenity') {
      if (state.metricId && !CATEGORIES.some(category => category === state.metricId)) state.metricId = null;
      return;
    }
    if (!platform || platform.catalog && platform.loadedMunicipalityCode !== state.municipalityCode) return;
    const rows = features();
    const available = metrics();
    if (available.some(m => m.id === state.metricId)) return;
    const eligible = available.filter(m => !m.enriched_only || rows.some(row => row.tier !== 'core'));
    state.metricId = hasQualityIndex(eligible)
      ? null
      : state.domain === 'livability'
        ? eligible.find(metric => observedLivabilityMetrics().has(metric.id))?.id ?? null
        : eligible.find(m => rows.some(row => values(row)[m.id] != null))?.id ?? eligible[0]?.id ?? null;
  }
  function municipalities() {
    const rows = new Map<string, { code: string; names: Parameters<typeof displayName>[0] }>(
      (electionBoundaries?.base.features ?? []).flatMap(({ properties: { code, names } }) => names ? [[code, { code, names }]] : []));
    for (const m of amenity?.municipalities ?? []) rows.set(m.code, { code: m.code, names: m.names });
    for (const m of platform?.searchIndex?.municipalities ?? []) rows.set(m.code, m);
    for (const domain of Object.values(platform?.domainCoverage ?? {})) for (const code of domain?.municipality_codes ?? []) if (!rows.has(code)) rows.set(code, { code, names: { fi: code, en: code, sv: code } });
    return [...rows.values()].sort((a, b) => displayName(a.names, locale).localeCompare(displayName(b.names, locale), locale));
  }
  function coverageCodes(domain = state.domain) {
    if (domain === 'amenity') return amenity?.catalog?.manifest.regions.flatMap(region => region.municipality_codes)
      ?? amenity?.municipalities.filter(m => m.coverage !== 'not_loaded').map(m => m.code) ?? [];
    return platform?.domainCoverage?.[domain]?.municipality_codes ?? [...new Set(features(domain).map(row => row.municipality_code))];
  }
  function findPostal(code = state.postalCode) {
    return code ? features('atlas').find(f => f.pno === code) : undefined;
  }
  function currentPostal() {
    return findPostal() ?? (state.domain === 'atlas' ? features('atlas').find(row => row.id === state.featureId && row.pno) : undefined);
  }
  function localPostals() {
    const code = state.municipalityCode;
    return (platform?.searchIndex?.areas ?? (platform?.features ?? []).filter(f => f.domain === 'atlas'))
      .filter(f => f.municipality_code === code && f.pno);
  }
  function selectMunicipality(code: string | null) {
    postalBrowserOpen = false; postalQuery = '';
    setState({ municipalityCode: code, featureId: null, postalCode: undefined });
  }
  function selectPostal(area: { id: string; pno?: string; municipality_code: string }) {
    if (!area.pno) return;
    postalBrowserOpen = false; postalQuery = '';
    inspectionHits = []; centreWasEmpty = false;
    setState({ municipalityCode: area.municipality_code, postalCode: area.pno, featureId: state.domain === 'atlas' ? area.id : null });
  }
  function features(domain: MapDomain = state.domain): PlatformRow[] {
    return platform?.features.filter(f => f.domain === domain && (!state.municipalityCode || f.municipality_code === state.municipalityCode)) ?? [];
  }
  function displayedRows(domain: 'atlas' | 'livability') {
    const resolution = mapResolution();
    return features(domain).filter(f => !f.spatial_resolution?.startsWith('h3_') || f.spatial_resolution === resolution);
  }
  let observedLivability: { data: LoadedPlatformDataset | null; code: string | null; resolution: ReturnType<typeof mapResolution>; ids: ReadonlySet<string> } | undefined;
  function observedLivabilityMetrics() {
    const code = state.municipalityCode, resolution = mapResolution();
    if (observedLivability?.data === platform && observedLivability.code === code && observedLivability.resolution === resolution) return observedLivability.ids;
    const ids = new Set<string>();
    for (const row of displayedRows('livability')) {
      for (const [id, value] of Object.entries(row.metrics)) if (value != null) ids.add(id);
    }
    observedLivability = { data: platform, code, resolution, ids };
    return ids;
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
    if (domain === 'livability' && !hasQualityIndex(domainMetrics)) {
      const observed = observedLivabilityMetrics();
      return domainMetrics.find(metric => observed.has(metric.id));
    }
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
    if (state.election) { if (zoomToElectionOverview) fitElectionOverview(); return; }
    if (!state.municipalityCode) { if (zoomToCountry) fitCountry(); return; }
    const place = state.domain === 'amenity' ? amenity?.places.find(p => p.id === state.featureId) : null;
    if (place) { map?.easeTo({ center: place.coordinates, zoom: 14, duration: 0 }); return; }
    const feature = features().find(f => f.id === state.featureId);
    const cell = state.domain === 'amenity' ? amenity?.cells.features.find(f => f.properties.cell_id === state.featureId) : null;
    if (feature?.geometry || cell) { fitGeometry((feature?.geometry ?? cell!.geometry), feature?.spatial_resolution === 'h3_r8' ? 11 : 14); return; }
    if (feature?.center) { map?.easeTo({ center: feature.center, zoom: feature.spatial_resolution === 'h3_r9' ? 14 : 11, duration: 0 }); return; }
    const postal = findPostal();
    if (postal?.geometry) { fitGeometry(postal.geometry); return; }
    const vector = platform?.vectorSources?.find(v => v.municipality_code === state.municipalityCode);
    if (state.domain === 'livability' && vector) { const b = vector.bounds; map?.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 30, maxZoom: 12, duration: 0 }); return; }
    const bounds = amenity?.manifest.focus_bounds?.[state.municipalityCode ?? ''] ?? amenity?.municipalities.find(m => m.code === state.municipalityCode)?.bounds;
    if (bounds) map?.fitBounds([[bounds[0], bounds[1]], [bounds[2], bounds[3]]], { padding: 30, maxZoom: 12, duration: 0 });
    else {
      const municipality = electionBoundaries?.base.features.find(f => f.properties.code === state.municipalityCode);
      if (municipality) fitGeometry(municipality.geometry, 11);
      else if (features()[0]?.geometry) fitGeometry(features()[0].geometry!);
    }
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
    if (state.layerOpacity[layer] !== undefined) return state.layerOpacity[layer];
    if (layer === 'atlas' && layer === state.domain && state.presentation === 'professional' && state.renderMode === 'cells') return .48;
    return layer === 'places' ? 1 : layer === state.domain ? .8 : layer === 'amenity' ? .18 : .28;
  }
  function domainShown(domain: MapDomain) {
    return domain === state.domain ? state.showPrimaryLayer : state.overlays.includes(domain);
  }
  function orderedLayers(): MapLayer[] {
    const defaults: MapLayer[] = [...DOMAINS.filter(domain => domain !== state.domain), state.domain, 'places'];
    return [...new Set([...state.layerOrder, ...defaults])];
  }
  function rasterSurface() {
    if (state.domain !== 'amenity' || !currentAmenityRegion() || !amenity) return;
    const metric = state.metricId ?? 'access';
    const artifact = amenity.manifest.artifacts[`surface_${metric}`], coordinates = amenity.manifest.surface_coordinates;
    if (artifact && coordinates) return { artifact, coordinates, manifestUrl: amenity.manifestUrl, key: `${amenity.manifest.release_id}:${metric}` };
  }
  function scoreHeatHasData() {
    if (state.domain === 'amenity') return displayedCells().some(f => (amenityScore(f) ?? 0) > 0 && heatPoint(f.geometry));
    const domainMetrics = metrics(), metric = mappedMetric(state.domain, domainMetrics);
    return displayedRows(state.domain).some(f => {
      const value = score(f, domainMetrics, metric);
      return value !== null && (state.domain === 'livability' || value > 0) && (f.center || f.geometry && heatPoint(f.geometry));
    });
  }
  function expectsRasterSurface() {
    const surface = rasterSurface();
    return !!surface && !(surface.key === surfaceKey && surfaceFailed);
  }
  function heatmapAvailable() { return expectsRasterSurface() || scoreHeatHasData(); }
  function usesScoreHeatmap() {
    return state.renderMode === 'heatmap' && !expectsRasterSurface() && (mapLoaded
      ? state.domain === 'livability' ? !!map?.getLayer(livabilityHeatLayer) : scoreHeatAvailable
      : scoreHeatHasData());
  }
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
  function updateLivabilityHeat(useHeat: boolean) {
    if (!map) return;
    if (map.getLayer(livabilityHeatLayer)) {
      map.removeLayer(livabilityHeatLayer);
      map.removeSource(livabilityHeatLayer);
      styleProperties.delete(`${livabilityHeatLayer}:visibility`);
      styleProperties.delete(`${livabilityHeatLayer}:raster-opacity`);
      layerOrderKey = '';
    }
    if (!useHeat) return;
    const raster = canvas.ownerDocument.createElement('canvas'), context = raster.getContext?.('2d');
    if (!context) return;
    const domainMetrics = metrics('livability'), metric = mappedMetric('livability', domainMetrics);
    const samples: HeatSample[] = [];
    for (const row of rowLookup.livability.values()) {
      const center = row.center ?? (row.geometry && heatPoint(row.geometry));
      if (center) samples.push({ center, score: score(row, domainMetrics, metric) });
    }
    const surface = livabilityHeatSurface(samples, mapResolution(), livabilityHeatPalette());
    if (!surface) return;
    raster.width = surface.width; raster.height = surface.height;
    const image = context.createImageData(surface.width, surface.height);
    image.data.set(surface.pixels);
    context.putImageData(image, 0, 0);
    map.addSource(livabilityHeatLayer, { type: 'canvas', canvas: raster, coordinates: surface.coordinates, animate: false });
    map.addLayer({ id: livabilityHeatLayer, type: 'raster', source: livabilityHeatLayer, paint: { 'raster-fade-duration': 0 } });
    layerOrderKey = '';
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
    if (electionBoundaries && sourceChanged('mp-municipalities', [electionBoundaries, state.domain, amenity?.catalog?.manifest ?? amenity, platform?.catalog?.manifest ?? platform])) {
      const covered = new Set(coverageCodes());
      setGeoJSON('mp-municipalities', electionBoundaries.base.features.map(feature => ({ ...feature, properties: { ...feature.properties, covered: covered.has(feature.properties.code) } })));
    }
    if (sourceChanged('mp-postal-navigation', [code, platform, state.postalCode, postalBrowserOpen])) {
      const postals = code && (postalBrowserOpen || state.postalCode) ? features('atlas') : [];
      setGeoJSON('mp-postal-navigation', postals.flatMap(f => f.pno && f.geometry && (postalBrowserOpen || f.pno === state.postalCode)
        ? [{ type: 'Feature', id: f.id, geometry: f.geometry, properties: { pno: f.pno } }] : []));
    }
    const election = selectedElection(), electionMetric = electionMeasure().id;
    if (election && electionBoundaries && sourceChanged('mp-elections', [election, electionBoundaries, electionMetric])) {
      setGeoJSON('mp-elections', electionFeatures().map(feature => ({ ...feature,
        properties: { code: feature.properties.code, value: electionValue(election, feature.properties.code, electionMetric) },
      })));
    }
    if (state.election) {
      syncPostalMarkers();
      orderMapLayers(); updateMapAppearance();
      return;
    }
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
    const useHeat = !!code && !state.election && state.renderMode === 'heatmap' && state.showPrimaryLayer && !expectsRasterSurface();
    const useLivabilityHeat = useHeat && state.domain === 'livability';
    if (sourceChanged(livabilityHeatLayer, useLivabilityHeat ? [...domainInputs('livability'), state.presentation] : [false])) updateLivabilityHeat(useLivabilityHeat);
    const heatInputs = !useHeat || useLivabilityHeat ? [false] : (state.domain === 'amenity' ? [state.domain, amenity, code, amenityMetric] : [state.domain, ...domainInputs(state.domain)]);
    if (sourceChanged('mp-score-heat', heatInputs)) {
      const selectedHeat: GeoJSON.Feature<GeoJSON.Point>[] = [];
      const addHeatPoint = (value: number | null, geometry?: GeoJSON.Polygon | GeoJSON.MultiPolygon, center?: GeoJSON.Position) => {
        if (value === null || value === 0) return;
        const coordinates = center ?? (geometry && heatPoint(geometry));
        if (coordinates) selectedHeat.push({ type: 'Feature', geometry: { type: 'Point', coordinates }, properties: { score: value } });
      };
      if (useHeat && state.domain === 'amenity') {
        for (const cell of cellLookup.values()) addHeatPoint(amenityScore(cell), cell.geometry);
      } else if (useHeat && state.domain === 'atlas') {
        const domainMetrics = metrics('atlas'), metric = mappedMetric('atlas', domainMetrics);
        for (const row of rowLookup.atlas.values()) addHeatPoint(score(row, domainMetrics, metric), row.geometry, row.center);
      }
      setGeoJSON('mp-score-heat', selectedHeat);
      scoreHeatAvailable = selectedHeat.length > 0;
    }
    syncPostalMarkers();
    orderMapLayers();
    void updateSurface();
    updateMapAppearance();
  }
  function orderMapLayers() {
    if (!map) return;
    const layers = orderedLayers(), raster = !!map.getLayer('mp-heat');
    const roadsOnTop = raster && state.showPrimaryLayer && state.renderMode === 'heatmap' && expectsRasterSurface();
    const livabilityHeat = !!map.getLayer(livabilityHeatLayer);
    const next = [state.domain, raster, roadsOnTop, livabilityHeat, ...layers].join(':');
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
      if (layer === 'livability' && livabilityHeat) {
        map.moveLayer(livabilityHeatLayer);
        map.moveLayer('mp-roads');
      }
      map.moveLayer(`mp-${layer}-outline`);
    }
    for (const layer of ['mp-municipality-line', 'mp-postal-fill', 'mp-postal-line', 'mp-election-fill', 'mp-election-outline']) map.moveLayer(layer);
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
    const local = !state.election && !!state.municipalityCode;
    const showHeat = local && usesScoreHeatmap() && state.showPrimaryLayer && layerOpacity(state.domain) > 0;
    const showRaster = local && surfaceVisible && state.showPrimaryLayer && layerOpacity('amenity') > 0;
    setStyle('mp-background', 'background-color', colors.water);
    setStyle('mp-land', 'fill-color', colors.land);
    setStyle('mp-land', 'visibility', local ? 'visible' : 'none');
    setStyle('mp-roads', 'visibility', local ? 'visible' : 'none');
    setStyle('mp-roads', 'line-color', colors.road);
    setStyle('mp-roads', 'line-opacity', state.presentation === 'playful' ? .55 : .52);
    setStyle('mp-score-heat', 'heatmap-color', ['interpolate', ['linear'], ['heatmap-density'], ...heatPalette().flat()]);
    setStyle('mp-score-heat', 'visibility', showHeat && state.domain !== 'livability' ? 'visible' : 'none');
    setStyle('mp-score-heat', 'heatmap-opacity', layerOpacity(state.domain));
    // At low zoom, many amenity cells contribute to each pixel. Ease in intensity as they spread apart.
    const heatIntensity: number | ExpressionSpecification = state.domain !== 'amenity' ? 1 : state.presentation === 'playful' ? .55
      : ['interpolate', ['exponential', 1.5], ['zoom'], 7, .006, 8, .025, 10, .14, 11, .38, 12, .75, 14, 1.6, 17, 1.8];
    setStyle('mp-score-heat', 'heatmap-intensity', heatIntensity);
    if (map.getLayer('mp-heat')) {
      setStyle('mp-heat', 'visibility', showRaster ? 'visible' : 'none');
      setStyle('mp-heat', 'raster-opacity', layerOpacity('amenity'));
    }
    if (map.getLayer(livabilityHeatLayer)) {
      setStyle(livabilityHeatLayer, 'visibility', showHeat ? 'visible' : 'none');
      setStyle(livabilityHeatLayer, 'raster-opacity', layerOpacity('livability'));
    }
    for (const domain of DOMAINS) {
      const active = state.domain === domain, opacity = layerOpacity(domain);
      const visibility = local && domainShown(domain) && opacity > 0 ? 'visible' : 'none';
      const heat = active && (showHeat || showRaster);
      const domainMetrics = metrics(domain);
      setStyle(`mp-${domain}-fill`, 'visibility', visibility);
      setStyle(`mp-${domain}-outline`, 'visibility', visibility);
      setStyle(`mp-${domain}-fill`, 'fill-color', paint(domain === 'livability' && vectorUrl ? vectorScoreExpression(domainMetrics, mappedMetric(domain, domainMetrics)?.id ?? null, state.weights, rowLookup.livability.values().next().value?.tier === 'core') : undefined, domain === 'amenity'));
      setStyle(`mp-${domain}-fill`, 'fill-opacity', heat ? 0 : opacity);
      const selected: ExpressionSpecification = ['==', ['get', 'id'], active ? state.featureId ?? '' : ''];
      setStyle(`mp-${domain}-outline`, 'line-color', state.presentation === 'playful' ? colors.outline : ['case', selected, colors.selection, colors.outline]);
      setStyle(`mp-${domain}-outline`, 'line-opacity', state.presentation === 'playful' ? opacity : ['case', selected, Math.min(1, opacity * 1.5), opacity * .65]);
      setStyle(`mp-${domain}-outline`, 'line-width', ['case', selected, 2.5, heat ? 0 : domain === 'amenity' ? .35 : 1]);
    }
    const placeOpacity = layerOpacity('places');
    setStyle('mp-places', 'visibility', local && placesShown() && placeOpacity > 0 ? 'visible' : 'none');
    setStyle('mp-places', 'circle-opacity', placeOpacity);
    setStyle('mp-places', 'circle-stroke-opacity', placeOpacity);
    const electionVisibility = state.election && selectedElection() && electionBoundaries ? 'visible' : 'none';
    setStyle('mp-election-fill', 'visibility', electionVisibility);
    setStyle('mp-election-outline', 'visibility', electionVisibility);
    setStyle('mp-election-fill', 'fill-color', ['case', ['==', ['get', 'value'], null], colors.missing,
      ['interpolate', ['linear'], ['number', ['get', 'value']], ...electionStops.flat()]]);
    setStyle('mp-election-outline', 'line-color', colors.outline);
    setStyle('mp-election-outline', 'line-width', ['case', ['==', ['get', 'code'], electionCode() ?? ''], 2.5, .5]);
    const covered = state.presentation === 'playful' ? '#809359' : isDark() ? '#5980a9' : '#a9bed8';
    const municipalityVisibility = !state.election && electionBoundaries ? 'visible' : 'none';
    setStyle('mp-municipality-fill', 'visibility', municipalityVisibility);
    setStyle('mp-municipality-line', 'visibility', municipalityVisibility);
    setStyle('mp-municipality-fill', 'fill-color', local ? colors.land : ['case', ['boolean', ['get', 'covered'], false], covered, colors.land]);
    setStyle('mp-municipality-line', 'line-color', ['case', ['==', ['get', 'code'], state.municipalityCode ?? ''], colors.selection, colors.outline]);
    setStyle('mp-municipality-line', 'line-opacity', local ? .65 : .52);
    setStyle('mp-municipality-line', 'line-width', ['case', ['==', ['get', 'code'], state.municipalityCode ?? ''], 2.1, .45]);
    setStyle('mp-postal-fill', 'visibility', local && postalBrowserOpen ? 'visible' : 'none');
    setStyle('mp-postal-fill', 'fill-color', colors.outline);
    setStyle('mp-postal-line', 'visibility', local && (postalBrowserOpen || state.postalCode) ? 'visible' : 'none');
    setStyle('mp-postal-line', 'line-color', ['case', ['==', ['get', 'pno'], state.postalCode ?? ''], colors.selection, colors.outline]);
    setStyle('mp-postal-line', 'line-width', ['case', ['==', ['get', 'pno'], state.postalCode ?? ''], 3, 1.1]);
    syncMapGestures();
    const nextMarkerStyle = [state.presentation, state.municipalityCode, state.domain, state.metricId, state.showPrimaryLayer, layerOpacity('amenity'), state.election].join(':');
    if (nextMarkerStyle !== markerStyle) {
      if (nextMarkerStyle.split(':', 1)[0] !== markerStyle.split(':', 1)[0]) for (const entry of mapMarkers) entry.width = undefined;
      markerStyle = nextMarkerStyle;
      for (const entry of mapMarkers) if (entry.oasis) entry.marker.getElement().style.opacity = String(layerOpacity('amenity'));
      arrangeMarkers();
    }
  }
  function mapHits(point: Point): MapHit[] {
    if (!state.municipalityCode) return [];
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
  function navigationHit(point: Point) {
    if (!map || !mapLoaded) return;
    if (postalBrowserOpen) {
      const pno = map.queryRenderedFeatures(point, { layers: ['mp-postal-fill'] })[0]?.properties.pno;
      const postal = typeof pno === 'string' ? findPostal(pno) : undefined;
      if (postal) return { postal, name: `${pno} · ${displayName(postal.names, locale)}` };
    }
    const code = map.queryRenderedFeatures(point, { layers: ['mp-municipality-fill'] })[0]?.properties.code;
    if (typeof code !== 'string' || code === state.municipalityCode) return;
    const names = electionBoundaries?.base.features.find(f => f.properties.code === code)?.properties.names;
    return { code, name: names ? displayName(names, locale) : code };
  }
  function selectNavigation(hit: NonNullable<ReturnType<typeof navigationHit>>) {
    if (hit.postal) selectPostal(hit.postal);
    else if (hit.code) selectMunicipality(hit.code);
  }
  function showNavigationHover(hit: NonNullable<ReturnType<typeof navigationHit>>, point: Point) {
    if (hit.name === lastHover || hit.name === dismissedHover) return;
    clearTimeout(hoverLeaveTimer);
    const row = el('div'); row.append(el('strong', '', hit.name));
    if (hit.code) row.append(el('span', '', coverageCodes().includes(hit.code) ? explorer().available : explorer().outside));
    mapTooltip.replaceChildren(row); lastHover = hit.name; mapTooltip.hidden = false; positionMapTooltip(point);
  }
  function electionHit(point: Point): string | undefined {
    if (!map || !mapLoaded || !electionBoundaries || !selectedElection()) return;
    const code = map.queryRenderedFeatures(point, { layers: ['mp-election-fill'] })[0]?.properties.code;
    return typeof code === 'string' ? code : undefined;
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
    return { name: [feature.pno, displayName(feature.names, locale)].filter(Boolean).join(' '), data: `${metric?.labels[locale] ?? indexLabel(layer)} · ${formatted}` };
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
    positionMapTooltip(point);
  }
  function positionMapTooltip(point: Point) {
    if (!map) return;
    map.getCanvas().style.cursor = 'pointer';
    const gap = 12, width = mapTooltip.offsetWidth, height = mapTooltip.offsetHeight;
    const offsetX = point.x + gap + width <= canvas.clientWidth ? point.x + gap : point.x - width - gap;
    const offsetY = point.y + gap + height <= canvas.clientHeight ? point.y + gap : point.y - height - gap;
    mapTooltip.style.left = `${canvas.offsetLeft + Math.max(4, offsetX)}px`;
    mapTooltip.style.top = `${canvas.offsetTop + Math.max(4, offsetY)}px`;
  }
  function showElectionHover(point: Point) {
    const code = electionHit(point), election = selectedElection();
    if (!code || !election) { hideMapHover(); dismissedHover = ''; return; }
    const key = `${election.id}:${code}`;
    if (key === lastHover || key === dismissedHover) return;
    const measure = electionMeasure(), value = electionValue(election, code, measure.id);
    const name = electionMunicipalities().get(code)?.[locale] ?? code;
    const line = el('div'); line.append(el('strong', '', name), el('span', '', `${measure.label} · ${value === null ? t().noData : electionPercent(locale, value)}`));
    lastHover = key; mapTooltip.replaceChildren(line); mapTooltip.hidden = false; positionMapTooltip(point);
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
    const selectedMetrics = metric ? [metric] : qualityIndexMetrics(domainMetrics).filter(m => m.direction !== 'neutral' && (row.tier !== 'core' || !m.enriched_only) && (m.index_required || (weights[m.id] ?? m.default_weight) > 0));
    const vintages = [...new Set(selectedMetrics.flatMap(m => m.vintage ? [m.vintage] : []))];
    const coverage = platform.domainCoverage?.[layer];
    const boundary = layer === 'atlas' ? platform.atlasWorkspace?.geometry_release_id : undefined;
    return { ...common, area_name: [row.pno, displayName(row.names, locale)].filter(Boolean).join(' '), municipality_code: row.municipality_code,
      measure_name: metric?.labels[locale] ?? indexLabel(layer), observation_year: year ?? (layer === 'atlas' && metric?.vintage && /^\d{4}$/.test(metric.vintage) ? Number(metric.vintage) : null),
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
    if (state.election) { inspector.hidden = true; return; }
    inspector.replaceChildren(); inspector.setAttribute('aria-label', et().inspected);
    const sidebarPostal = state.domain === 'atlas' && !!state.postalCode && inspectionHits.length === 0;
    const selected = inspectorDismissed || sidebarPostal ? undefined : inspectionReference();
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
    const showPostals = postalMarkers.length > 0 && map.getZoom() >= 10;
    for (const entry of mapMarkers) {
      if (showPostals) { entry.marker.getElement().style.visibility = 'hidden'; continue; }
      const point = map.project(entry.marker.getLngLat()), node = entry.marker.getElement();
      const width = entry.width ??= entry.oasis ? 44 : Math.max(60, node.getBoundingClientRect().width);
      const visible = !!state.municipalityCode && !state.election && currentRegion && (!entry.oasis || showOases) && point.x > width / 2 && point.x < size.width - width / 2 && point.y > 20 && point.y < size.height - 28 && !occupied.some(p => Math.abs(p.x - point.x) < (p.width + width) / 2 + 10 && Math.abs(p.y - point.y) < 30);
      const visibility = visible ? 'visible' : 'hidden';
      if (node.style.visibility !== visibility) node.style.visibility = visibility;
      if (visible) occupied.push({ x: point.x, y: point.y, width });
    }
    for (const entry of postalMarkers) {
      const point = map.project(entry.marker.getLngLat()), node = entry.marker.getElement();
      const width = entry.width ??= Math.max(50, node.getBoundingClientRect().width);
      const visible = showPostals && point.x > width / 2 + 8 && point.x < size.width - width / 2 - 8 && point.y > 22 && point.y < size.height - 44 && !occupied.some(p => Math.abs(p.x - point.x) < (p.width + width) / 2 + 12 && Math.abs(p.y - point.y) < 34);
      node.style.visibility = visible ? 'visible' : 'hidden';
      if (visible) occupied.push({ x: point.x, y: point.y, width });
    }
  }
  function syncPostalMarkers() {
    const show = state.presentation === 'professional' && state.domain === 'atlas' && !state.election && !usesScoreHeatmap() && state.showPrimaryLayer && layerOpacity('atlas') > 0 && !!state.municipalityCode;
    if (!map || !sourceChanged('postal-labels', [show, platform, state.municipalityCode, state.postalCode, state.featureId, locale])) return;
    for (const { marker } of postalMarkers.splice(0)) marker.remove();
    if (show) {
      const areas = features('atlas');
      const selected = areas.find(area => area.pno === state.postalCode || area.id === state.featureId);
      for (const area of selected ? [selected, ...areas.filter(area => area !== selected)] : areas) {
        const near: [number, number] | undefined = area === selected && state.camera ? [state.camera[0], state.camera[1]] : undefined;
        const coordinates = area.geometry && (near ? polygonPoint(area.geometry, near) : heatPoint(area.geometry));
        if (!coordinates || !area.pno) continue;
        const label = el('span', `mp-postal-label${area === selected ? ' is-selected' : ''}`);
        label.append(el('strong', '', area.pno), el('span', '', displayName(area.names, locale)));
        label.setAttribute('aria-hidden', 'true');
        postalMarkers.push({ marker: new maplibregl.Marker({ element: label }).setLngLat(coordinates).addTo(map), oasis: false });
      }
    }
    arrangeMarkers();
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
    const name = metric?.labels[locale] ?? (layer === 'amenity' ? category && state.domain === layer ? categoryNames[locale][category] : dt().accessibility
      : indexLabel(layer));
    if (layer === state.domain && usesScoreHeatmap()) {
      content.append(el('strong', '', `${name} · ${mt().heatmap}`));
      if (layer === 'livability') {
        const [low, high] = metric?.direction === 'neutral' && metric.p05 !== null && metric.p95 !== null
          ? [formatValue(metric.p05, metric.unit), formatValue(metric.p95, metric.unit)] : [at().low, at().high];
        appendScale(livabilityHeatPalette(), low, high);
        content.append(el('span', 'mp-legend-note', livabilityHeatCopy[locale]));
        return content;
      }
      const palette = heatPalette();
      const low = palette[1][0];
      appendScale(palette.slice(1).map(([value, color]) => [(value - low) / (1 - low) * 100, color] as const), mt().intensityLow, mt().intensityHigh);
      content.append(el('span', 'mp-legend-note', mt().concentration));
      return content;
    }
    content.append(el('strong', '', name));
    const hasObserved = layer === 'amenity' ? displayedCells().some(f => amenityScore(f) !== null) : displayedRows(layer).some(f => score(f) !== null);
    const raster = layer === 'amenity' && state.renderMode === 'heatmap' && expectsRasterSurface();
    if (hasObserved || raster) {
      const stops = raster || state.presentation === 'playful' ? mapTheme.stops as [number, string][] : scoreStops;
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
    legend.setAttribute('aria-label', et().legend);
    if (state.election) {
      legend.hidden = false;
      const election = selectedElection();
      const layout = el('div', 'mp-election-legend');
      const content = el('div', 'mp-layer-legend-body');
      if (electionBoundariesFailed) content.append(el('span', '', vote().mapUnavailable));
      else if (!election || !electionBoundaries) content.append(el('span', '', electionDataFailed ? vote().unavailable : t().loading));
      else {
        const scale = el('span', 'mp-gradient'), endpoints = el('div', 'mp-scale-endpoints');
        scale.style.background = `linear-gradient(90deg,${electionStops.map(([value, color]) => `${color} ${value}%`).join(',')})`;
        scale.setAttribute('aria-hidden', 'true');
        endpoints.append(el('span', '', electionPercent(locale, 0)), el('span', '', electionPercent(locale, 100)));
        const key = el('span', 'mp-legend-key'), swatch = el('i');
        swatch.style.backgroundColor = basemap().missing; swatch.setAttribute('aria-hidden', 'true');
        key.append(swatch, document.createTextNode(t().noData));
        const source = el('a', '', vote().boundarySource);
        source.href = 'https://stat.fi/en/services/statistical-data-services/geographic-data/statistical-areas/municipality-based-statistical-units';
        const notes = el('div', 'mp-legend-keys'); notes.append(key, source);
        content.append(el('strong', '', `${electionMeasure().label} · ${election.year}`), scale, endpoints, notes);
        const filters = el('div', 'mp-election-map-controls');
        filters.append(electionSelect(vote().map, 'election-measure', electionMeasure().id,
          [['turnout', vote().turnout], ...election.parties.map(party => [party.id, partyName(party, locale)] as [string, string])],
          value => setState({ electionMeasure: value })));
        const overview = el('button', 'mp-button mp-election-overview', election.id === 'aland_municipal' ? alandOverview[locale] : vote().overview);
        overview.type = 'button'; overview.disabled = !mapLoaded || mapFailed;
        overview.addEventListener('click', fitElectionOverview); filters.append(overview);
        layout.append(content, filters);
      }
      if (!layout.children.length) layout.append(content);
      legend.replaceChildren(layout);
      return;
    }
    if (!state.municipalityCode) {
      legend.hidden = false;
      const panel = el('div', 'mp-national-legend'), keys = el('div', 'mp-legend-keys');
      panel.append(el('strong', '', t()[state.domain]));
      for (const [cls, label] of [['is-covered', explorer().available], ['is-outside', explorer().outside]]) {
        const key = el('span', 'mp-legend-key'), swatch = el('i', cls); swatch.setAttribute('aria-hidden', 'true');
        key.append(swatch, document.createTextNode(label)); keys.append(key);
      }
      const source = el('a', '', vote().boundarySource);
      source.href = 'https://stat.fi/en/services/statistical-data-services/geographic-data/statistical-areas/municipality-based-statistical-units';
      panel.append(keys, source); legend.replaceChildren(panel);
      return;
    }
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
  function drawAtlasMode() {
    atlasModes.hidden = !state.election;
    if (atlasModes.hidden) return;
    const button = el('button', 'mp-button', `← ${vote().statistics}`); button.type = 'button';
    button.addEventListener('click', () => {
      const domain = electionBack ?? 'atlas'; electionBack = undefined;
      setState({ domain, election: undefined });
    });
    atlasModes.replaceChildren(button);
  }
  function electionSelect(label: string, key: string, selected: string | null, options: [string, string][], change: (value: string) => void) {
    const wrapper = el('label', 'mp-label', label), input = el('select', 'mp-input');
    input.dataset.focusKey = key;
    for (const [value, name] of options) { const option = el('option', '', name); option.value = value; input.append(option); }
    input.value = selected ?? '';
    input.addEventListener('change', () => change(input.value));
    wrapper.append(input); return wrapper;
  }
  function drawElectionControls() {
    const election = selectedElection();
    if (!election) return;
    electionControls.append(electionSelect(vote().election, 'election', election.id, electionData!.elections.map(edition => [edition.id, `${vote()[edition.id]} · ${edition.year}`]),
      value => setState({ election: electionData!.elections.find(edition => edition.id === value)?.id, electionMeasure: undefined })));
    const municipalityOptions = [...electionMunicipalities()]
      .filter(([code]) => election.id === 'parliamentary' || !electionData?.historicalMunicipalities?.[code])
      .map(([code, names]): [string, string] => [code, displayName(names, locale)])
      .sort((left, right) => left[1].localeCompare(right[1], locale));
    const code = electionCode();
    electionControls.append(electionSelect(t().municipality, 'election-municipality', code, [['', vote().choose], ...municipalityOptions],
      value => setState({ electionMunicipality: value || undefined })));
  }
  function statsRows(entries: [string, string, string?][]) {
    const rows = el('dl', 'mp-profile-rows');
    for (const [label, value, note] of entries) {
      const row = el('div'), term = el('dt', '', label);
      if (note) term.append(el('small', '', note));
      row.append(term, el('dd', '', value)); rows.append(row);
    }
    return rows;
  }
  function drawPoliticalSection(code: string) {
    const disclosure = el('details', 'mp-profile-section mp-political'), summary = el('summary', '', explorer().politics);
    summary.dataset.focusKey = 'area-election-results'; disclosure.open = politicsOpen; disclosure.append(summary);
    disclosure.addEventListener('toggle', () => {
      if (!root.contains(disclosure) || politicsOpen === disclosure.open) return;
      politicsOpen = disclosure.open;
      if (politicsOpen) loadElections();
      drawProfile(); profile.querySelector<HTMLElement>('[data-focus-key="area-election-results"]')?.focus({ preventScroll: true });
    });
    if (!politicsOpen) return disclosure;
    const election = electionData?.elections.find(edition => edition.id === profileElection);
    if (!election) { disclosure.append(el('p', 'mp-muted', electionDataFailed ? vote().unavailable : t().loading)); return disclosure; }
    const municipality = municipalities().find(m => m.code === code), source = election.source ?? electionData!.source;
    const municipalityName = municipality ? displayName(municipality.names, locale) : code;
    disclosure.append(el('p', 'mp-muted', `${explorer().municipalityScope} · ${municipalityName}`));
    disclosure.append(electionSelect(vote().election, 'profile-election', election.id, electionData!.elections.map(edition => [edition.id, `${vote()[edition.id]} · ${edition.year}`]), value => {
      const edition = electionData!.elections.find(item => item.id === value);
      if (edition) { profileElection = edition.id; drawProfile(); profile.querySelector<HTMLElement>('[data-focus-key="profile-election"]')?.focus({ preventScroll: true }); }
    }));
    disclosure.append(electionProfile(election, source, code, municipalityName, locale, 'turnout'));
    const showMap = el('button', 'mp-button', explorer().electionMap); showMap.type = 'button';
    showMap.addEventListener('click', () => {
      electionBack = state.domain;
      setState({ domain: 'atlas', election: election.id, electionMunicipality: code });
    });
    disclosure.append(showMap);
    return disclosure;
  }
  function drawProfile() {
    profile.replaceChildren(); profile.hidden = !!state.election;
    if (profile.hidden) return;
    const text = explorer(), code = state.municipalityCode;
    const postal = currentPostal();
    const professional = state.presentation === 'professional';
    const number = new Intl.NumberFormat(locale), coverage = coverageCodes();
    const municipality = municipalities().find(m => m.code === code);
    const name = municipality ? displayName(municipality.names, locale) : code ?? text.country;
    const heading = el('h3', 'mp-profile-title', postal ? displayName(postal.names, locale) : name);
    const level = postal ? [postal.pno, name].join(' · ') : code ? t().municipality : text.national;
    if (state.presentation === 'professional') profile.append(heading, el('p', 'mp-atlas-kicker', level));
    else profile.append(el('p', 'mp-atlas-kicker', level), heading);
    if (!code) {
      profile.append(el('p', 'mp-muted', text.choose));
      if (coverage.length) profile.append(statsRows([[`${t()[state.domain]} · ${text.municipalities}`, number.format(coverage.length)]]));
      return;
    }
    const isPostal = !!postal || !!state.postalCode;
    if (isPostal) {
      const back = el('button', 'mp-button mp-postal-action', `← ${text.back}`); back.type = 'button'; back.dataset.focusKey = 'explore-postal';
      back.addEventListener('click', () => selectMunicipality(code));
      profile.append(back);
    }
    const postals = localPostals();
    if (!isPostal || professional) {
      const label = professional ? exploreAllPostals[locale] : text.explore;
      const drill = el('button', 'mp-button mp-postal-action mp-browse-postals', label); drill.type = 'button';
      drill.dataset.focusKey = isPostal ? 'browse-postals' : 'explore-postal';
      drill.setAttribute('aria-controls', postalBrowser.id);
      drill.setAttribute('aria-expanded', String(postalBrowserOpen));
      if (professional && postals.length) {
        const count = el('span', 'mp-postal-count', number.format(postals.length)); count.setAttribute('aria-hidden', 'true'); drill.append(count);
      }
      drill.addEventListener('click', () => {
        postalBrowserOpen = !postalBrowserOpen; postalQuery = ''; draw();
        if (postalBrowserOpen) postalBrowser.querySelector<HTMLElement>('[data-focus-key="postal-filter"]')?.focus({ preventScroll: true });
      });
      profile.append(drill);
    }
    if (!postal) {
      const rows: [string, string, string?][] = [];
      const official = amenity?.municipalities.find(m => m.code === code);
      if (!professional && official?.population != null) rows.push([text.population, number.format(official.population), official.population_reference_date ?? undefined]);
      if (!professional && postals.length) rows.push([text.postals, number.format(postals.length)]);
      if (state.domain === 'amenity' && currentAmenityRegion()) {
        const analysed = displayedCells().filter(cell => !amenityUnmeasured(cell) && amenityScore(cell, null) !== null).length;
        if (analysed) rows.push([text.cells, number.format(analysed)]);
        const points = amenity?.places.filter(place => place.municipality_code === code).length ?? 0;
        if (points) rows.push([text.points, number.format(points)]);
      }
      if (state.domain === 'livability' && displayedRows('livability').length) rows.push([text.grid, number.format(displayedRows('livability').length)]);
      if (rows.length) profile.append(statsRows(rows));
      if (!coverage.includes(code) && !initialLoading && !regionLoading) profile.append(el('p', 'mp-muted', text.outside));
    } else if (!professional && state.domain !== 'atlas') {
      const context = metrics('atlas').filter(metric => atlasHighlights.includes(metric.id) && postal.metrics[metric.id] != null);
      if (context.length) profile.append(el('h4', 'mp-profile-subtitle', text.postalContext), statsRows(context.map(metric => [metric.labels[locale], formatValue(postal.metrics[metric.id]!, metric.unit), metric.vintage])));
    }
    if (/^\d{3}$/.test(code)) profile.append(drawPoliticalSection(code));
  }
  function drawPostalBrowser() {
    postalBrowser.replaceChildren(); postalBrowser.hidden = !!state.election || !postalBrowserOpen || !state.municipalityCode;
    if (postalBrowser.hidden) return;
    const text = explorer(), label = el('label', 'mp-label', text.postalFilter), field = el('input', 'mp-input');
    field.type = 'search'; field.value = postalQuery; field.placeholder = '20100'; field.dataset.focusKey = 'postal-filter'; label.append(field);
    const results = el('div', 'mp-postal-results'); postalBrowser.append(el('h4', '', text.postals), label);
    const metric = state.presentation === 'professional' && state.domain === 'atlas' ? metrics().find(item => item.id === state.metricId) : undefined;
    const observed = new Map(metric ? features('atlas').map(row => [row.id, values(row)[metric.id]]) : []);
    if (metric && observed.size) {
      const rank = el('label', 'mp-layer-toggle'), toggle = el('input'); toggle.type = 'checkbox'; toggle.checked = atlasRanked;
      toggle.dataset.focusKey = 'atlas-rank';
      toggle.addEventListener('change', () => { atlasRanked = toggle.checked; render(); });
      rank.append(toggle, document.createTextNode(atlasCopy[locale].rank)); postalBrowser.append(rank);
    }
    postalBrowser.append(results);
    const render = () => {
      const query = normaliseSearch(postalQuery.trim());
      const areas = localPostals().filter(area => [area.pno ?? '', ...Object.values(area.names)].some(name => normaliseSearch(name).includes(query)))
        .sort((a, b) => (metric && atlasRanked ? (observed.get(b.id) ?? -Infinity) - (observed.get(a.id) ?? -Infinity) : 0) || (a.pno ?? '').localeCompare(b.pno ?? ''));
      results.replaceChildren();
      for (const area of areas) {
        const button = el('button', 'mp-result', `${area.pno} · ${displayName(area.names, locale)}`); button.type = 'button';
        button.setAttribute('aria-current', String(area.pno === state.postalCode));
        const value = observed.get(area.id);
        if (metric && atlasRanked && value != null) button.append(el('small', 'mp-postal-value', formatValue(value, metric.unit)));
        button.addEventListener('click', () => { selectPostal(area); profile.querySelector<HTMLElement>('[data-focus-key="explore-postal"]')?.focus({ preventScroll: true }); });
        results.append(button);
      }
      if (!areas.length) results.append(el('p', 'mp-muted', query ? t().noAreas : text.noPostals));
    };
    field.addEventListener('input', () => { postalQuery = field.value; render(); }); render();
  }
  function drawAreaIndicators() {
    const code = state.municipalityCode;
    indicators.hidden = state.presentation !== 'professional' || !!state.election || !code || !/^\d{3}$/.test(code) || !platform || isFixture('atlas');
    if (indicators.hidden || !code) return;
    if (!indicatorPanel) {
      indicatorPanelRequest ??= import('./area-profile-panel.ts').then(module => {
        indicatorPanel = module;
        if (!disposed) drawAreaIndicators();
      }).catch(() => {
        if (!disposed) indicators.replaceChildren(el('p', 'mp-muted', t().error));
      });
      return;
    }
    const postal = currentPostal(), pno = postal?.pno;
    const sources = options.atlasProfileSources;
    const compatible = sources && platform?.catalog?.manifest.evidence?.some(pin => pin.sha256 === sources.geometrySha256);
    if (pno && compatible) {
      const key = `${code}:${pno}`;
      if (selectedPostalProfile?.key !== key) {
        const selection = { key, data: { loading: true } as SelectedPostalProfile };
        selectedPostalProfile = selection;
        postalProfileLoader ??= import('./postal-profile.ts').then(({ createPostalProfileLoader }) => createPostalProfileLoader(sources, atlasPanelAbort.signal, fetcher));
        void postalProfileLoader.then(loader => Promise.allSettled([loader.statistics(pno, code), loader.spatial(pno), loader.prices(pno)]))
          .then(([statistics, spatial, prices]) => {
            selection.data = {
              statistics: statistics.status === 'fulfilled' ? statistics.value : undefined,
              spatial: spatial.status === 'fulfilled' ? spatial.value : undefined,
              prices: prices.status === 'fulfilled' ? prices.value : undefined,
              incomplete: [statistics, spatial, prices].some(result => result.status === 'rejected'),
            };
          }).catch(() => { selection.data = { incomplete: true }; })
          .finally(() => { if (!disposed && selectedPostalProfile === selection) drawAreaIndicators(); });
      }
    } else selectedPostalProfile = undefined;
    indicatorPanel.drawAreaProfile(indicators, { locale, municipality: code, postal, extra: selectedPostalProfile?.data, amenity: currentAmenityRegion() && amenity?.manifest.kind !== 'fixture' ? amenity ?? undefined : undefined });
  }
  function drawLivabilityStatus() {
    livabilityStatus.hidden = state.domain !== 'livability' || !!state.election || !platform;
    if (livabilityStatus.hidden || !platform) return;
    const code = state.municipalityCode, resolution = mapResolution();
    if (!sourceChanged('livability-status', [platform, code, resolution, locale, state.presentation])) return;
    const preview = options.livabilityPreviewUrl;
    const href = preview && ['https:', 'http:'].includes(preview.protocol) ? writePlatformState(preview, {
      ...state, domain: 'livability', renderMode: 'cells', featureId: null, postalCode: undefined, metricId: null,
      camera: undefined, pin: null, weights: {}, overlays: [], showPrimaryLayer: true,
    }).href : undefined;
    livabilityStatus.replaceChildren(renderLivabilityReadiness(platform, code, resolution, locale, href));
  }
  function draw() {
    if (disposed) return;
    const focusKey = root.contains(document.activeElement) ? (document.activeElement as HTMLElement)?.dataset.focusKey : undefined;
    root.lang = locale; root.dataset.presentation = state.presentation; root.dataset.domain = state.domain; root.dataset.theme = isDark() ? 'dark' : 'light';
    const professional = state.presentation === 'professional';
    tabs.remove(); playfulTabsSlot.hidden = professional;
    heading.replaceChildren();
    const title = el('h2', '', professional ? dt().title : t().title), appearance = el('div', 'mp-appearance');
    const modes = el('div', 'mp-modes'); modes.setAttribute('role', 'group'); modes.setAttribute('aria-label', locale === 'fi' ? 'Näkymä' : locale === 'sv' ? 'Visning' : 'Presentation');
    for (const mode of ['professional', 'playful'] as const) { const button = el('button', 'mp-button', mode === 'playful' ? dt().fun : t().professional); button.type = 'button'; button.dataset.focusKey = `mode-${mode}`; button.setAttribute('aria-pressed', String(state.presentation === mode)); button.addEventListener('click', () => setState({ presentation: mode })); modes.append(button); }
    themeButton.textContent = dt().light; themeButton.dataset.focusKey = 'theme';
    themeButton.hidden = !professional;
    themeButton.setAttribute('aria-pressed', String(!isDark()));
    appearance.append(modes, themeButton);
    heading.append(title);
    (professional ? heading : playfulTabsSlot).append(tabs);
    heading.append(appearance); tabs.replaceChildren(); tabs.setAttribute('aria-label', locale === 'fi' ? 'Karttataso' : locale === 'sv' ? 'Kartlager' : 'Map lens');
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
    notice.hidden = !!state.election || !state.municipalityCode;
    controls.replaceChildren(); areaSearch.replaceChildren(); mapSearch.replaceChildren(); renderModes.replaceChildren(); livabilityMeasure.replaceChildren();
    livabilityMeasure.hidden = state.domain !== 'livability' || !!state.election || !state.municipalityCode;
    areaSearch.hidden = !!state.election;
    mapSearch.hidden = !professional || !!state.election;
    renderModes.hidden = !professional || !!state.election || sourceInventory;
    addressPopover.hidden = !professional || !addressSearch || !!state.election;
    addressSummary.textContent = dt().address;
    if (addressPopover.hidden) addressPopover.open = false;
    if (professionalLayout !== professional) {
      professionalLayout = professional;
      mapActions.replaceChildren(homeMap, settingsButton, sidebarToggle, layerSettings, expandMap, ...(professional ? [] : [compareMaps]), moreTools);
      moreActions.replaceChildren(...(professional ? [compareMaps] : []), inspectCentre, copyMap, wheelLabel);
      sidebar.replaceChildren(...(professional ? [] : [areaSearch]), electionControls, profile, postalBrowser, livabilityMeasure, livabilityStatus, details, indicators, controls, ...(professional ? [areaSearch] : []), list);
    }
    electionControls.replaceChildren(); electionControls.hidden = !state.election;
    drawLivabilityStatus();
    drawAtlasMode();
    if (state.election) {
      loadElections(); loadMunicipalBoundaries(); drawElectionControls(); drawProfile(); drawPostalBrowser();
      drawStatus(); drawDetails(); drawList(); drawSources(); updateMap(); drawLegend(); drawInspection(); syncAtlasWorkspace();
      syncOverviewMarkers();
      if (zoomToElectionOverview) fitElectionOverview();
      if (focusKey && document.activeElement === document.body) root.querySelector<HTMLElement>(`[data-focus-key="${focusKey}"]`)?.focus({ preventScroll: true });
      return;
    }
    if (!state.municipalityCode) loadMunicipalBoundaries();
    const label = el('label', 'mp-label'), search = el('input', 'mp-input'); search.type = 'search'; search.placeholder = professional ? dt().place : 'Turku / Åbo, 20100…';
    search.value = searchQuery; search.dataset.focusKey = 'area-search'; label.append(el('span', '', t().search), search);
    const searchContainer = professional ? mapSearch : areaSearch;
    const results = el('div', 'mp-search-results'); searchContainer.append(label, results);
    function drawSearchResults() {
      results.replaceChildren(); const query = normaliseSearch(searchQuery.trim()); if (!query) return;
      const areas = platform?.searchIndex?.areas ?? platform?.features.filter(f => f.domain === 'atlas') ?? [];
      const hits = areas.filter(f => [f.pno ?? '', ...Object.values(f.names)].some(n => normaliseSearch(n).includes(query))).slice(0, 8);
      for (const f of hits) { const button = el('button', 'mp-result', `${f.pno ?? ''} ${f.names[locale]}`); button.type = 'button'; button.addEventListener('click', () => { searchQuery = search.value = ''; drawSearchResults(); selectPostal(f); }); results.append(button); }
      for (const m of municipalities().filter(m => Object.values(m.names).some(n => normaliseSearch(n).includes(query))).slice(0, 8)) { const button = el('button', 'mp-result', displayName(m.names, locale)); button.type = 'button'; button.addEventListener('click', () => { searchQuery = search.value = ''; selectMunicipality(m.code); }); results.append(button); }
    }
    search.addEventListener('input', () => { searchQuery = search.value; drawSearchResults(); });
    if (searchQuery) drawSearchResults();
    const municipalityLabel = el('label', 'mp-label', t().municipality), municipality = el('select', 'mp-input'); municipality.dataset.focusKey = 'municipality';
    const overview = el('option', '', explorer().country); overview.value = ''; municipality.append(overview);
    for (const m of municipalities()) { const option = el('option', '', displayName(m.names, locale)); option.value = m.code; municipality.append(option); }
    municipality.value = state.municipalityCode ?? ''; municipality.addEventListener('change', () => selectMunicipality(municipality.value || null)); municipalityLabel.append(municipality); areaSearch.append(municipalityLabel);
    const settings = el('details', 'mp-atlas-settings mp-map-options'), settingSummary = el('summary', '', atlasCopy[locale].layers);
    settingSummary.dataset.focusKey = 'atlas-layers'; settings.open = atlasLayersOpen;
    settings.addEventListener('toggle', () => { if (root.contains(settings)) atlasLayersOpen = settings.open; });
    settings.append(settingSummary); controls.append(settings);
    const layerLabel = el('label', 'mp-label', t().layer), layer = el('select', 'mp-input'); layer.dataset.focusKey = 'metric';
    const availableMetrics = metrics();
    const hasIndex = hasQualityIndex(availableMetrics);
    const livabilityGrid = state.domain === 'livability' && !hasIndex;
    const localMetricIds = state.domain === 'livability' && state.municipalityCode ? observedLivabilityMetrics() : undefined;
    const quality = el('option', '', state.domain === 'amenity' ? t().score : indexLabel(state.domain));
    quality.value = '';
    quality.disabled = livabilityGrid ? !!localMetricIds?.size : state.domain !== 'amenity' && !hasIndex;
    layer.append(quality);
    if (state.domain === 'amenity') for (const category of CATEGORIES) { const option = el('option', '', categoryNames[locale][category]); option.value = category; layer.append(option); }
    else {
      const coreOnly = features().every(row => row.tier === 'core');
      const appendMetric = (target: HTMLSelectElement | HTMLOptGroupElement, m: PlatformMetric) => {
        const option = el('option', '', `${m.labels[locale]}${m.unit ? ` (${m.unit})` : ''}`); option.value = m.id;
        option.disabled = (localMetricIds !== undefined && !localMetricIds.has(m.id)) || (!!m.enriched_only && coreOnly); target.append(option);
      };
      if (state.domain === 'atlas') for (const group of atlasMetricGroups(metrics(), locale)) {
        const options = el('optgroup'); options.label = group.label;
        for (const metric of group.metrics) appendMetric(options, metric);
        layer.append(options);
      }
      else for (const metric of availableMetrics) appendMetric(layer, metric);
    }
    layer.value = state.metricId ?? ''; layer.addEventListener('change', () => setState({ metricId: layer.value || null })); layerLabel.append(layer);
    (livabilityMeasure.hidden ? settings : livabilityMeasure).append(layerLabel);
    if (!sourceInventory) {
      const views = el('div', 'mp-modes mp-render-modes'); views.setAttribute('role', 'group'); views.setAttribute('aria-label', mt().display);
      const canShowHeatmap = heatmapAvailable();
      for (const mode of professional ? ['cells', 'heatmap'] as const : ['heatmap', 'cells'] as const) {
        const button = el('button', 'mp-button', professional && mode === 'cells' ? dt().choropleth : mt()[mode]); button.type = 'button'; button.dataset.focusKey = `render-${mode}`;
        button.disabled = mode === 'heatmap' && !canShowHeatmap;
        button.setAttribute('aria-pressed', String(mode === (canShowHeatmap ? state.renderMode : 'cells')));
        button.addEventListener('click', () => { if (mode !== state.renderMode) setState({ renderMode: mode }); }); views.append(button);
      }
      (professional ? renderModes : settings).append(views);
    }
    if (state.domain === 'atlas') {
      const years = [...new Set(features().flatMap(f => Object.keys(f.years ?? {})))].sort();
      if (years.length) { const yearLabel = el('label', 'mp-label', t().year), year = el('select', 'mp-input'); year.dataset.focusKey = 'year'; const latest = el('option', '', t().latest); latest.value = ''; year.append(latest); for (const value of years) { const option = el('option', '', value); option.value = value; year.append(option); } year.value = state.year?.toString() ?? ''; year.addEventListener('change', () => setState({ year: year.value ? Number(year.value) : null })); yearLabel.append(year); settings.append(yearLabel); }
    }
    settings.append(layerControls());
    if (addressSearch) {
      addressSearch.update(locale);
      const destination = professional ? addressPanel : settings;
      if (!destination.contains(addressSearch.form)) {
        addressSearch.form.remove(); destination.append(addressSearch.form);
      }
    }
    if (state.domain !== 'amenity' && hasIndex) {
      const priorities = el('details', 'mp-priorities'), summary = el('summary', '', t().weights); summary.dataset.focusKey = 'priorities'; priorities.open = prioritiesOpen;
      priorities.addEventListener('toggle', () => { if (root.contains(priorities)) prioritiesOpen = priorities.open; }); priorities.append(summary);
      for (const m of qualityIndexMetrics(availableMetrics)) {
        const label = el('label', 'mp-weight'), name = el('span', '', m.labels[locale]), input = el('input'); input.type = 'range'; input.min = '0'; input.max = '100'; input.step = '1'; input.value = String(state.weights[m.id] ?? m.default_weight * 100); input.disabled = !!m.enriched_only && features().every(f => f.tier === 'core'); if (input.disabled) label.title = t().disabled;
        const value = el('output', '', input.value); input.addEventListener('input', () => { state = normalizePlatformState({ weights: { ...state.weights, [m.id]: Number(input.value) / 100 } }, state); value.textContent = input.value; updateMap(); drawDetails(); drawList(); emit(); });
        // Shared engine weights are relative; use the same 0..1 units as metadata defaults.
        input.value = String(Math.round((state.weights[m.id] ?? m.default_weight) * 100)); value.textContent = input.value;
        label.append(name, input, value); priorities.append(label);
      }
      const reset = el('button', 'mp-button', t().balanced); reset.type = 'button'; reset.dataset.focusKey = 'reset-priorities'; reset.addEventListener('click', () => { prioritiesOpen = priorities.open; setState({ weights: {} }); }); priorities.append(reset); settings.append(priorities);
    }
    drawStatus(); drawProfile(); drawPostalBrowser(); drawDetails(); drawList(); drawSources(); updateMap(); drawLegend(); drawInspection(); syncAtlasWorkspace();
    syncOverviewMarkers();
    if (focusKey && document.activeElement === document.body) root.querySelector<HTMLElement>(`[data-focus-key="${focusKey}"]`)?.focus({ preventScroll: true });
  }
  function syncOverviewMarkers() {
    for (const marker of overviewMarkers.splice(0)) marker.remove();
    if (!map || !mapLoaded || state.municipalityCode || state.election || !electionBoundaries) return;
    for (const city of livabilityCities.cities.filter(entry => overviewCityCodes.has(entry.kunta))) {
      const label = el('button', 'mp-overview-city', displayName(city.names, locale)); label.type = 'button';
      label.addEventListener('click', event => { event.stopPropagation(); setState({ municipalityCode: city.kunta }); });
      const anchor = city.kunta === '853' || city.kunta === '905' ? 'right' : 'left';
      const marker = new maplibregl.Marker({ element: label, anchor }).setLngLat([city.center[0], city.center[1]]).addTo(map);
      overviewMarkers.push(marker);
    }
  }
  function drawDetails() {
    drawAreaIndicators();
    details.hidden = false;
    if (state.election) {
      const election = selectedElection(), code = electionCode();
      if (!election) { details.replaceChildren(el('p', 'mp-muted', electionDataFailed ? vote().unavailable : t().loading)); return; }
      const name = code ? electionMunicipalities().get(code) : undefined;
      details.replaceChildren(electionProfile(election, election.source ?? electionData!.source, code, name ? displayName(name, locale) : '', locale, electionMeasure().id));
      return;
    }
    details.replaceChildren();
    if (!state.municipalityCode) { details.hidden = true; return; }
    if (state.domain === 'amenity') {
      const audit = walkingCoveragePanel(amenity, state.municipalityCode, locale, walkingCoverageOpen, open => { walkingCoverageOpen = open; });
      if (audit) details.append(audit);
      const place = amenity?.places.find(p => p.id === state.featureId);
      if (place) {
        const categories = (place.categories ?? [place.category]).map(category => categoryNames[locale][category]);
        details.append(el('p', 'mp-atlas-kicker', explorer().localDetail), el('h4', '', displayName(place.names, locale)), el('p', 'mp-muted', categories.join(' · ')), el('p', 'mp-muted', place.source_id));
        return;
      }
      const feature = amenity?.cells.features.find(f => f.properties.cell_id === state.featureId);
      if (!feature) { details.hidden = !audit; return; }
      const featureName = selectedAddress?.cellId === state.featureId ? selectedAddress.match.label : feature.properties.nearby_name ?? feature.properties.cell_id;
      const value = amenityScore(feature);
      const scoreLabel = el('p', 'mp-score', value === null ? t().noData : `${Math.round(value)} / 100`);
      if (state.presentation === 'professional') {
        const card = el('div', 'mp-atlas-spotlight');
        card.append(el('h4', 'mp-atlas-kicker', dt().accessibility), scoreLabel, el('p', 'mp-metric-source', featureName));
        details.replaceChildren(card, ...(audit ? [audit] : []));
      } else details.append(el('p', 'mp-atlas-kicker', explorer().localDetail), el('h4', '', featureName), scoreLabel);
      const detail = amenity?.details[feature.properties.cell_id];
      if (detail && amenity?.manifest.kind === 'walking_pilot') details.append(walkingEvidence(detail, amenity, locale, walkingProfile, profile => { walkingProfile = profile; }));
      else if (detail) for (const category of CATEGORIES) { const evidence = detail.categories[category]; details.append(el('p', 'mp-evidence', `${categoryNames[locale][category]} · ${evidence?.nearest_time_s == null ? t().noData : `${Math.ceil(evidence.nearest_time_s / 60)} min`}`)); if (evidence?.places.length) details.append(el('p', 'mp-muted', evidence.places.map(p => p.name).join(' · '))); }
      else if (selectedDetailError) { const retry = el('button', 'mp-button', t().retry); retry.type = 'button'; retry.addEventListener('click', () => { void ensureDetail(); }); details.append(retry); }
      else details.append(el('p', 'mp-muted', t().loading));
      return;
    }
    const feature = features().find(f => f.id === state.featureId) ?? (state.domain === 'atlas' ? findPostal() : undefined);
    if (!feature) { details.hidden = true; return; }
    const selectedMetric = metrics().find(m => m.id === state.metricId), raw = selectedMetric ? values(feature)[selectedMetric.id] : null;
    if (state.domain === 'atlas') { drawAtlasDetails(feature, selectedMetric); return; }
    details.append(el('p', 'mp-atlas-kicker', explorer().localDetail), el('h4', '', `${feature.pno ?? ''} ${feature.names[locale]}`), el('p', 'mp-score', selectedMetric ? raw == null ? t().noData : formatValue(raw, selectedMetric.unit) : score(feature) === null ? t().noData : `${score(feature)} / 100`));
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
  function drawAtlasDetails(feature: PlatformRow, selectedMetric: PlatformMetric | undefined) {
    const allMetrics = metrics(), observations = values(feature);
    const format = (metric: PlatformMetric) => observations[metric.id] == null ? t().noData : formatValue(observations[metric.id]!, metric.unit);
    const observationYear = (metric: PlatformMetric) => state.year ?? metric.vintage;
    details.replaceChildren();
    if (isFixture('atlas')) details.append(el('p', 'mp-tag', t().fixtureShort));
    const professional = state.presentation === 'professional';
    const index = selectedMetric ? null : score(feature);
    if (professional && (selectedMetric || index !== null)) {
      const card = el('div', 'mp-atlas-spotlight');
      const metricLabel = el('h4', 'mp-atlas-kicker', selectedMetric?.labels[locale] ?? t().quality);
      const normalized = selectedMetric ? score(feature, allMetrics, selectedMetric) : index;
      card.append(metricLabel, el('p', 'mp-score', selectedMetric ? format(selectedMetric) : `${index} / 100`));
      if (selectedMetric) card.append(el('p', 'mp-metric-source', [selectedMetric.source.name, observationYear(selectedMetric)].filter(Boolean).join(' · ')));
      if (normalized !== null) {
        const ramp = el('span', 'mp-metric-ramp');
        ramp.style.cssText = `--mp-ramp-value:${normalized}%;background:linear-gradient(90deg,${scoreStops.map(([value, color]) => `${color} ${value}%`).join(',')})`;
        ramp.setAttribute('aria-hidden', 'true'); card.append(ramp);
      }
      details.append(card);
    } else if (index !== null) details.append(el('p', 'mp-score', `${index} / 100`));
    if (professional && !isFixture('atlas')) return;
    const highlightIds = professional ? [...atlasHighlights, 'atlas_households'].filter(id => id !== selectedMetric?.id) : [...new Set([selectedMetric?.id, ...atlasHighlights])];
    const highlights = highlightIds.flatMap(id => allMetrics.find(metric => metric.id === id) ?? []).slice(0, 4);
    const figures = el('dl', 'mp-atlas-figures');
    for (const metric of highlights) {
      const card = el('div'); card.append(el('dt', '', metric.labels[locale]), el('dd', metric === selectedMetric ? 'mp-atlas-active-value' : '', format(metric)));
      const year = observationYear(metric);
      if (year) card.append(el('dd', 'mp-atlas-vintage', String(year)));
      figures.append(card);
    }
    if (highlights.length) {
      if (professional) details.append(el('h4', 'mp-indicator-heading', dt().indicators));
      details.append(figures);
    }
    const trends = el('section', 'mp-atlas-trends');
    for (const id of ['atlas_income', 'atlas_population']) {
      const metric = allMetrics.find(m => m.id === id);
      const points = Object.entries(feature.years ?? {}).flatMap(([year, row]) => row[id] == null ? [] : [[Number(year), row[id]!] as const]).sort((a, b) => a[0] - b[0]);
      if (metric && points.length > 1) trends.append(historyFigure(metric, points));
    }
    if (trends.children.length) {
      const heading = el('h4', '', explorer().trends);
      details.append(heading, trends);
    }
    for (const group of atlasMetricGroups(allMetrics, locale)) {
      const field = el('details', 'mp-profile-section mp-atlas-stat-group'), groupId = group.metrics[0].id;
      field.open = atlasStatisticsOpen.has(groupId); field.append(el('summary', '', group.label));
      field.addEventListener('toggle', () => {
        if (!root.contains(field)) return;
        if (field.open) atlasStatisticsOpen.add(groupId); else atlasStatisticsOpen.delete(groupId);
      });
      const rows = el('dl');
      for (const metric of group.metrics) {
        const row = el('div'), term = el('dt', '', metric.labels[locale]);
        const evidence = [metric.source.name, observationYear(metric), metric.coverage_pct == null ? '' : electionPercent(locale, metric.coverage_pct)].filter(Boolean).join(' · ');
        const source = el('a', 'mp-muted', evidence); source.href = metric.source.url;
        term.append(source);
        if (metric.description) term.append(el('small', 'mp-muted', metric.description[locale]));
        row.append(term, el('dd', '', format(metric))); rows.append(row);
      }
      field.append(rows); details.append(field);
    }
  }
  function historyFigure(metric: PlatformMetric, points: (readonly [number, number])[]) {
    const figure = el('figure', 'mp-trend-figure'), graph = el('canvas', 'mp-trend-graph');
    const first = points[0], last = points.at(-1)!;
    const starts = `${first[0]} · ${formatValue(first[1], metric.unit)}`, ends = `${last[0]} · ${formatValue(last[1], metric.unit)}`;
    const labels = el('div', 'mp-trend-endpoints'); labels.append(el('span', '', starts), el('span', '', ends));
    graph.width = 480; graph.height = 91; graph.setAttribute('aria-hidden', 'true');
    const ctx = graph.getContext?.('2d');
    if (ctx) {
      const minimum = Math.min(...points.map(point => point[1])), range = Math.max(...points.map(point => point[1])) - minimum || 1;
      const position = ([year, value]: readonly [number, number]) => [8 + (year - first[0]) / (last[0] - first[0]) * 464, 83 - (value - minimum) / range * 75] as const;
      ctx.lineWidth = 3; ctx.strokeStyle = ctx.fillStyle = '#6889b5';
      ctx.beginPath();
      for (const [index, point] of points.entries()) {
        const [x, y] = position(point);
        if (index && point[0] === points[index - 1][0] + 1) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
      ctx.stroke();
      for (const point of points) {
        const [x, y] = position(point); ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.fill();
      }
    }
    figure.append(el('figcaption', '', metric.labels[locale]), graph, labels);
    return figure;
  }
  function drawList() {
    const inventory = state.domain === 'amenity' && amenity?.manifest.kind === 'source_preview';
    resultButtons.clear();
    list.replaceChildren();
    list.hidden = !!state.election || !state.municipalityCode || (state.presentation === 'professional' && state.domain === 'atlas' && localPostals().length > 0);
    if (list.hidden) return;
    list.append(el('h3', '', inventory ? mt().places : state.domain === 'atlas' ? atlasCopy[locale].browse : t().areas));
    const metric = metrics().find(m => m.id === state.metricId);
    const category = CATEGORIES.find(category => category === state.metricId);
    const places = (inventory || placesShown() && state.domain === 'amenity') && amenity ? amenity.places
      .filter(p => (!state.municipalityCode || p.municipality_code === state.municipalityCode) && (!category || (p.categories ?? [p.category]).includes(category)))
      : [];
    const cells = state.domain === 'amenity' && !inventory ? displayedCells() : [];
    const statistics = state.domain !== 'amenity' ? features() : [];
    if (state.domain === 'atlas' && metric && statistics.length > 1) {
      const rank = el('label', 'mp-layer-toggle'), toggle = el('input'); toggle.type = 'checkbox'; toggle.checked = atlasRanked;
      toggle.dataset.focusKey = 'atlas-rank';
      toggle.addEventListener('change', () => { atlasRanked = toggle.checked; listLimit = pageSize; drawList(); list.querySelector<HTMLElement>('[data-focus-key="atlas-rank"]')?.focus(); });
      rank.append(toggle, document.createTextNode(atlasCopy[locale].rank)); list.append(rank);
      if (atlasRanked) statistics.sort((a, b) => (values(b)[metric.id] ?? -Infinity) - (values(a)[metric.id] ?? -Infinity) || (a.pno ?? '').localeCompare(b.pno ?? ''));
    }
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
    const electionModeChanged = Boolean(previous.election) !== Boolean(state.election);
    if (state.election && state.election !== previous.election) {
      const historical = electionData?.historicalMunicipalities?.[electionCode() ?? ''];
      if (state.election !== 'parliamentary' && historical) state.electionMunicipality = historical.successorCode;
      if (!camera && (electionModeChanged || previous.election === 'aland_municipal' || state.election === 'aland_municipal')) zoomToElectionOverview = true;
    } else if (!state.election) zoomToElectionOverview = false;
    if (state.domain !== previous.domain) {
      if (!Object.hasOwn(patch, 'metricId')) state.metricId = null;
      if (!Object.hasOwn(patch, 'featureId')) state.featureId = null;
      if (!Object.hasOwn(patch, 'year')) state.year = null;
      if (!Object.hasOwn(patch, 'showPrimaryLayer')) state.showPrimaryLayer = true;
    }
    if (state.domain === 'atlas' && patch.featureId && !Object.hasOwn(patch, 'postalCode')) {
      const postal = features('atlas').find(f => f.id === patch.featureId)?.pno;
      if (postal) state.postalCode = postal;
    }
    if (state.municipalityCode !== previous.municipalityCode) {
      if (!Object.hasOwn(patch, 'featureId')) state.featureId = null;
      if (!Object.hasOwn(patch, 'postalCode')) delete state.postalCode;
      if (!Object.hasOwn(patch, 'pin')) state.pin = null;
      postalBrowserOpen = false; postalQuery = '';
      if (!state.municipalityCode && !camera) zoomToCountry = true;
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
      updateMap(); drawProfile(); drawDetails(); drawInspection(); syncAtlasWorkspace();
      if (focusKey) inspector.querySelector<HTMLElement>(`[data-focus-key="${focusKey}"]`)?.focus({ preventScroll: true });
    } else {
      chooseObservedMetric(); hideMapHover(); draw();
    }
    emit();
    if (camera && mapLoaded && map && JSON.stringify(camera) !== JSON.stringify(previous.camera)) map.jumpTo({ center: [camera[0], camera[1]], zoom: camera[2], bearing: camera[3], pitch: camera[4] });
    if (state.municipalityCode !== previous.municipalityCode && state.municipalityCode) void changeRegion(state.municipalityCode, !camera);
    else if (platform?.catalog && state.municipalityCode && needsLivabilityResolution() && platform.loadedResolution !== mapResolution()) void changeRegion(state.municipalityCode, false);
    else if (!camera && focusSelection) {
      if (state.election && electionBoundaries && state.electionMunicipality && state.electionMunicipality !== previous.electionMunicipality) {
        const boundary = electionFeatures().find(feature => feature.properties.code === state.electionMunicipality);
        if (boundary) fitGeometry(boundary.geometry, 10);
      } else if (!state.election && (zoomToCountry || electionModeChanged || state.featureId !== previous.featureId || state.postalCode !== previous.postalCode)) fitSelection();
    }
    if (state.featureId !== previous.featureId || state.domain !== previous.domain) void ensureDetail();
    live.textContent = `${t()[state.domain]} · ${state.presentation === 'professional' ? t().professional : t().playful}`;
  }
  function startMap(): Promise<void> {
    if (map) { (map.getSource('mp-context') as GeoJSONSource | undefined)?.setData(amenity?.context ?? empty()); updateMap(); return Promise.resolve(); }
    return new Promise(resolve => {
      settleMapReady = resolve;
      try {
        map = new maplibregl.Map({ container: canvas, pixelRatio: mapPixelRatio(view), renderWorldCopies: false, style: { version: 8, transition: { duration: 0, delay: 0 }, sources: {}, layers: [{ id: 'mp-background', type: 'background', paint: { 'background-color': basemap().water } }] }, center: state.camera ? [state.camera[0], state.camera[1]] : [25.3, 65.3], zoom: state.camera?.[2] ?? 4, bearing: state.camera?.[3] ?? 0, pitch: state.camera?.[4] ?? 0, attributionControl: false, cooperativeGestures: cooperativeGestures(), maxTileCacheSize: 64, maxTileCacheZoomLevels: 2 });
        map.addControl(new maplibregl.NavigationControl(), 'top-right');
        map.once('load', () => {
          if (disposed || !map) { resolve(); return; }
          map.addSource('mp-municipalities', { type: 'geojson', data: empty() });
          map.addLayer({ id: 'mp-municipality-fill', type: 'fill', source: 'mp-municipalities' });
          map.addLayer({ id: 'mp-municipality-line', type: 'line', source: 'mp-municipalities' });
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
            'heatmap-color': ['interpolate', ['linear'], ['heatmap-density'], ...heatPalette().flat()],
            'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 7, 14, 11, 26, 14, 42, 17, 52],
          } });
          map.addSource('mp-place-data', { type: 'geojson', data: empty() });
          map.addLayer({ id: 'mp-places', type: 'circle', source: 'mp-place-data', paint: { 'circle-radius': 5, 'circle-color': '#123d4b', 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 } });
          map.addSource('mp-postal-navigation', { type: 'geojson', data: empty() });
          map.addLayer({ id: 'mp-postal-fill', type: 'fill', source: 'mp-postal-navigation', paint: { 'fill-opacity': .12 } });
          map.addLayer({ id: 'mp-postal-line', type: 'line', source: 'mp-postal-navigation' });
          map.addSource('mp-elections', { type: 'geojson', data: empty() });
          map.addLayer({ id: 'mp-election-fill', type: 'fill', source: 'mp-elections', layout: { visibility: 'none' }, paint: { 'fill-opacity': .9 } });
          map.addLayer({ id: 'mp-election-outline', type: 'line', source: 'mp-elections', layout: { visibility: 'none' } });
          map.on('click', event => {
            moreTools.open = false;
            if (state.election) { const code = electionHit(event.point); if (code && code !== electionCode()) setState({ electionMunicipality: code }, false); }
            else {
              const hits = mapHits(event.point), navigation = (!hits.length || postalBrowserOpen) && navigationHit(event.point);
              if (navigation) selectNavigation(navigation);
              else if (hits.length) inspectHits(hits);
            }
          });
          map.on('mousemove', event => {
            if (map?.isMoving()) return;
            const hover = () => {
              if (state.election) { showElectionHover(event.point); return; }
              const hits = mapHits(event.point), navigation = (!hits.length || postalBrowserOpen) && navigationHit(event.point);
              if (navigation) showNavigationHover(navigation, event.point);
              else showMapHover(hits, event.point);
            };
            if (!view) { hover(); return; }
            if (hoverFrame !== undefined) view.cancelAnimationFrame(hoverFrame);
            hoverFrame = view.requestAnimationFrame(() => {
              hoverFrame = undefined;
              hover();
            });
          });
          map.on('movestart', hideMapHover);
          map.on('mouseout', deferHoverExit);
          mapLoaded = true; syncMapDecorations(); syncAddressMarker();
          if (state.election) draw();
          else { updateMap(); drawLegend(); drawInspection(); drawMapTools(); syncOverviewMarkers(); }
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
  return { ready, getState, setState, setLocale(next) { if (!disposed && locale !== next && copy[next]) { locale = next; syncMapDecorations(); draw(); } }, setPresentation(presentation) { setState({ presentation }); }, destroy() { if (disposed) return; disposed = true; touchPointer?.removeEventListener?.('change', syncMapGestures); document.removeEventListener?.('keydown', dismissHoverOnEscape); hideMapHover(); comparison?.destroy(); addressSearch?.destroy(); addressMarker?.remove(); controller.abort(); regionController.abort(); surfaceController.abort(); atlasPanelAbort.abort(); atlasPanel?.destroy(); settleMapReady?.(); for (const { marker } of [...mapMarkers.splice(0), ...postalMarkers.splice(0)]) marker.remove(); map?.remove(); vectorProtocol?.destroy(); for (const url of surfaceUrls.values()) URL.revokeObjectURL(url); surfaceUrls.clear(); map = null; amenity = null; platform = null; root.remove(); } };
}
