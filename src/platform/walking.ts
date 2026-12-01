import type { Category, Dataset, Detail, Locale } from '../contracts.ts';
import { normaliseSearch } from '../state.ts';

export type AddressMatch = {
  label: string;
  coordinates: [number, number];
  locality?: string;
  municipalityCode?: string;
};

export type AddressSearch = {
  provider: string;
  attributionUrl?: string;
  lookup(query: string, locale: Locale, signal: AbortSignal): Promise<readonly AddressMatch[]>;
};

export const ADDRESS_QUERY_MAX = 160;
export const WALKING_SPEEDS = { standard: 80, slower: 60, winter: 50 } as const;
export type WalkingProfile = keyof typeof WALKING_SPEEDS;
type AmenityCell = Dataset['cells']['features'][number];
type Polygon = GeoJSON.Polygon | GeoJSON.MultiPolygon;
type Coordinate = AddressMatch['coordinates'];

function cleanText(value: unknown) {
  return typeof value === 'string' ? value.trim().slice(0, 180) : '';
}

function isCoordinate(value: unknown): value is Coordinate {
  return Array.isArray(value) && value.length === 2 && value.every(Number.isFinite)
    && Math.abs(value[0]) <= 180 && Math.abs(value[1]) <= 90;
}

export function sanitiseAddressMatches(matches: readonly AddressMatch[]): AddressMatch[] {
  const unique = new Map<string, AddressMatch>();
  for (const match of matches) {
    if (!match || !isCoordinate(match.coordinates)) continue;
    const label = cleanText(match.label);
    if (!label) continue;
    const key = [label, ...match.coordinates].join('\u0000');
    if (!unique.has(key)) unique.set(key, { label, coordinates: [...match.coordinates], locality: cleanText(match.locality), municipalityCode: cleanText(match.municipalityCode) });
    if (unique.size === 6) break;
  }
  return [...unique.values()];
}

