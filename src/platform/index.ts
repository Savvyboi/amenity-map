import type { Locale } from '../contracts.ts';
import type { PlatformState, PresentationMode } from './state.ts';
export { readPlatformState, writePlatformState } from './state.ts';
export type { PlatformState, PresentationMode, MapDomain } from './state.ts';
export type MapPlatformOptions = {
  container: HTMLElement;
  amenityManifestUrl: string;
  platformDataUrl: string;
  fetch?: typeof fetch;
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
