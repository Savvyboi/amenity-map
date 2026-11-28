# Kotihiiri host audit and isolated integration

## 0.6.0 local delivery follow-up

The same isolated checkout now vendors module 0.6.0, PMTiles4.5.0 and its pinned dependency tree. All seven host tests and the89-file Astro checker pass. A configured `BASE_PATH=/kotihiiri/`, council-demo build produces1113 pages and Pagefind indexes 26. Worker/lazy Atlas/vector runtime chunks are emitted; data stays separate from host output. The staged map release is `platform-vector-3d6be5f9cd9402aba692`; the previous current pointer is retained.

Local HTTP tests exercise actual ranges/CORS/cache/content types across 20 cities, and offline verification decodes all36,424 tiles. A Node client/origin budget receipt records80 switches,160 partial archive requests, zero legacy H3 JSON requests and bounded caches. These do not establish browser/GPU/mobile memory. Current actual-browser inspection was attempted, but Windows Computer Use stopped because it could not determine the current browser URL confidently enough to enforce policy. No vector screenshot/rendering or 390px acceptance is claimed from this attempt;0.5.0 browser evidence below remains historical. No remote actions occurred. Full receipts and the review patch are in [workstreams/platform-delivery.md](workstreams/platform-delivery.md).

Audited 20 November 2026 through the connected GitHub plugin and an isolated local clone. Repository: [Savvyboi/kotihiiri](https://github.com/Savvyboi/kotihiiri), default branch `main`, inspected commit [`821dccf83d150f9a19834dc8a6aa783a2c3bfe9d`](https://github.com/Savvyboi/kotihiiri/commit/821dccf83d150f9a19834dc8a6aa783a2c3bfe9d). The connector confirmed repository access. No GitHub writes, messages, push, pull request or deployment were performed.

The local implementation checkout is `integrations/kotihiiri/`, pinned to that commit before changes. The older sibling `Documents/kotihiiri/repo` is on `pr-6` and differs from current main; it was read only and was not used as the implementation target. No broad personal-directory search was needed.

## Verified host architecture

| Concern | Observed source and implication |
|---|---|
| Framework/build | [site/package.json](https://github.com/Savvyboi/kotihiiri/blob/821dccf83d150f9a19834dc8a6aa783a2c3bfe9d/site/package.json): Astro 5.18.2, static build followed by Pagefind 1.5.2. No React/client router framework is required for the map. |
| Routing/base | [astro.config.mjs](https://github.com/Savvyboi/kotihiiri/blob/821dccf83d150f9a19834dc8a6aa783a2c3bfe9d/site/astro.config.mjs): `output: static`, trailing slashes, `SITE_URL` and `BASE_PATH`. Existing `[...lang]/kartta.astro` already provides the map route. |
| Locale | [i18n/index.ts](https://github.com/Savvyboi/kotihiiri/blob/821dccf83d150f9a19834dc8a6aa783a2c3bfe9d/site/src/i18n/index.ts): Finnish at root, Swedish `/sv/`, English `/en/`; `localeParams`, `localePath` and `assetPath` supply the existing conventions. Some item pages use a separate `?lang=` translation scheme; map pages are regular localized routes. |
| Existing map | [kartta.astro](https://github.com/Savvyboi/kotihiiri/blob/821dccf83d150f9a19834dc8a6aa783a2c3bfe9d/site/src/pages/%5B...lang%5D/kartta.astro) renders [MunicipalityMap.astro](https://github.com/Savvyboi/kotihiiri/blob/821dccf83d150f9a19834dc8a6aa783a2c3bfe9d/site/src/components/MunicipalityMap.astro), an accessible linked SVG also used on the homepage. [lib/map.ts](https://github.com/Savvyboi/kotihiiri/blob/821dccf83d150f9a19834dc8a6aa783a2c3bfe9d/site/src/lib/map.ts) reads pre-generated Statistics Finland SVG boundary data. This is not an existing MapLibre integration. |
| Styles | [DESIGN.md](https://github.com/Savvyboi/kotihiiri/blob/821dccf83d150f9a19834dc8a6aa783a2c3bfe9d/site/DESIGN.md) and [Base.astro](https://github.com/Savvyboi/kotihiiri/blob/821dccf83d150f9a19834dc8a6aa783a2c3bfe9d/site/src/layouts/Base.astro): local Bitter/Source Sans fonts, municipal theme variables, scoped component styles plus a global register-like theme, 1120 px content width. The adapter inherits typography and leaves these global definitions intact. |
| Auth/privacy | The inspected package, static configuration, Base layout and map route contain no authentication/session dependency or map access gate. This is a source observation, not a claim about uninspected external infrastructure. No auth implementation was added or replaced. Host no-cookie/no-analytics policy remains intact. |
| Runtime dependencies | Upstream package has Astro/YAML/self-hosted fonts, without MapLibre or Zod. The local patch adds a pinned map package and compatible MapLibre/Zod dependencies. |
| Deployment | [pages.yml](https://github.com/Savvyboi/kotihiiri/blob/821dccf83d150f9a19834dc8a6aa783a2c3bfe9d/.github/workflows/pages.yml) builds for GitHub Pages and conditionally for R2, both using Node 22 before this patch. R2 activation depends on repository secrets; their presence and deployed state were not queried. The map package requires Node 24, so the local CI/build jobs are aligned to 24 with a recorded reason in `PLAN.md` §20. |
| Data origin/CSP | The inspected source does not establish the live response headers, approved map-data origin or PMTiles range/CORS policy. These remain deployment acceptance tasks. The existing multi-GB amenity transfer cannot be copied into the host's documented 1 GB GitHub Pages budget. |

## Concrete local patch

The existing `/kartta/`, `/sv/kartta/` and `/en/kartta/` routes now render `MapPlatform.astro`. It mounts one shared platform for Amenity Access, Neighborhood Atlas and Livability. The homepage's `MunicipalityMap` is unchanged. An expandable municipality overview stays available on the map route and works without JavaScript or interactive-data configuration.

`site/src/lib/mapPlatform.ts` imports the lazy `@kotihiiri/amenity-map/platform` subpath only from this route, configures its bundled MapLibre worker, and handles asynchronous navigation, teardown, retry, history and back/forward-cache restoration. Language links retain the map state as their path changes. It preserves the host's existing history state and unrelated URL values.

`site/src/lib/mapPlatformConfig.ts` reads explicit public build-time static artifact locations, prefixes relative paths with Astro's base, rejects credential-bearing/non-HTTP URLs, and requires both locations before enabling the interactive mount. `PUBLIC_MAP_AMENITY_MANIFEST_URL` points to the existing regional pointer; `PUBLIC_MAP_PLATFORM_DATA_URL` accepts the shared immutable platform release/pointer, including `data/platform-live/current.json`. No secrets or upstream statistics/scraping calls are placed in browser code.

The patch's `site/MAP-INTEGRATION.md` and `.env.example` provide configuration and review commands. Existing Pages/R2 build jobs can read the two public repository variables; no variables, secrets or data-origin settings have been changed remotely. The full release data stays separate from the npm code package and host source checkout.

## Data contract review

The 0.5.0 work adds hash-pinned platform manifests/pointers, native domain artifacts, coverage and non-fixture provenance requirements. This is a useful production slice. The original reference specifications still include broader work: Atlas hierarchy/percentiles/similarity/planning detail and category/format metadata; Livability populated H3 and calibrated source metrics; native PMTiles adapters and range serving. The shared engine currently names normalization bounds `p05`/`p95`; Livability's requested 2nd–98th percentile calibration must remain explicitly documented rather than silently inheriting Atlas's 5th–95th rule.

Real release coverage and source measurement types must remain visible. Municipal polygons must not be called populated H3, and available national postal metadata alone does not establish every requested metric. Fixture, development, unavailable and published states must continue to describe the actual artifacts served.

## Validation record

- Seven host tests pass: four public configuration cases plus navigation during async creation, pagehide/back-forward-cache cleanup and failed-asset overview fallback.
- `npm run check` passes across 89 files with zero errors, warnings or hints. Enabling the previously uninstalled Astro checker exposed 31 existing diagnostics outside the new adapter. Four type-only corrections resolve them: budget translation labels use `Key`, the named-party array has a `Party[]` annotation, group-majority choices have their declared union, and a callback uses the already-guarded municipality map with a non-null assertion. These annotations do not change page data or rendering logic.
- The default build with committed council data passes; Pagefind indexes 22,038 pages. All three localized map routes retain the SVG overview and omit the interactive mount with unset data URLs. The homepage does not import the map-route script.
- A configured build using the host's existing demo data passes with `BASE_PATH=/kotihiiri/`; Pagefind indexes 26 pages. All three map routes carry the correct locale and `/kotihiiri/data/regions/current.json` plus `/kotihiiri/data/platform-live/current.json` attributes. Worker assets and lazy chunks are present, and the homepage does not import the adapter. The data URLs are build configuration only; no data is fetched during prerendering.
- Vite reports its large-chunk warning for the map runtime (about 1.1 MB minified / 305 KB gzip) and the worker is about 548 KB. This is a successful local build, not acceptance of mobile transfer/memory budgets. Pagefind also reports its existing Default UI advisory; search indexing succeeds.

Dependencies and cache are confined to the isolated host checkout. Local checks use `ASTRO_TELEMETRY_DISABLED=1`; native dependency reads required the tool's reviewed executor outside the filesystem sandbox. No deployment or public-data acceptance is implied by these checks.

## Final real-data browser review

The final 0.5.0 runtime was installed in the host and its lockfile refreshed. Seven host tests and the 89-file Astro check pass. A local review build with `BASE_PATH=/kotihiiri/` and explicit local static data origins produces 1,113 static pages; Pagefind indexes 26 council-demo pages. This distinguishes total generated pages from indexed demonstration content. The earlier full committed-data build indexed 22,038 pages.

Browser checks on the actual host route verified the real Turku 20100 postal observation (31,156 residents), one MapLibre canvas, professional/playful switching, preserved postal selection/presentation through English → Swedish → Finnish language links, and the Finnish 390 px layout without horizontal overflow. The host preview reports no console errors. Council demonstration data belongs to the review build; the map uses the separately verified official Paavo and population-grid releases. Screenshots are retained under `artifacts/platform-review/` in the map workspace.

The code package, isolated host checkout and separate SHA-256-verified data transfer are ready for review. Publishing still needs an accepted static data origin, live header/cache/CORS and later PMTiles/device-budget acceptance. No GitHub or production deployment writes were performed.
