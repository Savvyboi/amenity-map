# Kotihiiri unified map integration handoff

## 0.7.0 named HSL candidate · 24 November 2026

The review package is `artifacts/kotihiiri-amenity-map-0.7.0.tgz`. Review data separately through `data/platform-live/candidate-next.json`, selecting immutable `platform-vector-6e2e4619313b4ed8ce27`; keep the existing current/candidate pointers intact. HSL schedule observations for Helsinki/Espoo/Vantaa use Saturday 2026-11-21, retain explicit source-specific names and differ from the older Föli Friday snapshot. They are neutral uncalibrated context, not complete scores. The common renderer and native r8/r9 geometry are unchanged; tile network failures get at most one abortable retry without weakening integrity/range checks.

`npm.cmd run production:package -- --candidate data/platform-live/candidate-next.json` prepares a checksummed object inventory and publication order without copying or uploading data. Preflight its returned folder with `npm.cmd run production:check -- --package <folder> --http`. Inventory `production-171c43dfe44d4f06908f134f` measures **3.104 GB active / 3.123 GB retained**. Include all other account objects through a measured account-inventory input before claiming the 8 GB whole-account target is met. Raw GTFS, road/station files, image binaries, source caches and build spools stay outside hosting. See [production packaging](workstreams/production-packaging.md) and [storage policy](STORAGE.md).

The road-image planner/selector/transient processing CLI is source tooling, not browser-side analysis. Its six-city plans and zero-image coverage are documented in [street vision](workstreams/street-vision.md); do not expose planning counts as image observations. The older handoff below is historical and superseded where newer candidate/source evidence exists.

## 0.5.0 real-data integration update

The shared `platformDataUrl` now accepts `data/platform-live/current.json`: a SHA-256/byte-pinned pointer, immutable `platform_release` manifest and municipal domain artifacts. The default preview uses real national Atlas data and the real 20-city populated H3 grid. Fixtures remain separate at `data/platform/platform.json`; the production publisher refuses fixture inputs. [PRODUCTION-DATA.md](PRODUCTION-DATA.md) records the exact measured coverage, source years and refresh commands. H3 geometry has no livability measurements yet.

The source host has now been inspected and integrated in an isolated checkout at `integrations/kotihiiri/`, pinned to `Savvyboi/kotihiiri` main commit `821dccf83d150f9a19834dc8a6aa783a2c3bfe9d`. Existing `/kartta/`, `/sv/kartta/`, `/en/kartta/` routes mount the lazy platform when public static data URLs are configured. SVG fallback remains available. The host audit documents actual checks/builds and deployment limits: [KOTIHIIRI-HOST-AUDIT.md](KOTIHIIRI-HOST-AUDIT.md). No remote push or deployment has occurred.

Configure the host's `PUBLIC_MAP_AMENITY_MANIFEST_URL` and `PUBLIC_MAP_PLATFORM_DATA_URL` against a suitable static data origin. The npm package carries code and documentation; the verified data transfer remains separate. The client requests municipality-specific postal geometry and zoom-specific H3 data, caches verified artifacts with a 16-entry bound, and retains source/geometry credits. Further PMTiles and device-budget acceptance remain required.

The remainder below records the original 0.4.0 fixture foundation and compatibility contract; its earlier host/data availability statements are historical and superseded by this update.

Updated 20 November 2026. Package **0.4.0** brings amenity access, Neighborhood Atlas and Livability into **one map platform** with professional and playful presentations. The legacy `createAmenityAtlas` API remains supported. The Kotihiiri checkout has not been inspected or changed here; its router, authentication, CSP, build and deployment still require host acceptance.

The supplied [Atlas reference](specifications/atlas-reference.md) and [Livability reference](specifications/livability-reference.md) contain the full product requirements and schemas. Their proposed separate applications, directories and agent instructions are adapted to this existing framework-neutral package and the user's requirement for one platform. Embedded agent instructions are reference text, not repository policy. [PLATFORM-WORKSTREAMS.md](PLATFORM-WORKSTREAMS.md) assigns the remaining work and acceptance gates.

## Readiness and ownership

| Area | Current delivery | Still required |
|---|---|---|
| Shared platform | One MapLibre canvas, common geography/state, layer controls, locale and professional/playful presentation | Actual-host lifecycle, accessibility, mobile and asset-budget acceptance |
| Amenity data | Existing provisional 100-municipality catalogue and verified on-demand loading | Existing independent source/routing and public-release gates |
| Neighborhood Atlas | Offline fixture contract, synthetic postal polygons/metrics and null-safe scoring | Real national Paavo/StatFin ETL, official geometries/hierarchy, enrichment and content pages |
| Livability | Offline fixture contract, 20-city configuration and core/enriched null handling | Real populated H3 grid, national core sources, enriched-six sources and PMTiles |
| Kotihiiri | Package and mount contract below | Host changes, route/navigation, host checks and deployment |

