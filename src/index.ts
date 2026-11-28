import * as maplibregl from 'maplibre-gl';
import type { ExpressionSpecification, GeoJSONSource, ImageSource, Map as LibreMap, Marker } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import './style.css';
import { CATEGORIES } from './contracts.ts';
import type { Category, Dataset, Detail, Locale, Place } from './contracts.ts';
import { loadDataset, loadMunicipality, loadImageArtifact, loadDetailBlock } from './data.ts';
import { categoryNames, displayName, strings } from './locales.ts';
import { normaliseSearch } from './state.ts';
import type { Selection } from './state.ts';
import mapTheme from './map-theme.json' with { type: 'json' };
import { compassSvg, dunesSvg, settlementSvg } from './atlas-art.ts';

export { readSelection, writeSelection } from './state.ts';
export { createMapPlatform, readPlatformState, writePlatformState } from './platform/index.ts';
export type { MapPlatformOptions, MapPlatformInstance, PlatformState, MapDomain } from './platform/index.ts';
export type { Selection } from './state.ts';
export type { Category, Locale } from './contracts.ts';
export type PresentationMode = 'professional' | 'playful';
export type AmenityAtlasOptions = {
  container: HTMLElement;
  manifestUrl: string;
  locale: Locale;
  initialMunicipalityCode?: string;
  initialCellId?: string;
  initialCategory?: Category;
  presentation?: PresentationMode;
  onSelectionChange?: (selection: Selection) => void;
  onPresentationChange?: (presentation: PresentationMode) => void;
};
export type AmenityAtlasInstance = {
  ready: Promise<void>;
  setLocale(locale: Locale): void;
  setMunicipality(code: string): void;
  getSelection(): Selection;
  setPresentation(presentation: PresentationMode): void;
  getPresentation(): PresentationMode;
  destroy(): void;
};

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

const scoreColor: ExpressionSpecification = ['case', ['==', ['get', 'land_context'], 'water'], '#a5ccdc', ['==', ['get', 'land_context'], 'natural'], '#a3b6a0', ['==', ['get', 'land_context'], 'countryside'], '#cfcca0', ['==', ['get', 'score'], null], '#a8acb2', ['interpolate', ['linear'], ['get', 'score'], 0, '#be684f', 25, '#d78c61', 45, '#e2c889', 65, '#84b8a1', 80, '#36847b', 100, '#145b5a']];
const pilotScoreColor = ['case', ['==', ['get', 'score'], null], mapTheme.unknown, ['interpolate', ['linear'], ['get', 'score'], ...mapTheme.stops.flat()]] as ExpressionSpecification;
const legacyPilotScoreColor: ExpressionSpecification = ['case', ['==', ['get', 'score'], null], '#646b74', ['interpolate', ['linear'], ['get', 'score'], 0, '#223a67', 25, '#3074a1', 45, '#e9d67b', 65, '#ffbb33', 80, '#f6641f', 100, '#d12421']];

function illustration(svg: string, className: string): HTMLElement {
  const node = element('span', className);
  node.innerHTML = svg; // Static, original repository artwork only.
  node.setAttribute('aria-hidden', 'true');
  return node;
}

