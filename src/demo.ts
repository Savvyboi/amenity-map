import { createMapPlatform, readPlatformState, writePlatformState } from './platform/index.ts';
import type { MapPlatformInstance } from './platform/index.ts';
import type { Locale } from './contracts.ts';
import { createPhotonAddressSearch } from './platform/walking.ts';
import { createPagesDataFetch } from './pages-data.ts';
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
const reviewPointers: ReadonlyMap<string, string> = new Map([
  ['candidate', 'candidate.json'],
  ['next', 'candidate-next.json'],
  ['review', 'candidate-data-20261124.json'],
  ['noise', 'candidate-noise-20261124.json'],
]);
const platformPath = dataEdition === 'fixture' ? 'platform/platform.json' :
  `platform-live/${(!pages && reviewPointers.get(dataEdition ?? '')) || 'current.json'}`;
datasetSelect.value = ['fixture', 'source-preview', 'walking-pilot'].includes(url.searchParams.get('amenity.dataset') ?? '') ? url.searchParams.get('amenity.dataset')! : 'regions';
localeSelect.value = ['fi', 'sv', 'en'].includes(url.searchParams.get('amenity.locale') ?? '') ? url.searchParams.get('amenity.locale')! : 'en';
let instance: MapPlatformInstance | undefined, generation = 0;
async function mount() {
  const current = ++generation;
  instance?.destroy(); instance = undefined;
  const initial = readPlatformState(new URL(location.href));
  if (datasetSelect.value === 'fixture' && !initial.municipalityCode?.startsWith('fixture-')) initial.municipalityCode = 'fixture-west';
  const fetcher = pages ? createPagesDataFetch(dataRoot) : fetch;
  const mounted = await createMapPlatform({
    container: document.querySelector('#atlas')!,
    amenityManifestUrl: new URL(`${datasetSelect.value}/current.json`, dataRoot).href,
    platformDataUrl: new URL(platformPath, dataRoot).href,
    fetch: fetcher,
    addressSearch: createPhotonAddressSearch(fetcher),
    locale: localeSelect.value as Locale,
    initialState: initial,
    onStateChange(state) { if (current === generation) history.replaceState(null, '', writePlatformState(new URL(location.href), state)); },
  });
  if (current !== generation) { mounted.destroy(); return; }
  instance = mounted;
  instance.setLocale(localeSelect.value as Locale);
}
datasetSelect.addEventListener('change', () => {
  const next = writePlatformState(new URL(location.href), { ...readPlatformState(new URL(location.href)), municipalityCode: '853', featureId: null, metricId: null });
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
