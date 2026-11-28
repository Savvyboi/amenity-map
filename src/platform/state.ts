export const DOMAINS = ['amenity', 'atlas', 'livability'] as const;
export type MapDomain = typeof DOMAINS[number];
export type PresentationMode = 'professional' | 'playful';
export type PlatformState = {
  domain: MapDomain;
  presentation: PresentationMode;
  municipalityCode: string | null;
  featureId: string | null;
  metricId: string | null;
  overlays: ('atlas' | 'livability')[];
  weights: Record<string, number>;
  year: number | null;
  camera?: [number, number, number, number, number];
};
export const defaultPlatformState: PlatformState = {
  domain: 'amenity', presentation: 'playful', municipalityCode: '853',
  featureId: null, metricId: null, overlays: [], weights: {}, year: null,
};
export function normalizePlatformState(patch: Partial<PlatformState>, base: PlatformState = defaultPlatformState): PlatformState {
  const next = { ...base, ...patch };
  const weights = Object.fromEntries(Object.entries(next.weights ?? {}).filter(([key, value]) => /^[a-z][a-z0-9_]{1,63}$/.test(key) && Number.isFinite(value) && value >= 0 && value <= 1));
  const camera = next.camera;
  const validCamera = Array.isArray(camera) && camera.length === 5 && camera.every(Number.isFinite) && camera[0] >= 19 && camera[0] <= 31.6 && camera[1] >= 59.4 && camera[1] <= 70.2 && camera[2] >= 0 && camera[2] <= 22 && Math.abs(camera[3]) <= 360 && camera[4] >= 0 && camera[4] <= 85;
  return {
    domain: DOMAINS.includes(next.domain) ? next.domain : base.domain,
    presentation: next.presentation === 'professional' ? 'professional' : 'playful',
    municipalityCode: typeof next.municipalityCode === 'string' && /^(\d{3}|fixture-[a-z]+)$/.test(next.municipalityCode) ? next.municipalityCode : null,
    featureId: typeof next.featureId === 'string' && next.featureId.length <= 160 ? next.featureId : null,
    metricId: typeof next.metricId === 'string' && /^[a-z][a-z0-9_]{1,63}$/.test(next.metricId) ? next.metricId : null,
    overlays: [...new Set((next.overlays ?? []).filter(value => value === 'atlas' || value === 'livability'))],
    weights,
    year: Number.isInteger(next.year) && next.year! >= 1900 && next.year! <= 2200 ? next.year : null,
    ...(validCamera ? { camera: [...camera] as PlatformState['camera'] } : {}),
  };
}
export function readPlatformState(url: URL): PlatformState {
  const p = url.searchParams;
  let weights = {};
  try { const parsed: unknown = JSON.parse(p.get('map.weights') ?? '{}'); if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) weights = parsed; } catch { /* Invalid links use defaults. */ }
  return normalizePlatformState({
    domain: (p.get('map.domain') ?? 'amenity') as MapDomain,
    presentation: (p.get('map.presentation') ?? 'playful') as PresentationMode,
    municipalityCode: p.get('map.municipality') ?? p.get('amenity.municipality') ?? '853',
    featureId: p.get('map.feature') ?? p.get('amenity.cell'),
    metricId: p.get('map.metric') ?? p.get('amenity.category'),
    overlays: (p.get('map.overlays')?.split(',') ?? []) as PlatformState['overlays'],
    weights,
    year: p.has('map.year') ? Number(p.get('map.year')) : null,
    camera: p.get('map.camera')?.split(',').map(Number) as PlatformState['camera'],
  });
}
export function writePlatformState(url: URL, value: PlatformState): URL {
  const next = new URL(url), state = normalizePlatformState(value);
  for (const key of ['amenity.municipality', 'amenity.cell', 'amenity.category']) next.searchParams.delete(key);
  const entries = { domain: state.domain, presentation: state.presentation, municipality: state.municipalityCode, feature: state.featureId, metric: state.metricId, overlays: state.overlays.join(','), weights: Object.keys(state.weights).length ? JSON.stringify(state.weights) : null, year: state.year?.toString(), camera: state.camera?.map(n => Number(n.toFixed(5))).join(',') };
  for (const [key, entry] of Object.entries(entries)) {
    if (entry) next.searchParams.set(`map.${key}`, entry);
    else next.searchParams.delete(`map.${key}`);
  }
  return next;
}
