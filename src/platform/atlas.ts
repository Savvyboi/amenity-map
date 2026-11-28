import { createAtlasDataProvider } from '../atlas-workspace/provider.ts';
import { mountAtlasWorkspace } from '../atlas-workspace/panel.ts';
import type { LoadedPlatformDataset, PlatformRow } from './data.ts';
import type { Locale } from '../contracts.ts';
import type { PlatformState } from './state.ts';
import { applyAtlasHistory } from './atlas-history.ts';

export async function mountPlatformAtlas(container: HTMLElement, pin: NonNullable<LoadedPlatformDataset['atlasWorkspace']>, locale: Locale, signal: AbortSignal, onSelect: (patch: Partial<PlatformState>) => void, initialPno?: string, fetcher: typeof fetch = fetch) {
  const provider = await createAtlasDataProvider({ manifest: pin.manifest, expectedGeometryRelease: pin.geometry_release_id, fetch: (input, init) => fetcher(input, { ...init, credentials: 'omit', signal: init?.signal ? AbortSignal.any([init.signal, signal]) : signal }) });
  try {
    const panel = await mountAtlasWorkspace({ provider, container, locale, initialPno, onSelect });
    if (signal.aborted) { panel.destroy(); provider.destroy(); throw new DOMException('Atlas workspace aborted', 'AbortError'); }
    return {
      setLocale: panel.setLocale, setSelection: panel.setSelection,
      async hydrateHistory(rows: PlatformRow[]) {
        await Promise.all(rows.filter(row => row.domain === 'atlas' && row.pno && !row.years?.['2010']).map(async row => {
          const detail = await provider.getDetail(row.pno!);
          if (signal.aborted) return;
          applyAtlasHistory(row, detail);
        }));
      },
      destroy() { panel.destroy(); provider.destroy(); },
    };
  } catch (error) { provider.destroy(); throw error; }
}
