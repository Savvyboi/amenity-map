import type { Locale } from '../contracts.ts';
import type { PlatformState, PresentationMode } from './state.ts';
import type { AddressSearch } from './walking.ts';
import type { AtlasProfileSources } from './postal-profile.ts';
export { readPlatformState, writePlatformState } from './state.ts';
export type { PlatformState, PresentationMode, MapDomain } from './state.ts';
export type { AddressMatch, AddressSearch } from './walking.ts';
export type { AtlasProfileSources } from './postal-profile.ts';
export type MapPlatformOptions = {
  container: HTMLElement;
  amenityManifestUrl: string;
  platformDataUrl: string;
  fetch?: typeof fetch;
  addressSearch?: AddressSearch;
  atlasProfileSources?: AtlasProfileSources;
  livabilityPreviewUrl?: URL;
  locale: Locale;
  initialState?: Partial<PlatformState>;
  onStateChange?: (state: PlatformState) => void;
};
export type MapPlatformInstance = {
  ready: Promise<void>;
  getState(): PlatformState;
  setState(patch: Partial<PlatformState>): void;
  setLocale(locale: Locale): void;
  setPresentation(mode: PresentationMode): void;
  destroy(): void;
};
/** Load the renderer only when the host mounts its map route. */
export async function createMapPlatform(options: MapPlatformOptions): Promise<MapPlatformInstance> {
  const { mountMapPlatform } = await import('./view.ts');
  return mountMapPlatform(options);
}
