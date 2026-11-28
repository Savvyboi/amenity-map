import type { MapLayer } from './state.ts';

export type EvidenceCoverage = 'observed' | 'missing' | 'unmeasured' | 'inventory';
export type MapEvidence = {
  layer: MapLayer;
  area_id: string;
  area_name: string;
  municipality_code: string | null;
  measure_id: string | null;
  measure_name: string;
  observation_year: number | null;
  value: number | null;
  unit: string;
  normalized_score: number | null;
  coverage: EvidenceCoverage;
  spatial_resolution: string | null;
  source_vintages: string[];
  release_id: string | null;
  release_date: string | null;
  publication_state: string | null;
  coverage_notes: string[];
  sources: { name: string; url: string | null; license: string }[];
  model_weights?: Record<string, number>;
  representative_coordinates: GeoJSON.Position | null;
  geometry: GeoJSON.Geometry | null;
};

export function evidenceGeoJson({ geometry, ...properties }: MapEvidence): GeoJSON.FeatureCollection<GeoJSON.Geometry | null> {
  return { type: 'FeatureCollection', features: [{ type: 'Feature', id: properties.area_id, geometry, properties }] };
}

function csvCell(value: unknown): string {
  if (value === null) return '';
  if (typeof value === 'number') return String(value);
  let text = typeof value === 'string' ? value : JSON.stringify(value);
  // Quoting alone does not prevent formula interpretation by spreadsheet apps.
  if (/^[\t\r\n]|^[\s\uFEFF]*[=+\-@]/u.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

export function evidenceCsv({ geometry: _geometry, ...properties }: MapEvidence): string {
  return `${Object.keys(properties).join(',')}\r\n${Object.values(properties).map(csvCell).join(',')}\r\n`;
}

export function downloadEvidence(evidence: MapEvidence, format: 'csv' | 'geojson') {
  const body = format === 'csv' ? `\uFEFF${evidenceCsv(evidence)}` : JSON.stringify(evidenceGeoJson(evidence), null, 2);
  const url = URL.createObjectURL(new Blob([body], { type: format === 'csv' ? 'text/csv;charset=utf-8' : 'application/geo+json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${evidence.layer}-${evidence.area_id.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 85)}.${format}`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
