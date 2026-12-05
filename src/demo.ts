import { createMapPlatform, readPlatformState, writePlatformState } from './platform/index.ts';
import type { MapPlatformInstance } from './platform/index.ts';
import type { Locale } from './contracts.ts';
import { createPhotonAddressSearch } from './platform/walking.ts';
import { createPagesDataFetch } from './pages-data.ts';
import profileSources from '../config/area-profiles.v1.json' with { type: 'json' };
import './preview.css';
import { setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';

setWorkerUrl(workerUrl);
const datasetSelect = document.querySelector<HTMLSelectElement>('#dataset')!;
const localeSelect = document.querySelector<HTMLSelectElement>('#locale')!;
const url = new URL(location.href);
const dataRoot = new URL('data/', document.baseURI);
const pages = import.meta.env.MODE === 'pages';
const dataEdition = url.searchParams.get('map.data');
const hasLivabilityPreview = !pages || import.meta.env.VITE_LIVABILITY_PREVIEW === '1';
const reviewPointers: ReadonlyMap<string, string> = new Map([
  ['candidate', 'candidate.json'],
  ['next', 'candidate-next.json'],
  ['review', 'candidate-data-20261124.json'],
  ['noise', 'candidate-noise-20261124.json'],
  ['livability-beta', 'livability-beta.json'],
]);
const useReview = !pages || (hasLivabilityPreview && dataEdition === 'noise');
const platformPath = dataEdition === 'fixture' ? 'platform/platform.json' :
  `platform-live/${(useReview && reviewPointers.get(dataEdition ?? '')) || 'current.json'}`;
datasetSelect.value = ['fixture', 'source-preview', 'walking-pilot'].includes(url.searchParams.get('amenity.dataset') ?? '') ? url.searchParams.get('amenity.dataset')! : 'regions';
localeSelect.value = ['fi', 'sv', 'en'].includes(url.searchParams.get('amenity.locale') ?? '') ? url.searchParams.get('amenity.locale')! : 'en';
let instance: MapPlatformInstance | undefined, generation = 0;
async function mount() {
  const current = ++generation;
  instance?.destroy(); instance = undefined;
  const currentUrl = new URL(location.href);
  const initial = readPlatformState(currentUrl);
  const hasSelection = [...currentUrl.searchParams.keys()].some(key =>
    (key !== 'map.data' && key.startsWith('map.')) || ['amenity.municipality', 'amenity.cell', 'amenity.category'].includes(key));
  if (!hasSelection && datasetSelect.value === 'regions' && dataEdition !== 'fixture') {
    // Keep the surrounding postal areas in view on the standalone dashboard's first visit.
    Object.assign(initial, { domain: 'atlas', renderMode: 'cells', municipalityCode: '853', postalCode: '20100', metricId: 'atlas_income', camera: [22.27, 60.452, 11.7, 0, 0] });
  }
  if (datasetSelect.value === 'fixture' && !initial.municipalityCode?.startsWith('fixture-')) initial.municipalityCode = 'fixture-west';
  if (datasetSelect.value === 'walking-pilot' && !initial.municipalityCode) initial.municipalityCode = '853';
  const fetcher = pages ? createPagesDataFetch(dataRoot) : fetch;
  const livabilityPreviewUrl = new URL(currentUrl);
  livabilityPreviewUrl.searchParams.set('map.data', 'noise');
  const mounted = await createMapPlatform({
    container: document.querySelector('#atlas')!,
    amenityManifestUrl: new URL(`${datasetSelect.value}/current.json`, dataRoot).href,
    platformDataUrl: new URL(platformPath, dataRoot).href,
    fetch: fetcher,
    addressSearch: createPhotonAddressSearch(fetcher),
    livabilityPreviewUrl: hasLivabilityPreview && dataEdition !== 'noise' && dataEdition !== 'livability-beta' ? livabilityPreviewUrl : undefined,
    atlasProfileSources: {
      geometryRelease: profileSources.geometry_release_id,
      geometrySha256: profileSources.geometry_sha256,
      workspace: { ...profileSources.workspace, url: new URL(profileSources.workspace.url, dataRoot).href },
      spatial: { ...profileSources.spatial, url: new URL(profileSources.spatial.url, dataRoot).href },
    },
    locale: localeSelect.value as Locale,
    initialState: initial,
    onStateChange(state) { if (current === generation) history.replaceState(null, '', writePlatformState(new URL(location.href), state)); },
  });
  if (current !== generation) { mounted.destroy(); return; }
  instance = mounted;
  instance.setLocale(localeSelect.value as Locale);
}
datasetSelect.addEventListener('change', () => {
  const next = writePlatformState(new URL(location.href), { ...readPlatformState(new URL(location.href)), municipalityCode: datasetSelect.value === 'walking-pilot' ? '853' : null, featureId: null, metricId: null, postalCode: undefined, camera: undefined });
  next.searchParams.set('amenity.dataset', datasetSelect.value); history.replaceState(null, '', next); void mount();
});
localeSelect.addEventListener('change', () => {
  const next = new URL(location.href); next.searchParams.set('amenity.locale', localeSelect.value); history.replaceState(null, '', next);
  instance?.setLocale(localeSelect.value as Locale); document.documentElement.lang = localeSelect.value;
});
window.addEventListener('popstate', () => instance?.setState(readPlatformState(new URL(location.href))));
document.documentElement.lang = localeSelect.value;
void mount();
window.addEventListener('pagehide', () => { generation++; instance?.destroy(); instance = undefined; });
window.addEventListener('pageshow', event => { if (event.persisted) void mount(); });
