export const DOMAINS = ['amenity', 'atlas', 'livability'] as const;
export type MapDomain = typeof DOMAINS[number];
export type PresentationMode = 'professional' | 'playful';
export type MapLayer = MapDomain | 'places';
export type MapPin = { layer: MapLayer; id: string; metricId: string | null; year: number | null; weights?: Record<string, number> };
const MAP_LAYERS: MapLayer[] = [...DOMAINS, 'places'];
type MapDisplayState = {
  renderMode: 'heatmap' | 'cells';
  layerOpacity: Partial<Record<MapLayer, number>>;
  showPrimaryLayer: boolean;
  showPlaces: boolean;
  scrollZoom: boolean;
  layerOrder: MapLayer[];
  pin: MapPin | null;
};
export type PlatformState = {
  domain: MapDomain;
  presentation: PresentationMode;
  municipalityCode: string | null;
  featureId: string | null;
  metricId: string | null;
  overlays: MapDomain[];
  weights: Record<string, number>;
  year: number | null;
  camera?: [number, number, number, number, number];
} & Partial<MapDisplayState>;
type NormalizedPlatformState = PlatformState & MapDisplayState;
export const defaultPlatformState: NormalizedPlatformState = {
  domain: 'amenity', presentation: 'playful', municipalityCode: '853',
  featureId: null, metricId: null, overlays: [], weights: {}, year: null,
  renderMode: 'heatmap', layerOpacity: {}, showPrimaryLayer: true, showPlaces: false, scrollZoom: false, layerOrder: [], pin: null,
};
function readNumberRecord(value: string | null): Record<string, number> {
  try {
    const parsed: unknown = JSON.parse(value ?? '{}');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Record<string, number>;
  } catch { /* Ignore malformed link parameters. */ }
  return {};
}
function normalizeWeights(value: unknown): Record<string, number> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([key, weight]) => /^[a-z][a-z0-9_]{1,63}$/.test(key) && typeof weight === 'number' && Number.isFinite(weight) && weight >= 0 && weight <= 1));
}
export function normalizePlatformState(patch: Partial<PlatformState>, base: PlatformState = defaultPlatformState): NormalizedPlatformState {
  const next = { ...base, ...patch };
  const layerOpacity: MapDisplayState['layerOpacity'] = {};
  for (const layer of MAP_LAYERS) {
    const value = next.layerOpacity?.[layer];
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1) layerOpacity[layer] = value;
  }
  const camera = next.camera;
  const validCamera = Array.isArray(camera) && camera.length === 5 && camera.every(Number.isFinite) && camera[0] >= 19 && camera[0] <= 31.6 && camera[1] >= 59.4 && camera[1] <= 70.2 && camera[2] >= 0 && camera[2] <= 22 && Math.abs(camera[3]) <= 360 && camera[4] >= 0 && camera[4] <= 85;
  const pin = next.pin;
  return {
    domain: DOMAINS.includes(next.domain) ? next.domain : base.domain,
    presentation: next.presentation === 'professional' ? 'professional' : 'playful',
    municipalityCode: typeof next.municipalityCode === 'string' && /^(\d{3}|fixture-[a-z]+)$/.test(next.municipalityCode) ? next.municipalityCode : null,
    featureId: typeof next.featureId === 'string' && next.featureId.length <= 160 ? next.featureId : null,
    metricId: typeof next.metricId === 'string' && /^[a-z][a-z0-9_]{1,63}$/.test(next.metricId) ? next.metricId : null,
    overlays: [...new Set(Array.isArray(next.overlays) ? next.overlays.filter(value => DOMAINS.includes(value)) : [])],
    weights: normalizeWeights(next.weights),
    year: Number.isInteger(next.year) && next.year! >= 1900 && next.year! <= 2200 ? next.year : null,
    renderMode: next.renderMode === 'cells' ? 'cells' : 'heatmap',
    layerOpacity,
    showPrimaryLayer: next.showPrimaryLayer !== false,
    showPlaces: next.showPlaces === true,
    scrollZoom: next.scrollZoom === true,
    layerOrder: [...new Set(Array.isArray(next.layerOrder) ? next.layerOrder.filter(layer => MAP_LAYERS.includes(layer)) : [])],
    pin: pin && MAP_LAYERS.includes(pin.layer) && typeof pin.id === 'string' && pin.id.length > 0 && pin.id.length <= 160 ? {
      layer: pin.layer, id: pin.id,
      metricId: typeof pin.metricId === 'string' && /^[a-z][a-z0-9_]{1,63}$/.test(pin.metricId) ? pin.metricId : null,
      year: typeof pin.year === 'number' && Number.isInteger(pin.year) && pin.year >= 1900 && pin.year <= 2200 ? pin.year : null,
      ...(pin.weights ? { weights: normalizeWeights(pin.weights) } : {}),
    } : null,
    ...(validCamera ? { camera: [...camera] as PlatformState['camera'] } : {}),
  };
}
export function readPlatformState(url: URL): PlatformState {
  const p = url.searchParams;
  let pin: MapPin | null = null;
  try { pin = JSON.parse(p.get('map.pin') ?? 'null'); } catch { /* Ignore malformed links. */ }
  const camera = p.get('map.camera')?.split(',');
  return normalizePlatformState({
    domain: (p.get('map.domain') ?? 'amenity') as MapDomain,
    presentation: (p.get('map.presentation') ?? 'playful') as PresentationMode,
    municipalityCode: p.get('map.municipality') ?? p.get('amenity.municipality') ?? '853',
    featureId: p.get('map.feature') ?? p.get('amenity.cell'),
    metricId: p.get('map.metric') ?? p.get('amenity.category'),
    overlays: (p.get('map.overlays')?.split(',') ?? []) as PlatformState['overlays'],
    weights: readNumberRecord(p.get('map.weights')),
    year: p.has('map.year') ? Number(p.get('map.year')) : null,
    camera: camera?.every(value => /^-?\d+(?:\.\d+)?$/.test(value)) ? camera.map(Number) as PlatformState['camera'] : undefined,
    renderMode: p.get('map.render') === 'cells' ? 'cells' : 'heatmap',
    layerOpacity: readNumberRecord(p.get('map.opacity')),
    showPrimaryLayer: p.get('map.primary') !== '0',
    showPlaces: p.get('map.places') === '1',
    scrollZoom: p.get('map.scrollZoom') === '1',
    layerOrder: (p.get('map.order')?.split(',') ?? []) as MapLayer[],
    pin,
  });
}
export function writePlatformState(url: URL, value: PlatformState): URL {
  const next = new URL(url), state = normalizePlatformState(value);
  for (const key of ['amenity.municipality', 'amenity.cell', 'amenity.category']) next.searchParams.delete(key);
  const entries = {
    domain: state.domain, presentation: state.presentation, municipality: state.municipalityCode ?? '-', feature: state.featureId,
    metric: state.metricId, overlays: state.overlays.join(','), weights: Object.keys(state.weights).length ? JSON.stringify(state.weights) : null,
    year: state.year?.toString(), camera: state.camera?.map(n => Number(n.toFixed(5))).join(','),
    render: state.renderMode === 'cells' ? 'cells' : null,
    opacity: Object.keys(state.layerOpacity).length ? JSON.stringify(state.layerOpacity) : null,
    primary: state.showPrimaryLayer ? null : '0',
    places: state.showPlaces ? '1' : null,
    scrollZoom: state.scrollZoom ? '1' : null,
    order: state.layerOrder.join(','),
    pin: state.pin ? JSON.stringify(state.pin) : null,
  };
  for (const [key, entry] of Object.entries(entries)) {
    if (entry) next.searchParams.set(`map.${key}`, entry);
    else next.searchParams.delete(`map.${key}`);
  }
  return next;
}
