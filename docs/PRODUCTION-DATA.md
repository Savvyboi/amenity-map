# Real platform data · first source release

## 0.6.0 vector candidate

`public/data/platform-live/candidate.json` pins `platform-vector-3d6be5f9cd9402aba692`. The existing `current.json` stays at 0.5.0 until vector-browser/mobile acceptance. Twenty PMTiles v3 archives contain the original populated H3 geometry plus the real core/environmental source slice:115.58 MB combined; largest 14.16 MB. There are36,424 addressed tiles and383,020 unique native r8/r9 identities. Full archives and every tile have been verified offline; partial browser ranges do not verify an entire-file SHA-256.

The owned adapter consumes `livability-core/bundles/core-environment-80e912dd1f7a02d23cca.json` read only. It preserves directed/censored walking distances, mapped-tag coverage, Föli service-date/window semantics and 2nd–98th calibration separately by native resolution. Default weights are zero and full composites are unavailable. CORINE 25 ha land-cover fractions and modelled 2022 Lden contour evidence have their own neutral labels/units/source limitations. They do not become NDVI, canopy, public nature access, daytime-only noise or safety. Missing values are omitted in MVT and restored as unavailable in text; genuine observed zeros stay zero. Postal context remains postal context, with no H3 population allocation. Source context/network-origin evidence is lazy and pinned.

The candidate binds Atlas extended release `atlas-extended-ffbe7ca2afd3ab528d0d` to the actual Paavo geometry manifest digest. Its104-field codebook, retained history/hierarchy/similarity and native StatFin sources remain in the peer's versioned artifacts. The workspace mounts next to the same map, loads details lazily and stores user notes/favorites locally. See the final [delivery report](workstreams/platform-delivery.md) for exact artifacts, measurements and remaining gates.

The shared platform now consumes actual cached source artifacts. This is a development release, with source and model acceptance kept separate from interface readiness. The original synthetic payload remains available explicitly with `?map.data=fixture` in the local preview.

## National Atlas core

The current Atlas release contains **3,018 official postal polygons across 308 municipalities**, with 11 Paavo indicators: residents, mean age, resident and household median disposable income, households, household size, floor area per person, dwellings, mean dwelling area, employed residents and unemployed residents. Measurements are **2024**, published in **Paavo 2026**, using **2026 postal boundaries**. A publication year is not a measurement year.

Source fields are whitelisted against retained WFS schemas and the official [Paavo 2026 description](https://stat.fi/media/uploads/tup/paavo/paavo2026_kuvaus_en.pdf). Geometry, statistics, schemas, municipality names and request receipts are cached beneath `data/platform-cache/atlas/`. Every raw receipt records URL/request, retrieval time, bytes and SHA-256. The offline build refuses modified source content. Official suppression remains `null`; a genuine observed zero remains zero. All 11 metrics are contextual, so the interface displays raw values and does not invent a demographic quality ranking.

Projected processing uses EPSG:3067, topology-preserving coverage simplification at 125 m, and densification before final WGS84 export. This display geometry is generalized and must not be used as cadastral or address-level analysis geometry. National data is split into 308 small municipality payloads; the largest is below 182 KB. A pinned 410 KB index enables Finnish/Swedish postal search and all municipality names without downloading every polygon.

```powershell
npm.cmd run atlas:fetch
npm.cmd run atlas:build
npm.cmd run atlas:validate
```

The source release is under `public/data/atlas/`; its `current.json` points at immutable artifacts. Historical series, StatFin housing-price/rent sources, hierarchy aggregates, percentiles/similarity, notes/favorites, comparison pages and later enrichments remain separate work.

## Populated H3 backbone

All **20 target cities** now have real resolution-8 and resolution-9 H3 geometry: **52,853 r8 + 330,167 r9 cells**. The backbone uses verified **2025 Statistics Finland 1 km population polygons**, clipped against **2025 NLS 1:10,000 municipal boundaries**, buffered 500 m and clipped again in EPSG:3067. Positive-overlap selection retains small disconnected populated islands. Exported edge cells are clipped fragments with genuine H3 identities.

Grid totals are context only; residents are not allocated from a 1 km square into individual hexagons. Municipality boundaries contain water, so some coastal water can remain within the buffer. This is a population-based context footprint, rather than a validated urban/land mask.

All 17 proposed livability indicators remain **null with 0% measured coverage**. The grid does not establish services, lighting, imagery, vegetation, safety or a livability score. The six enriched-tier cities identify future source eligibility only. Both Statistics Finland and NLS attribution are retained in payloads and displayed persistently.

```powershell
npm.cmd run livability:grid -- fetch --cities all
npm.cmd run livability:grid -- build --cities all
npm.cmd run livability:grid -- validate --cities all
```

There are 87 geometry shards, each below 5 MB. Total JSON is approximately 279 MB. The client fetches the chosen municipality and zoom resolution, and bounds its artifact cache. PMTiles, complete per-city/mobile transfer budgets, land-mask refinement, actual core-source indicators and enriched source acquisition still require implementation and acceptance.

## Shared immutable release

The publisher validates source payloads and their checksums, metric consistency, postal search identities, counts and geometry membership before writing immutable artifacts and atomically replacing the shared pointer. A failed preflight leaves the previous pointer available. The client verifies pointer-to-manifest and manifest-to-artifact SHA-256/byte pins before presenting observations. Municipal changes and resolution changes retain one map and reject obsolete responses.

```powershell
$cities = (Get-Content config/livability-cities.json -Raw | ConvertFrom-Json).cities
$publishArgs = @('--experimental-strip-types','scripts/publish-platform.mjs','--atlas','public/data/atlas/current.json')
foreach ($city in $cities) {
  $publishArgs += '--livability'
  $publishArgs += ('public/data/livability/' + $city.slug + '_meta.json')
}
node @publishArgs
npm.cmd run platform:validate
```

Serve `public/data/platform-live/` as `/data/platform-live/` with every referenced immutable file. The host configuration takes this shared `current.json` URL and the existing amenity regional pointer separately; all domains remain inside one interface. Full static data is delivered separately from the npm module and must use a suitable data origin. The existing amenity catalogue alone exceeds the host's documented GitHub Pages budget.

The isolated host changes and checks are documented in [KOTIHIIRI-HOST-AUDIT.md](KOTIHIIRI-HOST-AUDIT.md). No remote publication or production data-origin configuration is implied by a local build.