New Atlas and Livability values and shapes are **synthetic fixtures**. They do not establish observed conditions, official postal membership, H3 coverage or national statistical coverage. Preserve their fixture labels separately from real provisional amenity status.

This project owns implementation, contracts, static artifacts, standalone checks and transfer. The Kotihiiri integrator owns the host adapter, routing, locale, asset hosting, auth interaction, CSP, deployment and rollback. Mount one platform instance; do not create three map pages or map runtimes for these domains.

## Package and worker setup

`npm.cmd run build` produces `dist/widget/amenity-map.js` (legacy/compatibility entry), `map-platform.js` (lazy platform entry), shared CSS, lazy chunks and declarations, plus `dist/preview/`. Transfer **all** of `dist/widget/`; an entry JavaScript alone omits dynamically imported platform code. The private local package remains `@kotihiiri/amenity-map`; it is not published to npm.

MapLibre and Zod remain external dependencies. Use compatible lockfile versions, coordinate with any existing host MapLibre runtime, load CSS once and mount only in the browser. Use the `@kotihiiri/amenity-map/platform` subpath below: its entry loads the renderer dynamically. The compatibility root entry imports the legacy MapLibre renderer, so importing that root eagerly on unrelated pages defeats the lazy-platform boundary. Keep worker setup and CSS loading in the host's map-route adapter as well.

For a Vite host, configure the worker before mounting:

```ts
import { setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import '@kotihiiri/amenity-map/style.css';
setWorkerUrl(workerUrl);
```

The worker import is Vite-specific. Inspect the actual host before adapting it and serve workers/chunks from the correct nested base. The library does not change the host's global worker configuration.

## One platform mount

Configure both static data URLs. They use published artifacts and require no API key.

```ts
const { createMapPlatform, readPlatformState, writePlatformState } =
  await import('@kotihiiri/amenity-map/platform');

const platform = await createMapPlatform({
  container: mapElement,
  amenityManifestUrl: configuredAmenityManifestUrl,
  platformDataUrl: configuredPlatformDataUrl,
  locale: currentHostLocale, // 'fi' | 'sv' | 'en'
  initialState: readPlatformState(new URL(window.location.href)),
  onStateChange(state) {
    const url = writePlatformState(new URL(window.location.href), state);
    // Adapt this to the existing host router's replace operation.
    window.history.replaceState(null, '', url);
  },
});
await platform.ready;
platform.setState({ domain: 'atlas', overlays: ['livability'] });
platform.setPresentation('professional'); // Or 'playful'; same data/scoring.
platform.setLocale('sv');

// On host popstate/incoming route updates:
platform.setState(readPlatformState(new URL(window.location.href)));
// In host cleanup:
platform.destroy();
```

`createMapPlatform` is asynchronous because it loads its implementation. If navigation occurs during import, destroy the returned instance instead of attaching a late map to an obsolete route. `ready` covers initial data/render setup, not finished GPU drawing or accepted upstream data. Preserve visible errors and retries.

