// Compile against the package's public exports and emitted declarations, not src/.
import { createAmenityAtlas, createMapPlatform as createPlatformFromRoot, readSelection, writeSelection } from '@kotihiiri/amenity-map';
import type { AmenityAtlasInstance, AmenityAtlasOptions, Selection } from '@kotihiiri/amenity-map';
import { createMapPlatform, readPlatformState, writePlatformState } from '@kotihiiri/amenity-map/platform';
import type { MapPlatformInstance, PlatformState } from '@kotihiiri/amenity-map/platform';

const compatibilityFactory: typeof createMapPlatform = createPlatformFromRoot;
void compatibilityFactory;

declare const container: HTMLElement;
const initial: Selection = readSelection(new URL('https://example.com/nested/?listing=42'));
const options: AmenityAtlasOptions = {
  container,
  manifestUrl: 'https://example.com/nested/data/current.json',
  locale: 'fi',
  presentation: 'professional',
  initialMunicipalityCode: initial.municipalityCode ?? undefined,
  onSelectionChange(selection) { writeSelection(new URL('https://example.com/nested/'), selection); },
};
const instance: AmenityAtlasInstance = createAmenityAtlas(options);
instance.setLocale('sv');
instance.setPresentation('playful');
instance.destroy();

const platformState: PlatformState = readPlatformState(new URL('https://example.com/nested/?listing=42'));
const platform: MapPlatformInstance = await createMapPlatform({
  container,
  amenityManifestUrl: 'https://example.com/nested/data/regions/current.json',
  platformDataUrl: 'https://example.com/nested/data/platform/platform.json',
  locale: 'en',
  initialState: { ...platformState, domain: 'livability', presentation: 'professional' },
  onStateChange(state) { writePlatformState(new URL('https://example.com/nested/'), state); },
});
await platform.ready;
platform.setState({ domain: 'atlas', overlays: ['livability'], year: 2024 });
platform.setLocale('fi');
platform.setPresentation('playful');
platform.getState();
platform.destroy();
