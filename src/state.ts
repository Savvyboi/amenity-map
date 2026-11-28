import { CATEGORIES } from './contracts.ts';
import type { Category } from './contracts.ts';

export type Selection = { municipalityCode: string | null; cellId: string | null; category: Category | null };
export function readSelection(url: URL): Selection {
  const category = url.searchParams.get('amenity.category');
  return { municipalityCode: url.searchParams.get('amenity.municipality'), cellId: url.searchParams.get('amenity.cell'), category: CATEGORIES.includes(category as Category) ? category as Category : null };
}
export function writeSelection(url: URL, selection: Selection): URL {
  const next = new URL(url);
  for (const [key, value] of Object.entries({ municipality: selection.municipalityCode, cell: selection.cellId, category: selection.category })) {
    if (value) next.searchParams.set(`amenity.${key}`, value);
    else next.searchParams.delete(`amenity.${key}`);
  }
  return next;
}
export function normaliseSearch(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('fi').replace(/å/g, 'a');
}