export function createAmenityAtlas(options: AmenityAtlasOptions): AmenityAtlasInstance {
  let locale = options.locale;
  let presentation: PresentationMode = options.presentation === 'professional' ? 'professional' : 'playful';
  const presentationButtons = new Map<PresentationMode, HTMLButtonElement>();
  let dataset: Dataset | null = null;
  let map: LibreMap | null = null;
  let destroyed = false;
  let selectedPlace: string | null = null;
  let renderMode: 'heatmap' | 'cells' = 'heatmap';
  let showPlaces = false;
  let listLimit = 200;
  let markers: Marker[] = [];
  let hubMarkers: {marker: Marker; anchors: number}[] = [];
  let imageController = new AbortController();
  const imageCache = new Map<string, string>();
  const detailRequests = new Map<string, Promise<void>>();
  let detailError: string | null = null;
  let selection: Selection = { municipalityCode: options.initialMunicipalityCode ?? null, cellId: options.initialCellId ?? null, category: options.initialCategory ?? null };
  let controller = new AbortController();
  let municipalityController = new AbortController();
  let switchingMunicipality = false;
  let municipalityFocusRequested = false;
  let sidebar: HTMLElement;
  let list: HTMLElement;
  let panel: HTMLElement;
  let mapStatus: HTMLElement;
  const root = element('section', 'amenity-atlas');
  options.container.append(root);
  const selectionChanged = () => options.onSelectionChange?.({ ...selection });
  const t = () => strings[locale];

  function applyPresentation() {
    root.dataset.presentation = presentation;
    root.classList.toggle('aa-playful', presentation === 'playful');
    for (const [mode, button] of presentationButtons) button.setAttribute('aria-pressed', String(mode === presentation));
    // Presentation is independent of the data, camera, selected cell and heatmap mode.
    // Keep the score colours (including pre-rendered rasters) identical in both views.
    if (!map?.getLayer('land')) return;
    const playful = presentation === 'playful' && dataset?.manifest.kind === 'walking_pilot';
    map.setPaintProperty('background', 'background-color', playful ? mapTheme.water : '#dceaf0');
    map.setPaintProperty('land', 'fill-color', playful ? mapTheme.land : '#e8eee8');
    map.setPaintProperty('context-lines', 'line-color', playful ? mapTheme.road : '#879a9b');
    map.setPaintProperty('selected-municipality', 'line-color', playful ? '#f5d28a' : '#2c655b');
    map.setPaintProperty('selection', 'line-color', playful ? '#fff4d7' : '#142e40');
  }

  function setPresentation(next: PresentationMode) {
    if (destroyed || (next !== 'professional' && next !== 'playful') || next === presentation) return;
    presentation = next;
    applyPresentation();
    options.onPresentationChange?.(presentation);
  }

  applyPresentation();

  function restoreMunicipalityFocus() {
    if (!municipalityFocusRequested) return;
    municipalityFocusRequested = false;
    // Replacing the widget removes the focused list. Do not steal focus back
    // if the user has moved to a host control while the request was pending.
    if (document.activeElement === document.body) root.querySelector<HTMLSelectElement>('[data-municipalities]')?.focus({ preventScroll: true });
  }

  function loadingMessage() {
    const message = element('p', 'aa-loading', t().loading);
    message.setAttribute('role', 'status');
    return message;
  }

  function filteredPlaces(): Place[] {
    return dataset!.places.filter(p => p.municipality_code === selection.municipalityCode && (!selection.category || (p.categories ?? [p.category]).includes(selection.category)));
  }
  function disposeMap() {
    imageController.abort();
    for (const marker of markers) marker.remove();
    for (const hub of hubMarkers) hub.marker.remove();
    markers = [];
    hubMarkers = [];
    if (map) { map.remove(); map = null; }
  }
  function fitMunicipality() {
    const selected = dataset?.cells.features.find(f => f.properties.cell_id === selection.cellId);
    if (map && selected) {
      const coordinates = selected.geometry.type === 'Polygon' ? selected.geometry.coordinates.flat() : selected.geometry.coordinates.flat(2);
      const longitude = coordinates.map(p => p[0]), latitude = coordinates.map(p => p[1]);
      map.jumpTo({ center: [(Math.min(...longitude) + Math.max(...longitude)) / 2, (Math.min(...latitude) + Math.max(...latitude)) / 2], zoom: 13 });
      return;
    }
    const bounds = (selection.municipalityCode ? dataset?.manifest.focus_bounds?.[selection.municipalityCode] : null) ?? dataset?.municipalities.find(m => m.code === selection.municipalityCode)?.bounds;
    if (map && bounds) map.fitBounds([[bounds[0], bounds[1]], [bounds[2], bounds[3]]], { padding: 36, duration: 0, maxZoom: 15 });
  }
  function selectCell(cellId: string, announce = true) {
    const cell = dataset?.cells.features.find(f => f.properties.cell_id === cellId)?.properties;
    if (!cell) return;
    const previousMunicipality = selection.municipalityCode;
    selection.cellId = cellId;
    // A category view does not change the model or selected cell identity.
    selection.municipalityCode = cell.municipality_code;
    if (previousMunicipality !== selection.municipalityCode) {
      const select = root.querySelector<HTMLSelectElement>('[data-municipalities]');
      if (select) select.value = selection.municipalityCode;
      updateList();
    }
    selectedPlace = null;
    detailError = null;
    updatePanel(); updateMap();
    sidebar.scrollTop = panel.offsetTop - 16;
    void ensureDetail(cellId);
    if (announce) selectionChanged();
  }
  async function ensureDetail(cellId: string) {
    if (!dataset || dataset.details[cellId]) return;
    const active = dataset;
    const block = dataset.detailIndex?.[cellId];
    if (!block) return;
    try {
      let pending = detailRequests.get(block);
      if (!pending) { pending = loadDetailBlock(dataset, cellId, controller.signal); detailRequests.set(block, pending); }
      await pending;
      if (!destroyed && dataset === active && selection.cellId === cellId) { updatePanel(); sidebar.scrollTop = panel.offsetTop - 16; }
    } catch {
      detailRequests.delete(block);
      if (!destroyed && dataset === active && selection.cellId === cellId) { detailError = t().error; updatePanel(); }
    }
  }
  function selectPlace(place: Place) {
    if (dataset?.manifest.kind === 'fixture') {
      const feature = dataset.cells.features.find(f => {
        if (f.geometry.type !== 'Polygon') return false;
        const ring = f.geometry.coordinates[0];
        return place.coordinates[0] >= ring[0][0] && place.coordinates[0] < ring[1][0] && place.coordinates[1] >= ring[0][1] && place.coordinates[1] < ring[2][1];
      });
      if (feature) selectCell(feature.properties.cell_id);
      return;
    }
    selectedPlace = place.id; selection.cellId = null;
    map?.easeTo({ center: place.coordinates, zoom: Math.max(map.getZoom(), 13), duration: 0 });
    updatePanel(); updateMap(); sidebar.scrollTop = panel.offsetTop - 16; selectionChanged();
  }

  function updateMap() {
    if (!map?.getSource('cells') || !dataset) return;
    const features = dataset.cells.features.map(feature => {
      const detail = dataset!.details[feature.properties.cell_id];
      const score = selection.category ? (feature.properties.category_scores?.[selection.category] ?? detail?.categories[selection.category]?.score ?? null) : feature.properties.score;
      return { ...feature, properties: { ...feature.properties, score: selection.category && score !== null ? score * 100 : score } };
    });
    (map.getSource('cells') as GeoJSONSource)?.setData({ type: 'FeatureCollection', features });
    (map.getSource('places') as GeoJSONSource)?.setData({ type: 'FeatureCollection', features: dataset.places.filter(p => !selection.category || (p.categories ?? [p.category]).includes(selection.category)).map(p => ({ type: 'Feature', id: p.id, geometry: { type: 'Point', coordinates: p.coordinates }, properties: { place_id: p.id, category: p.category } })) });
    map.setPaintProperty('selection', 'line-width', ['case', ['==', ['get', 'cell_id'], selection.cellId ?? ''], 3, 0]);
    map.setFilter('selected-municipality', ['==', ['get', 'municipality_code'], selection.municipalityCode ?? '']);
    if (dataset.manifest.kind === 'walking_pilot') {
      map.setPaintProperty('access', 'fill-opacity', renderMode === 'cells' ? .85 : .01);
      map.setPaintProperty('cell-lines', 'line-opacity', renderMode === 'cells' ? .3 : 0);
      map.setLayoutProperty('place-points', 'visibility', showPlaces ? 'visible' : 'none');
      map.setLayoutProperty('oasis-points', 'visibility', selection.category ? 'none' : 'visible');
      updateOasisFilter();
      void updateSurface();
    }
  }

  function updateOasisFilter() {
    if (map?.getLayer('oasis-points')) map.setFilter('oasis-points', map.getZoom() >= 13 ? null : ['>=', ['coalesce', ['get', 'anchor_count'], 1], 3]);
    if (!map) return;
    const size = map.getContainer().getBoundingClientRect();
    const occupied: {x:number;y:number}[] = [];
    for (const hub of [...hubMarkers].sort((a,b) => b.anchors - a.anchors)) {
      const point = map.project(hub.marker.getLngLat());
      const show = !selection.category && (map.getZoom() >= 13 || hub.anchors >= 3) && point.x > 20 && point.x < size.width - 20 && point.y > 40 && point.y < size.height - 90 && !occupied.some(p => Math.abs(p.x-point.x) < 48 && Math.abs(p.y-point.y) < 48);
      hub.marker.getElement().hidden = !show;
      if (show) occupied.push(point);
    }
  }
  function arrangeLabels() {
    if (!map) return;
    const size = map.getContainer().getBoundingClientRect();
    const occupied: {x:number; y:number; w:number}[] = hubMarkers.filter(h => !h.marker.getElement().hidden).map(h => { const p = map!.project(h.marker.getLngLat()); return {x:p.x,y:p.y-24,w:44}; });
    for (const marker of markers) {
      const point = map.project(marker.getLngLat());
      const node = marker.getElement();
      const width = Math.max(60, node.getBoundingClientRect().width);
      const visible = point.x > width/2 + 6 && point.x < size.width - width/2 - 6 && point.y > 20 && point.y < size.height - 125 && !occupied.some(p => Math.abs(point.x - p.x) < (width + p.w) / 2 + 12 && Math.abs(point.y - p.y) < 28);
      node.style.visibility = visible ? 'visible' : 'hidden';
      if (visible) occupied.push({x:point.x,y:point.y,w:width});
    }
  }

  async function updateSurface() {
    if (!dataset || !map?.getSource('cells')) return;
    const group = selection.category ?? 'access';
    const cacheKey = `${dataset.manifest.release_id}:${group}`;
    const artifact = dataset.manifest.artifacts[`surface_${group}`];
    const coordinates = dataset.manifest.surface_coordinates;
    if (!artifact || !coordinates) return;
    imageController.abort(); imageController = new AbortController();
    const signal = imageController.signal;
    const activeMap = map;
    if (map.getLayer('heat-surface')) map.setLayoutProperty('heat-surface', 'visibility', 'none');
    try {
      let url = imageCache.get(cacheKey);
      if (!url) {
        const blob = await loadImageArtifact(artifact, dataset.manifestUrl, signal);
        if (destroyed || signal.aborted || map !== activeMap) return;
        url = URL.createObjectURL(blob); imageCache.set(cacheKey, url);
      }
      if (signal.aborted || map !== activeMap) return;
      if (activeMap.getSource('heat-surface')) (activeMap.getSource('heat-surface') as ImageSource).updateImage({ url, coordinates });
      else {
        activeMap.addSource('heat-surface', { type: 'image', url, coordinates });
        activeMap.addLayer({ id: 'heat-surface', type: 'raster', source: 'heat-surface', paint: { 'raster-opacity': .97, 'raster-fade-duration': 0, 'raster-resampling': 'linear' } }, 'context-lines');
      }
      activeMap.setLayoutProperty('heat-surface', 'visibility', renderMode === 'heatmap' ? 'visible' : 'none');
    } catch {
      if (!signal.aborted && !destroyed) { mapStatus.hidden = false; mapStatus.textContent = t().mapUnavailable; }
    }
  }

  function updateList() {
    if (!dataset) return;
    list.replaceChildren();
    const cells = dataset.cells.features.filter(f => f.properties.municipality_code === selection.municipalityCode);
    if (dataset.manifest.kind !== 'source_preview') {
      for (const cell of cells.slice(0, listLimit)) {
        const p = cell.properties;
        const categoryScore = selection.category ? p.category_scores?.[selection.category] ?? dataset.details[p.cell_id]?.categories[selection.category]?.score : undefined;
        const score = selection.category ? categoryScore === undefined ? null : categoryScore * 100 : p.score;
        const label = p.nearby_name ? `${t().near} ${p.nearby_name}` : p.cell_id;
        const button = element('button', 'aa-list-item', `${label} · ${t()[p.land_context]} · ${score === null || p.land_context === 'water' ? t().unknown : Math.round(score)}`);
        button.type = 'button';
        button.addEventListener('click', () => selectCell(p.cell_id));
        list.append(button);
      }
      if (cells.length > listLimit) {
        const more = element('button', 'aa-list-item', `${t().moreAreas} (${listLimit}/${cells.length})`); more.type = 'button';
        more.addEventListener('click', () => { const firstNew = listLimit; listLimit += 200; updateList(); (list.children[firstNew] as HTMLElement)?.focus(); }); list.append(more);
      }
    } else {
      for (const place of filteredPlaces()) {
        const button = element('button', 'aa-list-item', displayName(place.names, locale));
        button.type = 'button';
        button.addEventListener('click', () => selectPlace(place));
        list.append(button);
      }
      if (!list.childElementCount) list.append(element('p', 'aa-muted', t().noLocations));
    }
  }

  function detailContent(detail: Detail) {
    panel.dataset.band = detail.band;
    const accessApplies = detail.land_context !== 'water';
    const result = selection.category ? detail.categories[selection.category] : null;
    const value = selection.category ? result ? result.score * 100 : null : detail.score;
    const number = element('div', 'aa-score', value === null || !accessApplies ? '—' : String(Math.round(value)));
    if (value !== null && accessApplies) number.append(element('span', 'aa-score-denominator', '/100'));
    const name = selection.category ? categoryNames[locale][selection.category] : t().score;
    panel.append(element('p', 'aa-eyebrow', name), number, element('h3', '', detail.nearby_name ? `${t().near} ${detail.nearby_name}` : t()[detail.land_context]));
    if (accessApplies && !selection.category) panel.append(element('p', 'aa-muted', t()[detail.band]));
    if (detail.quality === 'limited') panel.append(element('p', 'aa-notice', t().missing));
    if (detail.oasis_candidate && !selection.category) panel.append(element('p', 'aa-badge', t().oasisCandidate));
    if (detail.quality === 'provisional' && detail.land_context === 'residential_mixed' && (detail.score ?? 100) < 25) panel.append(element('p', 'aa-badge aa-desert', t().desertCandidate));
    if (detail.oasis_eligible && accessApplies) panel.append(element('p', 'aa-badge', t().oasis));
    panel.append(element('h4', '', t().evidence));
    for (const group of CATEGORIES) {
      if (selection.category && group !== selection.category) continue;
      const row = detail.categories[group];
      const section = element('div', 'aa-evidence');
      const heading = element('div', 'aa-evidence-heading');
      heading.append(element('strong', '', categoryNames[locale][group]), element('span', '', !row ? t().unknown : row.nearest_time_s === null ? t().none : `${Math.ceil(row.nearest_time_s / 60)} ${t().minutes}`));
      section.append(heading);
      if (row?.places.length) {
        const places = element('p', 'aa-muted');
        for (const [index, place] of row.places.entries()) {
          if (index) places.append(document.createTextNode(' · '));
          const text = `${place.name} (${Math.ceil(place.time_s / 60)} ${t().minutes})`;
          if (/^osm:(node|way|relation)\/\d+$/.test(place.place_id)) {
            const link = element('a', '', text); link.href = `https://www.openstreetmap.org/${place.place_id.slice(4)}`; link.target = '_blank'; link.rel = 'noopener noreferrer'; places.append(link);
          } else places.append(document.createTextNode(text));
        }
        section.append(places);
      }
      panel.append(section);
    }
    if (detail.sampling) panel.append(element('p', 'aa-muted', `${t().sampleCount}: ${detail.sampling.count} · ${t().overallRange}: ${Math.round(detail.sampling.score_min)}–${Math.round(detail.sampling.score_max)} / 100`));
    panel.append(element('h4', '', t().population), element('p', 'aa-muted', t().resolution));
    if (detail.population.source_population !== undefined) panel.append(element('p', 'aa-muted', `${t().parentPopulation}: ${new Intl.NumberFormat(locale).format(detail.population.source_population)} (${detail.population.reference_date}).`));
  }

  function updatePanel() {
    if (!dataset) return;
    panel.replaceChildren();
    const place = dataset.places.find(p => p.id === selectedPlace);
    const detail = selection.cellId ? dataset.details[selection.cellId] : null;
    const municipality = dataset.municipalities.find(m => m.code === selection.municipalityCode);
    if (place) {
      panel.append(element('p', 'aa-eyebrow', dataset.manifest.kind === 'walking_pilot' ? t().sourcePlaceGeneral : t().sourcePlace), element('h3', '', displayName(place.names, locale)), element('p', 'aa-notice', dataset.manifest.kind === 'walking_pilot' ? t().provisional : t().withheld), element('p', 'aa-muted', `${t().sourceId}: ${place.source_id}`));
    } else if (detail) {
      detailContent(detail);
    } else if (selection.cellId) {
      panel.append(element('p', 'aa-muted', detailError ?? t().loading));
      if (detailError) {
        const retry = element('button', 'aa-points-toggle', t().retry); retry.type = 'button'; retry.addEventListener('click', () => { detailError = null; updatePanel(); void ensureDetail(selection.cellId!); }); panel.append(retry);
      }
    } else if (municipality) {
      panel.append(element('p', 'aa-eyebrow', t().municipality), element('h3', '', displayName(municipality.names, locale)));
      if (municipality.population !== null) {
        panel.append(element('p', 'aa-stat', new Intl.NumberFormat(locale).format(municipality.population)), element('p', 'aa-muted', t().officialPopulation), element('p', 'aa-muted', `${t().sourceDate}: ${municipality.population_reference_date}`));
      }
      panel.append(element('h4', '', t().coverage), element('p', 'aa-notice', dataset.manifest.kind === 'fixture' ? t().introFixture : dataset.manifest.kind === 'walking_pilot' ? t().provisional : t().withheld));
      if (dataset.manifest.kind === 'walking_pilot' && municipality.coverage === 'walking_pilot') {
        const local = dataset.cells.features.filter(f => f.properties.municipality_code === municipality.code);
        panel.append(element('p', 'aa-muted', `${local.length} ${t().sampledCells} · ${filteredPlaces().length} ${t().mappedPlaces}`));
        const withheld = local.filter(f => f.properties.quality === 'limited').length;
        if (withheld) panel.append(element('p', 'aa-notice', `${withheld} ${t().withheldAreas}`));
      }
      if (municipality.coverage === 'not_loaded') panel.append(element('p', 'aa-muted', t().unlisted));
      if (dataset.manifest.kind === 'walking_pilot' && municipality.coverage !== 'walking_pilot') panel.append(element('p', 'aa-muted', t().pilotOnly));
    } else panel.append(element('p', '', t().choose));
  }

  function changeMunicipality(code: string, announce = true) {
    if (!dataset?.municipalities.some(m => m.code === code)) return;
    if (dataset.catalog && !dataset.manifest.pilot_codes?.includes(code)) {
      if (dataset.catalog.municipalities.find(m => m.code === code)?.coverage !== 'walking_pilot') return;
      void switchMunicipality(code, announce);
      return;
    }
    municipalityController.abort();
    listLimit = 200;
    selection.municipalityCode = code; selection.cellId = null; selectedPlace = null;
    if (switchingMunicipality) { switchingMunicipality = false; render(); restoreMunicipalityFocus(); }
    const select = root.querySelector<HTMLSelectElement>('[data-municipalities]');
    if (select) select.value = code;
    updateList(); updatePanel(); fitMunicipality(); updateMap();
    if (announce) selectionChanged();
  }

  async function switchMunicipality(code: string, announce: boolean) {
    if (!dataset?.catalog) return;
    const catalog = dataset.catalog;
    municipalityController.abort(); municipalityController = new AbortController();
    const signal = municipalityController.signal;
    switchingMunicipality = true;
    municipalityFocusRequested ||= !!document.activeElement && root.contains(document.activeElement);
    disposeMap(); root.replaceChildren(loadingMessage());
    try {
      const loaded = await loadMunicipality(catalog, code, signal);
      if (destroyed || signal.aborted) return;
      controller.abort(); controller = new AbortController();
      detailRequests.clear(); detailError = null;
      for (const url of imageCache.values()) URL.revokeObjectURL(url);
      imageCache.clear(); dataset = loaded;
      switchingMunicipality = false;
      listLimit = 200;
      selection.municipalityCode = code; selection.cellId = null; selectedPlace = null;
      render();
      restoreMunicipalityFocus();
      if (announce) selectionChanged();
    } catch {
      if (destroyed || signal.aborted) return;
      switchingMunicipality = false;
      render();
      panel.prepend(element('p', 'aa-error', t().error));
      const retry = element('button', 'aa-retry', t().retry); retry.type = 'button';
      retry.addEventListener('click', () => { void switchMunicipality(code, announce); }); panel.prepend(retry);
      restoreMunicipalityFocus();
    }
  }

  function render() {
    if (!dataset || destroyed) return;
    disposeMap(); root.replaceChildren(); root.lang = locale;
    const walking = dataset.manifest.kind === 'walking_pilot';
    root.classList.toggle('aa-walking', walking);
    const terrainPalette = dataset.manifest.surface_id === mapTheme.id;
    root.classList.toggle('aa-legacy-palette', walking && !terrainPalette);
    presentationButtons.clear();
    applyPresentation();
    const header = element('header', 'aa-header');
    const heading = element('div');
    heading.append(element('p', 'aa-eyebrow', t().subtitle), element('h2', '', t().title));
    const headerControls = element('div', 'aa-header-controls');
    const presentationGroup = element('div', 'aa-presentation');
    presentationGroup.setAttribute('role', 'group'); presentationGroup.setAttribute('aria-label', t().presentation);
    for (const mode of ['professional', 'playful'] as const) {
      const button = element('button', 'aa-presentation-button', t()[mode]); button.type = 'button';
      button.setAttribute('aria-pressed', String(mode === presentation));
      button.addEventListener('click', () => setPresentation(mode));
      presentationButtons.set(mode, button); presentationGroup.append(button);
    }
    headerControls.append(element('span', 'aa-release', t()[dataset.manifest.kind]), presentationGroup);
    header.append(heading, headerControls);
    root.append(header, element('p', 'aa-intro', dataset.manifest.kind === 'fixture' ? t().introFixture : walking ? t().introPilot : t().introSource));
    if (walking) root.append(element('p', 'aa-provisional', t().provisional));
    const layout = element('div', 'aa-layout');
    sidebar = element('aside', 'aa-sidebar');
    const searchLabel = element('label', 'aa-label', t().search);
    const search = element('input', 'aa-input'); search.type = 'search'; search.placeholder = 'Turku, Åbo, Helsinki…';
    if (walking) search.placeholder = 'Helsinki, Turku / Åbo, Rovaniemi…';
    searchLabel.append(search); sidebar.append(searchLabel);
    const municipalityLabel = element('label', 'aa-label', t().municipality);
    const municipalitySelect = element('select', 'aa-municipalities'); municipalitySelect.size = 4; municipalitySelect.dataset.municipalities = '';
    function filterMunicipalities() {
      municipalitySelect.replaceChildren();
      const query = normaliseSearch(search.value);
      const matches = dataset!.municipalities.filter(m => Object.values(m.names).some(n => normaliseSearch(n).includes(query)));
      if (walking) matches.sort((a,b) => Number(b.coverage === 'walking_pilot') - Number(a.coverage === 'walking_pilot'));
      for (const municipality of matches) {
        const unavailable = walking && municipality.coverage !== 'walking_pilot';
        const option = element('option', '', `${displayName(municipality.names, locale)}${unavailable ? ` · ${t().comingSoon}` : ''}`); option.value = municipality.code; option.selected = municipality.code === selection.municipalityCode; option.disabled = unavailable; municipalitySelect.append(option);
      }
      if (![...municipalitySelect.options].some(o => o.value === selection.municipalityCode)) municipalitySelect.selectedIndex = -1;
    }
    search.addEventListener('input', filterMunicipalities);
    search.addEventListener('keydown', event => { const first = [...municipalitySelect.options].find(o => !o.disabled); if (event.key === 'Enter' && first) changeMunicipality(first.value); });
    municipalitySelect.addEventListener('change', () => changeMunicipality(municipalitySelect.value));
    municipalityLabel.append(municipalitySelect); sidebar.append(municipalityLabel); filterMunicipalities();
    if (dataset.catalog) sidebar.append(element('p', 'aa-muted', `${dataset.municipalities.filter(m => m.coverage === 'walking_pilot').length}/100 ${t().mappedMunicipalities}`));
    const categoryLabel = element('label', 'aa-label', t().category);
    const categorySelect = element('select', 'aa-input');
    const all = element('option', '', t().all); all.value = ''; categorySelect.append(all);
    for (const category of CATEGORIES) { const item = element('option', '', categoryNames[locale][category]); item.value = category; categorySelect.append(item); }
    categorySelect.value = selection.category ?? '';
    categorySelect.addEventListener('change', () => { selection.category = categorySelect.value as Category || null; updateMap(); updateList(); updatePanel(); selectionChanged(); });
    categoryLabel.append(categorySelect); sidebar.append(categoryLabel);
    if (walking) {
      const modes = element('div', 'aa-modes');
      for (const mode of ['heatmap', 'cells'] as const) {
        const button = element('button', 'aa-mode', mode === 'heatmap' ? t().heatmap : t().exactCells); button.type = 'button'; button.setAttribute('aria-pressed', String(renderMode === mode));
        button.addEventListener('click', () => { renderMode = mode; for (const child of modes.children) child.setAttribute('aria-pressed', String(child === button)); updateMap(); }); modes.append(button);
      }
      const points = element('button', 'aa-points-toggle', showPlaces ? t().hidePlaces : t().showPlaces); points.type = 'button'; points.setAttribute('aria-pressed', String(showPlaces));
      points.addEventListener('click', () => { showPlaces = !showPlaces; points.textContent = showPlaces ? t().hidePlaces : t().showPlaces; points.setAttribute('aria-pressed', String(showPlaces)); updateMap(); });
      sidebar.append(modes, points);
    }
    panel = element('div', 'aa-panel'); panel.setAttribute('aria-live', 'polite'); panel.setAttribute('aria-label', t().details); sidebar.append(panel);
    const textAlternative = element('details', 'aa-list');
    textAlternative.open = dataset.manifest.kind === 'source_preview';
    textAlternative.append(element('summary', '', walking ? t().cellsAlternative : t().textAlternative)); list = element('div', 'aa-list-items'); textAlternative.append(list); sidebar.append(textAlternative);
    const mapColumn = element('div', 'aa-map-column');
    const canvas = element('div', 'aa-map'); canvas.setAttribute('aria-label', t().subtitle);
    mapStatus = element('p', 'aa-map-status'); mapStatus.setAttribute('role', 'status'); mapStatus.hidden = true;
    mapColumn.append(canvas, mapStatus);
    if (walking) mapColumn.append(illustration(compassSvg, 'aa-compass'));
    if (dataset.manifest.kind !== 'source_preview') {
      const legend = element('div', 'aa-legend');
      const gradient = element('span', 'aa-gradient'); gradient.setAttribute('aria-hidden', 'true');
      legend.append(element('span', '', t().lower), gradient, element('span', '', t().higher)); mapColumn.append(legend);
      if (walking) mapColumn.append(element('p', 'aa-map-note', t().uncoloured));
      if (walking) {
        const key = element('div', 'aa-oasis-key');
        const oasis = element('div', 'aa-map-key-row'); oasis.title = t().oasisCandidate; oasis.append(illustration(settlementSvg, 'aa-key-town'), element('span', '', t().oasesShort));
        const desert = element('div', 'aa-map-key-row'); desert.title = t().desertCandidate; desert.append(illustration(dunesSvg, 'aa-key-dunes'), element('span', '', t().desertsShort));
        key.append(oasis, desert); mapColumn.append(key);
      }
    }
    layout.append(sidebar, mapColumn); root.append(layout);
    const notes = element('details', 'aa-notes'); notes.append(element('summary', '', t().limitation));
    for (const limitation of dataset.manifest.limitations) notes.append(element('p', 'aa-muted', limitation));
    if (walking) notes.append(element('p', 'aa-muted', t().physicalLimits));
    notes.append(element('p', 'aa-muted', `Release: ${dataset.manifest.release_id}`)); root.append(notes);
    if (walking && dataset.manifest.source_date) notes.append(element('p', 'aa-muted', `${t().mapDate}: ${new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(dataset.manifest.source_date))}`));
    const footer = element('footer', 'aa-attribution'); footer.append(document.createTextNode(`${t().attribution}: `));
    for (const attribution of dataset.manifest.attribution) {
      if (attribution.url) { const link = element('a', '', `${attribution.label} · ${attribution.licence}`); link.href = attribution.url; link.rel = 'noopener noreferrer'; footer.append(link); }
      else footer.append(element('span', '', `${attribution.label} · ${attribution.licence}`));
    }
    root.append(footer);
    updatePanel(); updateList();
    try {
      map = new maplibregl.Map({ container: canvas, style: { version: 8, sources: {}, layers: [{ id: 'background', type: 'background', paint: { 'background-color': walking ? mapTheme.water : '#edf1f3' } }] }, center: [25, 64], zoom: 4, attributionControl: false, cooperativeGestures: true, localIdeographFontFamily: 'sans-serif' });
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
      map.on('error', () => { if (!destroyed) { mapStatus.hidden = false; mapStatus.textContent = t().mapUnavailable; } });
      map.on('load', () => {
        if (!map || destroyed || !dataset) return;
        map.addSource('context', { type: 'geojson', data: dataset.context });
        map.addLayer({ id: 'land', type: 'fill', source: 'context', filter: walking ? ['==', ['get', 'kind'], 'land'] : ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': walking ? mapTheme.land : '#dbe6df', 'fill-opacity': walking ? 1 : .7 } });
        map.addLayer({ id: 'context-lines', type: 'line', source: 'context', ...(walking ? { filter: ['==', ['get', 'kind'], 'road'] as ExpressionSpecification } : {}), paint: { 'line-color': walking ? mapTheme.road : '#82938c', 'line-width': walking ? .85 : 1.1, 'line-opacity': walking ? .45 : .7 } });
        map.addLayer({ id: 'selected-municipality', type: 'line', source: 'context', paint: { 'line-color': walking ? '#f5d28a' : '#2c655b', 'line-width': walking ? 1.7 : 2 } });
        map.addSource('cells', { type: 'geojson', data: dataset.cells });
        map.addLayer({ id: 'access', type: 'fill', source: 'cells', paint: { 'fill-color': walking ? terrainPalette ? pilotScoreColor : legacyPilotScoreColor : scoreColor, 'fill-opacity': .84 } });
        map.addLayer({ id: 'cell-lines', type: 'line', source: 'cells', paint: { 'line-color': '#ffffff', 'line-width': .6 } });
        map.addLayer({ id: 'selection', type: 'line', source: 'cells', paint: { 'line-color': walking ? '#fff4d7' : '#142e40', 'line-width': 0 } });
        map.addSource('places', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
        map.addLayer({ id: 'place-points', type: 'circle', source: 'places', paint: { 'circle-radius': 6, 'circle-color': '#163d49', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
        if (walking) {
          map.addSource('oases', { type: 'geojson', data: dataset.oases ?? { type: 'FeatureCollection', features: [] } });
          map.addLayer({ id: 'oasis-points', type: 'circle', source: 'oases', paint: { 'circle-radius': 22, 'circle-color': '#8aefb0', 'circle-opacity': .22, 'circle-blur': .8 } });
          map.on('click', 'oasis-points', event => { const id = event.features?.[0]?.properties?.cell_id; if (id) selectCell(String(id)); });
          for (const feature of dataset.oases?.features ?? []) {
            const town = element('button', 'aa-settlement'); town.type = 'button';
            town.setAttribute('aria-label', `${t().oasisCandidate}: ${feature.properties.name}`);
            town.title = `${t().oasisCandidate}: ${feature.properties.name}`;
            town.append(illustration(settlementSvg, 'aa-town-art'));
            town.addEventListener('click', event => { event.stopPropagation(); selectCell(feature.properties.cell_id); });
            const marker = new maplibregl.Marker({ element: town, anchor: 'bottom' }).setLngLat(feature.geometry.coordinates).addTo(map);
            hubMarkers.push({marker, anchors:feature.properties.anchor_count ?? 1});
          }
          for (const feature of dataset.context.features) {
            if (feature.geometry.type !== 'Point' || feature.properties.kind !== 'label') continue;
            const label = element('span', 'aa-locality-label', displayName(feature.properties.names as Partial<Record<Locale, string>>, locale));
            markers.push(new maplibregl.Marker({ element: label, anchor: 'center' }).setLngLat(feature.geometry.coordinates).addTo(map));
          }
        }
        map.on('click', 'access', event => {
          if (map?.queryRenderedFeatures(event.point, { layers: walking ? ['place-points', 'oasis-points'] : ['place-points'] }).length) return;
          const id = event.features?.[0]?.properties?.cell_id; if (id) selectCell(String(id));
        });
        map.on('click', 'place-points', event => { const id = event.features?.[0]?.properties?.place_id; const place = dataset?.places.find(p => p.id === id); if (place) selectPlace(place); });
        for (const layer of ['access', 'place-points']) {
          map.on('mouseenter', layer, () => { if (map) map.getCanvas().style.cursor = 'pointer'; });
          map.on('mouseleave', layer, () => { if (map) map.getCanvas().style.cursor = ''; });
        }
        fitMunicipality(); updateMap();
        applyPresentation();
        if (walking) {
          arrangeLabels();
          map.on('moveend', () => { updateOasisFilter(); arrangeLabels(); });
          map.on('zoomend', updateOasisFilter);
        }
      });
    } catch {
      disposeMap(); mapStatus.hidden = false; mapStatus.textContent = t().mapUnavailable;
    }
  }

  async function load() {
    controller.abort(); controller = new AbortController();
    municipalityController.abort();
    const signal = controller.signal;
    root.replaceChildren(loadingMessage());
    try {
      let loaded = await loadDataset(new URL(options.manifestUrl, document.baseURI).href, signal, fetch, selection.municipalityCode);
      // The host may change its route again while a follow-up region is loading.
      // Commit only after the loaded region fulfils the latest requested code.
      while (!destroyed && !signal.aborted && loaded.catalog && selection.municipalityCode && !loaded.manifest.pilot_codes?.includes(selection.municipalityCode) && loaded.catalog.manifest.regions.some(r => r.municipality_codes.includes(selection.municipalityCode!))) {
        const requested = selection.municipalityCode;
        municipalityController.abort(); municipalityController = new AbortController();
        const requestSignal = municipalityController.signal;
        try {
          loaded = await loadMunicipality(loaded.catalog, requested, requestSignal);
        } catch (error) {
          if ((selection.municipalityCode !== requested || requestSignal.aborted) && !destroyed && !signal.aborted) continue;
          throw error;
        }
      }
      if (destroyed || signal.aborted) return;
      dataset = loaded;
      if (dataset.catalog && !dataset.manifest.pilot_codes?.includes(selection.municipalityCode ?? '')) selection.municipalityCode = dataset.manifest.pilot_codes?.[0] ?? null;
      if (!dataset.municipalities.some(m => m.code === selection.municipalityCode)) selection.municipalityCode = dataset.manifest.pilot_codes?.[0] ?? dataset.municipalities[0]?.code ?? null;
      const selected = dataset.cells.features.find(f => f.properties.cell_id === selection.cellId);
      if (selected) selection.municipalityCode = selected.properties.municipality_code;
      else selection.cellId = null;
      render();
      if (selection.cellId) void ensureDetail(selection.cellId);
    } catch {
      if (destroyed || signal.aborted) return;
      root.replaceChildren(element('p', 'aa-error', t().error));
      const retry = element('button', 'aa-retry', t().retry); retry.type = 'button'; retry.addEventListener('click', () => { void load(); }); root.append(retry);
    }
  }

  const ready = load();
  return {
    ready,
    getSelection: () => ({ ...selection }),
    getPresentation: () => presentation,
    setPresentation,
    setLocale(next) { if (destroyed || !strings[next]) return; locale = next; render(); },
    setMunicipality(code) {
      if (destroyed) return;
      if (!dataset) {
        const changed = selection.municipalityCode !== code;
        selection.municipalityCode = code; selection.cellId = null;
        if (changed) municipalityController.abort();
      }
      else changeMunicipality(code);
    },
    destroy() { if (destroyed) return; destroyed = true; controller.abort(); municipalityController.abort(); disposeMap(); for (const url of imageCache.values()) URL.revokeObjectURL(url); imageCache.clear(); dataset = null; root.remove(); },
  };
}