export function createPhotonAddressSearch(fetcher: typeof fetch = fetch): AddressSearch {
  return {
    provider: 'Photon · OpenStreetMap',
    attributionUrl: 'https://www.openstreetmap.org/copyright',
    async lookup(query, _locale, signal) {
      const text = query.trim().slice(0, ADDRESS_QUERY_MAX);
      const request = new URL('https://photon.komoot.io/api/');
      request.search = new URLSearchParams({ q: text, countrycode: 'FI', layer: 'house', limit: '6' }).toString();
      const response = await fetcher(request, { signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
      if (!response.ok) throw new Error(`Address search failed (${response.status})`);
      const payload: { features?: unknown } = await response.json();
      if (!payload || !Array.isArray(payload.features)) throw new Error('Invalid address search response');
      // A provider search may include fuzzy results for other house numbers on the same street.
      const houseNumbers = (value: string) => value.toLowerCase().match(/(?<![\p{L}\d])\d{1,4}[\p{L}]?(?![\p{L}\d])/gu) ?? [];
      const requestedNumbers = houseNumbers(text);
      const requestedNumber = requestedNumbers.length === 1 ? requestedNumbers[0] : undefined;
      const matches: AddressMatch[] = [];
      for (const feature of payload.features) {
        const properties = feature?.properties, coordinates: unknown = feature?.geometry?.coordinates;
        if (properties?.countrycode !== 'FI' || feature?.geometry?.type !== 'Point' || !isCoordinate(coordinates)) continue;
        const street = cleanText(properties.street), number = cleanText(properties.housenumber);
        if (!street || !number) continue;
        if (requestedNumber && !houseNumbers(number).some(candidate => candidate === requestedNumber || candidate.replace(/\p{L}$/u, '') === requestedNumber)) continue;
        const locality = cleanText(properties.city) || cleanText(properties.county);
        const postal = [cleanText(properties.postcode), locality].filter(Boolean).join(' ');
        const address = [`${street} ${number}`, postal].filter(Boolean).join(', '), name = cleanText(properties.name);
        matches.push({ label: name && name !== street ? `${address} · ${name}` : address, coordinates, locality });
      }
      return sanitiseAddressMatches(matches);
    },
  };
}

export function scaleWalkingSeconds(time: number, profile: WalkingProfile): number {
  return time * WALKING_SPEEDS.standard / WALKING_SPEEDS[profile];
}

export function walkingPlaces(result: Detail['categories'][Category]) {
  if (!result || result.status !== 'reachable') return [];
  return [...result.places].sort((a, b) => a.time_s - b.time_s || a.place_id.localeCompare(b.place_id));
}

// Rings are tested against the delivered fragment geometry, including holes and clipped edges.
function ringPosition([x, y]: Coordinate, ring: GeoJSON.Position[]): 'inside' | 'edge' | 'outside' {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[j], [c, d] = ring[i];
    const crossProduct = (x - a) * (d - b) - (y - b) * (c - a);
    if (Math.abs(crossProduct) < 1e-12 && x >= Math.min(a, c) && x <= Math.max(a, c) && y >= Math.min(b, d) && y <= Math.max(b, d)) return 'edge';
    if ((b > y) !== (d > y) && x < (c - a) * (y - b) / (d - b) + a) inside = !inside;
  }
  return inside ? 'inside' : 'outside';
}

export function polygonContains(point: Coordinate, geometry: Polygon): boolean {
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  return polygons.some(([exterior, ...holes]) => !!exterior && ringPosition(point, exterior) !== 'outside'
    && holes.every(ring => ringPosition(point, ring) !== 'inside'));
}

function withinBounds([lng, lat]: Coordinate, [west, south, east, north]: NonNullable<Dataset['municipalities'][number]['bounds']>) {
  return lng >= west && lng <= east && lat >= south && lat <= north;
}

export function addressMunicipalities(data: Dataset, address: AddressMatch): string[] {
  const locality = normaliseSearch(address.locality ?? '');
  const matchesName = (row: Dataset['municipalities'][number]) => !!locality && Object.values(row.names).some(name => normaliseSearch(name) === locality);
  return data.municipalities.filter(row => row.code === address.municipalityCode || matchesName(row) || row.bounds && withinBounds(address.coordinates, row.bounds))
    .sort((a, b) => Number(b.code === address.municipalityCode) - Number(a.code === address.municipalityCode)
      || Number(matchesName(b)) - Number(matchesName(a)))
    .map(row => row.code);
}

export function locateWalkingCell(data: Dataset, address: AddressMatch): AmenityCell | undefined {
  if (data.manifest.kind !== 'walking_pilot') return;
  const candidates = addressMunicipalities(data, address);
  const cells = data.cells.features.filter(cell => polygonContains(address.coordinates, cell.geometry));
  if (cells.length < 2) return cells[0];
  for (const code of candidates) {
    const cell = cells.find(cell => cell.properties.municipality_code === code);
    if (cell) return cell;
  }
  return cells[0];
}

export function locatePublishedMunicipality(data: Dataset, point: Coordinate): string | undefined {
  for (const { properties, geometry } of data.context.features) {
    if (properties.kind === 'boundary' && typeof properties.municipality_code === 'string'
      && (geometry.type === 'Polygon' || geometry.type === 'MultiPolygon') && polygonContains(point, geometry)) return properties.municipality_code;
  }
}

export type AddressCoverage =
  | { state: 'sampled' | 'withheld'; data: Dataset; cell: AmenityCell }
  | { state: 'unsampled' | 'outside' | 'unavailable' };

export async function resolveAddressCoverage(data: Dataset | null, address: AddressMatch, signal: AbortSignal,
  loadRegion: (catalog: NonNullable<Dataset['catalog']>, code: string, signal: AbortSignal) => Promise<Dataset>): Promise<AddressCoverage> {
  signal.throwIfAborted();
  if (!data) return { state: 'unavailable' };
  if (data.manifest.kind !== 'walking_pilot') return { state: 'outside' };
  const coverage = (data: Dataset): AddressCoverage | undefined => {
    const cell = locateWalkingCell(data, address);
    if (cell) return { state: cell.properties.quality === 'limited' ? 'withheld' : 'sampled', data, cell };
  };
  const loadedCoverage = coverage(data);
  if (loadedCoverage) return loadedCoverage;
  const catalog = data.catalog, candidates = addressMunicipalities(data, address);
  const loadedCodes = new Set(data.manifest.pilot_codes);
  let insideBoundary = !!locatePublishedMunicipality(data, address.coordinates), loadFailed = false;
  for (const code of candidates) {
    if (!catalog || loadedCodes.has(code)) continue;
    const region = catalog.manifest.regions.find(region => region.municipality_codes.includes(code));
    if (!region) continue;
    region.municipality_codes.forEach(code => loadedCodes.add(code));
    try {
      signal.throwIfAborted();
      const candidate = await loadRegion(catalog, code, signal);
      signal.throwIfAborted();
      const result = coverage(candidate);
      if (result) return result;
      insideBoundary ||= !!locatePublishedMunicipality(candidate, address.coordinates);
    } catch {
      signal.throwIfAborted();
      loadFailed = true;
    }
  }
  return { state: loadFailed ? 'unavailable' : insideBoundary ? 'unsampled' : 'outside' };
}

export type WalkingCoverage = {
  published: number;
  provisional: number;
  withheld: number;
  hasBoundary: boolean;
};

const coverageCache = new WeakMap<Dataset, Map<string, WalkingCoverage>>();

export function auditWalkingCoverage(data: Dataset, code: string): WalkingCoverage | undefined {
  if (data.manifest.kind !== 'walking_pilot' || !data.manifest.pilot_codes?.includes(code)) return;
  let byMunicipality = coverageCache.get(data);
  if (!byMunicipality) {
    byMunicipality = new Map(data.manifest.pilot_codes.map(code => [code, { published: 0, provisional: 0, withheld: 0, hasBoundary: false }]));
    for (const cell of data.cells.features) {
      const coverage = byMunicipality.get(cell.properties.municipality_code);
      if (!coverage) continue;
      coverage.published++;
      if (cell.properties.quality === 'provisional') coverage.provisional++;
      if (cell.properties.quality === 'limited') coverage.withheld++;
    }
    for (const feature of data.context.features) {
      if (feature.properties.kind !== 'boundary' || typeof feature.properties.municipality_code !== 'string' || (feature.geometry.type !== 'Polygon' && feature.geometry.type !== 'MultiPolygon')) continue;
      const coverage = byMunicipality.get(feature.properties.municipality_code);
      if (coverage) coverage.hasBoundary = true;
    }
    coverageCache.set(data, byMunicipality);
  }
  return byMunicipality.get(code);
}
