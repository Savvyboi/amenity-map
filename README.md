# Kotihiiri map platform

One map platform for **Amenity Access**, **Neighborhood Atlas** and **Livability**, intended for **kotihiiri.eu**. All three domains share a map, geography, state, locale and professional/playful presentations. The existing amenity API stays compatible. The standalone preview is hosted on [GitHub Pages](https://savvyboi.github.io/amenity-map/). The Astro host integration is developed separately.

Module **0.7.0** adds real HSL transit for Helsinki/Espoo/Vantaa, a verified production upload inventory, road-based analysis-only imagery tooling and bounded transient tile-fetch recovery. The HSL review pointer is `data/platform-live/candidate-next.json`. Use `?map.data=next` in the standalone preview. The selected local Brotli package stores **490.2 MB active / 494.1 MB retained** for that release. Street imagery targets four suitable photos per 100 m of road for offline analysis, with zero photos analyzed so far. See [Brotli packaging and preflight](docs/workstreams/production-packaging.md#selected-brotli-package), [storage policy and Cloudflare limits](docs/STORAGE.md) and [workstreams](docs/PLATFORM-WORKSTREAMS.md).

Version **0.5.0** adds real national Paavo statistics (3,018 postal areas, 11 observed 2024 indicators), official bilingual search for 308 municipalities, populated H3 grids for all 20 target cities, and hash-pinned municipal releases. Livability measurements remain null; geometry coverage does not establish an index. The preview opens real data by default; `?map.data=fixture` explicitly selects synthetic examples. See [the real-data workflow](docs/PRODUCTION-DATA.md), [host audit and checks](docs/KOTIHIIRI-HOST-AUDIT.md), [work allocation](docs/PLATFORM-WORKSTREAMS.md) and [Kotihiiri handoff](docs/INTEGRATION.md).

The amenity domain retains **real provisional neighbourhood walking heatmaps for all 100 municipalities in the frozen selected cohort**. It is not an accepted national accessibility index. [Coverage and withheld cells](docs/COVERAGE.md) records the exact edition. The original Turku–Raisio pilot remains separately available. It offers:

- Walking-based colours for 250 m cells, six category views, exact-cell mode, source-linked facility names/times, nearby neighbourhood labels, candidate-oasis markers and a text alternative. Water and unsampled areas remain distinct from zero access.
- Real OSM pedestrian topology, cross-municipality destinations, public-library supplementation and official 1 km population context. Heat colours display computed access, not a count of dots.
- A pinned regional catalogue that loads the selected municipality on demand. The original Turku–Raisio pilot remains available. Source inventory retains official 2026 display outlines and all 100 cohort names.
- Resumable national-PBF acquisition, reusable spatial indexes, complete coastal/island land polygons, rural-network sampling and municipal checkpoints. Border-affected scores are withheld. See [source and scaling evidence](docs/NATIONAL-EXPANSION.md).
- A separate fictional network: 48 test cells, nine amenities, a bridge, municipal-border routing, six-category scores, oasis-anchor qualification and explicit missing-data handling.
- A framework-neutral TypeScript/MapLibre module with scoped CSS, locale/state APIs, category selection, selected-cell evidence and a usable list alternative.
- Python source adapters, retained public-source evidence, validated release contracts, checksums, immutable development artifacts and an atomic local preview pointer.

Requires Node 24+ and npm 11+ to view/build the website. The supplied development datasets work offline. Python 3.12+ and the locked geospatial packages are needed to rebuild real scores. JavaScript dependencies are locked in `package-lock.json`.

```powershell
npm.cmd ci
npm.cmd run dev
```

Open the local URL printed by Vite. Visitors make no public-source API calls and need no API credentials. The dark basemap, coast mask, road lines, neighbourhood labels and heat surfaces are served locally.

In a fresh Git clone, open `?amenity.dataset=fixture&map.data=fixture` to use the included example data. To run the same real datasets as the GitHub Pages preview, download `pages-data.tar` from the release pinned in `.github/workflows/pages.yml`. Build with `npm.cmd exec -- vite build --mode pages --outDir dist/pages`, extract the archive into `dist/pages`, and run `npm.cmd exec -- vite preview --outDir dist/pages`.

The Pages workflow publishes the active regional cohort, the original pilot, the source inventory and the fixtures. It reads the current platform release. Candidate editions remain available through the query parameters in a full local workspace. To refresh hosted data, run `node scripts/package-pages-data.mjs <verified production inventory.json> <new staging directory>` from that workspace. Archive the staging directory's `data` tree as `pages-data.tar`, upload it to a new tagged GitHub release, and update the workflow's tag and archive checksum together.

The professional city and postal profiles use the pinned Paavo and spatial sources in `config/area-profiles.v1.json`. The Pages packager includes the postal profile files when regenerating the data archive. Hosts embedding `createMapPlatform` can provide the same pins as absolute URLs through `atlasProfileSources`. A compatible map release must carry the matching Paavo geometry evidence hash.

## Livability maps

The [Livability index beta](https://savvyboi.github.io/amenity-map/?map.domain=livability&map.municipality=853&map.render=cells) scores 237,335 of 383,020 H3 cells across 20 municipalities. It covers mapped mobility using two equally weighted components. Mapped walkable-network density comes from OpenStreetMap. Scheduled transit departures come from the November 24, 2026 local timetables, split equally between the 07:00–09:00 and 19:00–23:00 windows. Each rate counts distinct boardable trips from stops within a 400 m network walk.

Each input is scaled from zero to a cap. Walking density is capped at the 90th percentile among cells with all three inputs, calculated independently for r8 and r9. Transit is capped at 15 departures/hour per window. All three values are required, even when changing priorities. Recorded zero departures contribute a zero component. Compare scores at the same native resolution. Noise, land cover, vegetation and destination access remain separate map layers where available. [Source coverage and vintage](docs/workstreams/livability-core.md)

In the full data workspace, run `node --experimental-strip-types scripts/stage-livability-index.mjs` and open `?map.domain=livability&map.municipality=853&map.data=livability-beta&map.render=cells`. The script verifies the measured candidate and builds a new pinned manifest with its calibration. To package it for Pages, use `buildInventory` from `scripts/package-production-data.mjs` with `candidate: 'data/platform-live/livability-beta.json'`. Save the returned `inventory` object as JSON, then run `node scripts/package-pages-data.mjs <inventory.json> <new staging directory> --publish-livability-index`. This stages the beta as the Pages current pointer. Serve PMTiles with exact HTTP 206 byte ranges and identity encoding.

```powershell
# Rebuild fictional data, without network access
npm.cmd run fixture

# Rebuild the new Atlas/Livability integration fixtures, without network access
npm.cmd run fixture:platform

# Acquire a fresh real source preview, with network access
npm.cmd run sources:preview

# Set up the geospatial build environment once (Windows)
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-geospatial.txt

# Build/resume all 100 municipalities and publish after every requested region succeeds
npm.cmd run regions:build -- --publish-at-end
# Or rebuild only the combined Turku–Raisio regional edition, preserving its original pilot
.\.venv\Scripts\python.exe scripts/build-southwest-region.py
# Or selected coastal/inland/border cases
npm.cmd run regions:build -- --codes 091 698 851
# Audit the catalogue and regenerate the coverage table
node scripts/audit-regions.mjs

# Validate and build standalone preview + importable module
npm.cmd test
npm.cmd run test:pipeline
npm.cmd run build
npm.cmd run check:package
# Prepare pinned module/data artifacts for the separate integration agent
npm.cmd run package:integration
```

Keep the original `walking-pilot/current.json` and its terrain artifacts unchanged. Legacy bounded-pilot/repaint experiments need a separate output root; use the regional builder for corrected results.

`dist/preview/` is a standalone static preview with relative asset paths. `dist/widget/` contains module 0.4.0, lazy chunks, nested declarations and shared CSS. Copy the entire directory. New host integrations should import `@kotihiiri/amenity-map/platform` for the lazy platform entry; the root keeps the legacy renderer for compatibility. MapLibre and Zod remain external. [Release notes](docs/CHANGELOG.md) retain the amenity routing, cache and loader corrections. Real regional amenity loading and new-domain fixtures are available; production new-domain ETL/PMTiles, mobile budgets and public-release gates remain pending.

| Path | Responsibility |
|---|---|
| `src/index.ts` | `createAmenityAtlas` lifecycle, map and controls |
| `src/platform/` | Unified platform contract, loader, scoring, state and shared map interface |
| `pipeline/platform_fixture.py` | Deterministic, explicitly synthetic Atlas/Livability integration data |
| `config/livability-cities.json` | Intended 20-city core/enriched configuration |
| `src/contracts.ts`, `src/data.ts` | Runtime data validation, pinned release loading and integrity |
| `src/state.ts`, `src/locales.ts` | Host-owned URL helpers and FI/SV/EN text |
| `src/demo.ts` | Standalone preview adapter, worker configuration and URL wiring |
| `pipeline/` | StatFin/OSM/library acquisition, projected geometry, exact top-K walking routes, raster surfaces and release export |
| `config/model.v0.1.json` | Versioned weights, decay, cutoffs and oasis criteria |
| `config/pilot.json` | Geographic pilot, taxonomy/routing/render versions and connector limits |
| `config/cohort-2025.json` | Locked annual cohort source, hash, exact ordered codes and reference dates |
| `pipeline/acquire_pbf.py`, `pipeline/pbf_index.py`, `pipeline/land.py` | Resumable bulk sources and reusable spatial indexes |
| `pipeline/build_regions.py` | Municipal workers, recovery checkpoints and atomic regional catalogues |
| `data/discovery/` | Small retained public-source snapshots and acquisition evidence |
| `public/data/` | Development release artifacts and pointers |
| `tests/` | Deterministic source/model/contract tests |

Start the other coding agent with [the integration handoff](docs/INTEGRATION.md). Read [current status and next work](docs/STATUS.md), [the runbook](docs/RUNBOOK.md), and the [updated product plan](Finnish-Amenity-Atlas-Coding-Agent-Plan.md).

Source attribution: [OpenStreetMap contributors, ODbL](https://www.openstreetmap.org/copyright), [Statistics Finland, CC BY 4.0](https://stat.fi/en/about-us/get-to-know-statistics-finland/legislation/terms-of-use) and [Kirjastot.fi, CC BY 4.0](https://api.kirjastot.fi/v3-doc.html). Desert/oasis classifications remain candidates pending independent coverage and route audits. Physical access does not establish opening hours, price, capacity or personal eligibility. The fictional fixture is separately identified as CC0. See `THIRD_PARTY_NOTICES.md` for installed JavaScript software notices and `requirements-geospatial.txt` for build-time packages.