To enable street-address lookup in an embedded map, pass `addressSearch` with a displayed provider name, an optional `attributionUrl`, and an async `lookup(query, locale, signal)` that returns `AddressMatch` objects. Each result requires `label` and WGS 84 `coordinates` in `[longitude, latitude]` order. Include `locality` or the three-digit `municipalityCode` when the provider supplies it. Lookup runs only when a visitor submits the form, and the adapter should honour the abort signal. The standalone preview sends submitted addresses to Photon, which searches OpenStreetMap data. Photon may throttle requests and offers no assurance of availability. [Photon demo server documentation](https://github.com/komoot/photon#demo-server)

Shared map links preserve the current map state, including layer order and a pinned observation. CSV and GeoJSON exports contain one selected or pinned observation with its measure, available release and vintage, coverage notes and source credits. For features whose verified index supplies a centre only, the GeoJSON uses `geometry: null` and records the representative coordinates separately. The comparison dialog uses the active domain and exposes years available in its loaded release. Each pane can select compatible measures in the same unit and uses the shared scale.

Selecting a match opens the published walking fragment that contains the geocoded point. The panel shows walking times from the fragment's representative network origin. The 60 m/min slower and 50 m/min winter scenarios rescale the published times from 80 m/min on the same routes. The published score and route cutoff still use 80 m/min. The winter scenario includes no live maintenance, closures, snow or ice. Geocoding and walking data have separate coverage, so a matched address can have an unavailable or withheld walking estimate.

The shared `PlatformState` contains `domain` (`amenity`, `atlas`, `livability`), `presentation` (`professional`, `playful`), nullable `municipalityCode`, `featureId`, `metricId` and `year`, `overlays` (Atlas/Livability domains), and a metric-ID-to-number `weights` map. Use `getState()` and `setState(patch)` for host updates. Municipal codes stay strings with leading zeroes. Weight overrides use the same fractional scale as metric defaults (`0..1`); the UI displays percentages. A zero override disables a metric, and an omitted override keeps its default. The selected historical year applies to Atlas data; Livability retains its own current dataset values.

Feature IDs remain domain-specific: postal areas, amenity fragments and livability cells are different spatial units. Overlays retain their native geometries. A combined statistical result requires a documented spatial join/aggregation method first. Appearance changes do not authorize changing scores or hiding coverage/confidence.

URL helpers own `map.*`, preserve unrelated query values/path/hash and read legacy amenity selections. The platform does not subscribe to the host router. The host locale remains authoritative through `setLocale`.

## Legacy amenity API

Existing consumers can keep `createAmenityAtlas`, `readSelection`/`writeSelection` and `amenity.*` state. New `presentation` defaults to the existing playful view; `setPresentation` changes appearance while preserving data selection.

```ts
const { createAmenityAtlas } = await import('@kotihiiri/amenity-map');
const atlas = createAmenityAtlas({
  container: mapElement,
  manifestUrl: configuredAmenityManifestUrl,
  locale: currentHostLocale,
  presentation: 'professional',
  initialMunicipalityCode: '853',
});
await atlas.ready;
atlas.setPresentation('playful');
atlas.destroy();
```

Use the unified API for the new Kotihiiri platform. The legacy API's `ready` covers initial loading; later municipality callbacks follow successful loads. Failed switches retain the prior dataset with retry. Teardown aborts pending requests and removes the instance.

## Static assets, attribution and privacy

| Purpose | Entry beneath configured data base |
|---|---|
| Real provisional regional amenities | `data/regions/current.json` |
| Historical original Turku–Raisio pilot | `data/walking-pilot/current.json` |
| New-domain integration fixtures | `data/platform/platform.json` |

`npm.cmd run package:integration` prepares the pinned package, recursive lazy/declaration files, data tree, workstream plan and `TRANSFER-HASHES.json` under `artifacts/integration/amenity-map-0.4.0-<catalogue>/`. Existing transfers remain separate. Verify transfer hashes and pin module/data editions. Replace the fixture URL only with a validated release. This is a local handoff, not a Kotihiiri deployment.

Amenity requests validate schema, byte counts and SHA-256 hashes. Platform JSON is schema-validated; transfer files have transfer hashes. Production platform releases still need immutable manifests and load-time integrity. Do not describe fixture JSON loading as equivalent to the pinned amenity release protocol.

The current `platformDataUrl` accepts the shared `schema_version: 1` JSON payload (`metrics`, `features`, publication state and limitations). It cannot directly consume the reference documents' `areas_summary.json`, TopoJSON or PMTiles files. Production work must add versioned adapters and the richer provenance contract, then wire their native geometry sources into the existing renderer. Do not rename a raw source file to `platform.json` or mark fixtures `published` to bypass that work. The immutable release should list every artifact URL, format, source vintage, schema version, byte count and checksum, and validate compatibility before replacing the current pointer.

Missing/privacy-suppressed values remain `null` and display as no data. Exclude them from valid score denominators; never replace them with zero. Core cities cannot receive invented enriched metrics. Production adapters must retain metric source, vintage, measurement type, spatial resolution, license, coverage and confidence.

Mapillary requires contributor attribution, image/license handling, cached image-ID scores, sampling evidence, low-confidence flags and winter fallback disclosure. SDGSAT requires verified scenes, snow/season checks, infrastructure masking and absent-scene nulls. Fixtures meet none of those acquisition gates; satellite brightness alone does not establish personal safety. Keep source API keys out of frontend configuration.

Inspect actual `connect-src`, `img-src`, script/style/worker policy and HTTPS. Raster Blob URLs require appropriate image policy. The local data requires no external basemap, geocoder, analytics or geolocation. Future PMTiles needs tested HTTP 206 ranges, CORS/exposed headers, caching and prevention of accidental whole-archive downloads. Do not copy a broad speculative CSP.

## Amenity evidence retained

Catalogue `cohort-2025-44292352a5a88f8f` covers 100 municipalities in 99 corrected PBF regions, with 852,350 display fragments and 6,938 withheld. Reference dates remain population 2025-12-31 and statistical boundaries 2026-01-01. Original `turku-raisio-terrain-cb5c7f4e769b` remains unchanged. [COVERAGE.md](COVERAGE.md), [NATIONAL-EXPANSION.md](NATIONAL-EXPANSION.md) and [CHANGELOG.md](CHANGELOG.md) retain edition/review evidence.

The 0.3.1 baseline recorded 75 passing tests, 100 frontend-loader municipality checks with lazy details, 7,440 shared-cell comparisons with zero difference and 126 same-source route comparisons. These are historical results, not acceptance evidence for the new platform or actual host.

Amenity scores remain provisional; `oasis_eligible` is false and candidates are not accepted classifications. Border-affected cells have null scores/no candidates. Population belongs to the official 1 km parent, not a 250 m fragment. Top-K counts are lower bounds; nearby names are not official polygon membership. Physical access does not establish hours, price, capacity or eligibility. Independent source/route audits, population allocation, hub reach and international/ferry acceptance remain pending.

## Host acceptance and rollout

Before publication, the Kotihiiri integrator must record:

- Existing framework/router/auth/CSS/worker setup and one chosen map route, data origins and asset base.
- Production host build/tests; unrelated routes must not load the runtime or lose styling/auth/routing behaviour.
- One canvas across domain/presentation changes; expected camera, selection, locale, weights, year and overlay persistence. Old/new links and back/forward preserve unrelated URL state.
- Repeated mount/unmount, navigation during async loading, failed region/platform loads and worker/WebGL fallback without duplicate maps or stale requests.
- FI/SV/EN labels, Åbo/20100 search, no-data versus zero, core/enriched controls, confidence, fixture labels and attribution.
- Keyboard/screen-reader use, 390 px layout, host scrolling, text alternatives and measured transfer/memory budgets on representative devices.
- Immutable module/data pins, exact checks/results, deployment check, rollback and cache invalidation strategy.

Report interface readiness, actual-host readiness and production-data readiness separately. National data, PMTiles and the supplied specifications' phase gates remain open until their outputs/checks pass. Plan refresh after the Paavo late-January release plus quarterly updates once source discovery, immutable staging and rollback are verified; no automation or production publication is created by this handoff.
# Vector delivery in 0.6.0

The original JSON payload/pointer APIs and immutable 0.5.0 locations remain supported. New optional release fields are `domains[].vector_tiles` and `atlas_workspace`; use the 0.6.0 runtime with these richer manifests. The reviewed candidate is `data/platform-live/candidate.json`, release `platform-vector-3d6be5f9cd9402aba692`. Shared `current.json` has deliberately not advanced because vector browser/mobile acceptance could not be completed.

A vector source pins archive URL/SHA-256/bytes, municipality, native bounds, source layer, zoom8–14 and per-resolution text indexes. r8 occupies zoom8–11; r9 occupies zoom12–14 and overzooms at greater detail. Missing MVT fields remain unavailable, and the legend uses a no-data swatch. The renderer registers PMTiles only when vector delivery is first used on the mounted map route; inactive archives are removed/aborted and the protocol is removed on final teardown. Each map has one active city archive,32 header/directory entries per archive,64 renderer tiles/two cache zoom levels, and a16-artifact/50,000-row platform cache. Text indexes and source evidence support list/detail use even if WebGL or the worker fails.

Serve archives with HTTP206, exact Content-Range/Content-Length, `application/vnd.pmtiles`, no HTTP content encoding, immutable cache/no-transform and exposed CORS headers (Content-Range, Content-Length, ETag, Cache-Control). JSON may be gzip-compressed. The reader rejects ignored ranges before buffering a full body. Browser ranges validate response boundaries/pinned total size and consistent ETags; they do **not** authenticate the full archive SHA. Full archive integrity is an offline publication check. See the official [PMTiles client](https://github.com/protomaps/PMTiles/tree/main/js) and [MapLibre encoder](https://github.com/maplibre/vt-pbf) for the selected library interfaces.

`map.camera` carries longitude, latitude, zoom, bearing and pitch through the existing host state helpers. The optional Atlas workspace manifest has a postal-geometry binding and mounts beside the same canvas only on its lens. Its callbacks update the existing map selection; the host retains locale/history ownership. Workspace persistence is browser-local and introduces no cloud/auth dependency.

The separate npm artifact is `artifacts/kotihiiri-amenity-map-0.6.0.tgz`; the isolated host vendors it with its lockfile. Static data stays outside the host build. The final [delivery report](workstreams/platform-delivery.md) records exact checks and browser limitations. No push/deployment/cloud configuration was performed.

