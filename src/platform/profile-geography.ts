import data from './profile-geography.json' with { type: 'json' };

const municipalNoise: Record<string, number | undefined> = data.municipal_night_noise_pct;
const municipalSites: Record<string, number | undefined> = data.municipal_lipas_point_sites_reported;
const municipalSchools: Record<string, number | undefined> = data.municipal_registry_school_count;
const postalArea: Record<string, number | undefined> = data.postal_boundary_area_km2;
const postalSchools: Record<string, number | undefined> = data.postal_registry_school_count;

/** Share of the generalized Statistics Finland 2026 municipal boundary inside modeled EU Lnight ≥50 dB contours. */
export function municipalNightNoisePct(code: string): number | undefined {
  return Object.hasOwn(municipalNoise, code) ? municipalNoise[code] : undefined;
}

/** Distinct LIPAS WFS point sites reported inside the 2026 municipal boundary. */
export function municipalLipasSiteCount(code: string): number | undefined {
  return Object.hasOwn(municipalSites, code) ? municipalSites[code] : undefined;
}

/** Area of the coast-clipped Statistics Finland Paavo 2026 source polygon in EPSG:3067. */
export function postalAreaKm2(code: string): number | undefined {
  return Object.hasOwn(postalArea, code) ? postalArea[code] : undefined;
}

/** Number of located, operating comprehensive and combined institutions in the 2025 registry and within the area's boundary. */
export function registrySchoolCount(kind: 'municipality' | 'postal', code: string): number | undefined {
  const counts = kind === 'municipality' ? municipalSchools : postalSchools;
  return Object.hasOwn(counts, code) ? counts[code] : undefined;
}
