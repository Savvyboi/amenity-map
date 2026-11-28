# Livability core workstream

**24 November data increment:** [official-service enrichment](service-enrichment.md) now supplies source-explicit school estimates for all 20 cities and scoped daycare/health/civic/library estimates, bound to all 383,020 frozen H3 identities and origins. [Environmental enrichment](environment-enrichment.md) adds actual summer 10 m NDVI composites and distinct Lnight / Helsinki daytime LAeq evidence for the six enriched cities. [Transit expansion](transit-expansion.md) adds matched 24 November local-network schedules for all 20. Independent population and selected walking/entrance checks are concrete study evidence; countrywide/field acceptance and complete scores remain unavailable. The unchanged core/environment edition described below is still the pinned base; supplements append raw measurements and lazy provenance through explicit contracts.

20 November 2026. Implementation and real-source outputs are isolated in `pipeline/livability_core/`, `config/livability-core.json`, `tests/test_livability_core.py`, `data/platform-cache/livability-core/` and `public/data/livability-core/`. No shared current pointer is updated. The existing H3 backbone and shared release remain independent inputs.

## Implemented sources and semantics

The adapter verifies and reuses the retained Geofabrik Finland OSM snapshot (source epoch **2026-11-18T21:21:02Z**), national feature index v3, complete OSM coastline land index, official populated H3 footprint, and full-precision Paavo source geometry/statistics. It does not download another national OSM extract or use Overpass. Retained index hashes are checked before bounded city reads; H3 input shards and Paavo raw receipts are checked before use. Processing, lengths, area denominators, land checks and spatial joins use **EPSG:3067**; output geometry is the original EPSG:4326 clipped H3 backbone.

The new fetch command caches **active LIPAS v2 sports sites for all 20 municipalities**, all categories, with the official category codebook and OpenAPI schema. Every response has the exact request URL, resolved URL, retrieval time, HTTP status, SHA-256 and bytes. Pages are retained individually. Raw records retain site type, status, event date, ownership and access-related fields. The distance label deliberately says sports site: a private tennis court or paid facility is not certified free public recreation. The bounded city query does not establish complete sports-site coverage across municipal borders.

The adapter caches the official **Föli GTFS ZIP** (14,495,098 bytes; SHA-256 `d28145c45ba868594587fc43e924bcc240912137ccfde6e567e93499cf9df0b3`, resolved edition `20261120-142900`). Service date is **2026-11-20**, Europe/Helsinki. Weekly calendars and date exceptions select 4,461 active trips. Pickup restrictions and final trip stops are honored; frequency-based schedules and missing departure times fail closed rather than silently undercount. After-midnight GTFS times are not wrapped into the evening window. Morning is **07:00–09:00**, evening **19:00–23:00**, each start inclusive/end exclusive. Frequencies count distinct boardable trips at stops within a **400 m directed network walk**, divide by window hours and deduplicate the same trip across reachable stops. This is scheduled service, not observed reliability, headway regularity or safety. Other cities' transit is null because other operators have not been acquired.

Primary source verification:

- [LIPAS current API versions and CC BY 4.0](https://api.lipas.fi/), [v2 OpenAPI](https://api.lipas.fi/v2/openapi.json). The API uses `city-codes`, `page-size`, `statuses` and `page`; statuses default to active plus temporarily out-of-service, so acquisition explicitly requests **active**.
- [Föli open interface and CC BY 4.0](https://data.foli.fi/doc/index-en), [official GTFS endpoint](https://data.foli.fi/doc/gtfs/v0/index-en), [GTFS specification](https://gtfs.org/documentation/schedule/reference/).
- [OSM ODbL attribution](https://www.openstreetmap.org/copyright), [numeric maxspeed semantics](https://wiki.openstreetmap.org/wiki/Key:maxspeed), [lit tags](https://wiki.openstreetmap.org/wiki/Key:lit). Lighting is an explicit mapped tag; unknown tags never become unlit observations.
- [Digitransit production API registration](https://www.digitransit.fi/en/developers/api-registration): production API/CDN use requires a subscription key. No credential is embedded in output.
- [PTV v12 technical documentation](https://kehittajille.suomi.fi/palvelut/palvelutietovaranto/ptv-tietojen-hyodyntaminen-ja-integraatiot/tekninen-dokumentaatio-integraation-toteuttajalle-versio-12): current v12 reads require an API key; data is CC0 and locations use EPSG:3067. No PTV records are claimed.
- [PRH source scope and terms](https://avoindata.prh.fi/faq.html): register records exclude sole traders; registered businesses are not verified ground-floor premises. No TOL frontage mix is inferred from the retained amenity taxonomy.

## Computations and uncertainty

The module imports the existing conservative year-round pedestrian profile, preserving shared-node topology, directional foot restrictions, separate-sidewalk exclusions, seasonal exclusions and blocked gates. Whole mapped ways and referenced nodes are read inside the populated footprint plus a **2.5 km halo**, exceeding the 1.2 km distance cutoff plus connectors. It counts unique graph neighbors for junctions, rather than treating geometric crossings or bends as intersections. Road lengths are clipped to the actual fragment polygon. No administrative clipping is applied to OSM destinations in the halo.

Origins are the nearest actual public walking graph node **inside each H3 fragment**, relative to a point inside that fragment. They are representative network locations, not addresses or surveyed entrances. No origin means null walking distances. Destination connectors use the existing land-checked ≤80 m algorithm; inferred entrances remain flagged. Reverse multi-source Dijkstra preserves directed walking costs at **80 m/min**. Distances beyond **15 minutes** or disconnected destinations are **censored null**, not zero or proof of absence.

Raw fields include intersection density, walkable network density, dedicated path share, low-speed street share, mapped lighting, their known-tag coverage, walking distances to mapped groceries, pharmacy/general care, OSM recreation and LIPAS sites, Föli stop distance, morning/evening departures, and geographic distance to mapped coast/water capped at 2.5 km. Water distance is neutral geographic context, **not** walking or public shoreline access. Narrow OSM health tags include pharmacies/general clinics; the current index does not systematically retain schools/daycares, so those intended dimensions remain null.

Lighting percentage divides only explicitly `lit=yes/no` lengths. Low-speed percentage divides only streets with numeric speed limits, excludes dedicated paths, and does not guess national defaults or conditional limits. Coverage fields expose both denominators. Junction/network densities can be high on tiny clipped fragments; robust calibration clips outliers and metadata retains raw units and fragment geometry.

Paavo residents and postal density remain in `context` at **postal-area resolution**, statistical year **2024**, boundary year **2026**. A representative-point join does not allocate residents to H3; `allocated_to_h3` is always false. `jj_dns` and H3 residents remain null. No age diversity, household variance or industry mix is invented from unrelated totals.

No verified satellite/noise surface, forest-access model, Mapillary image detections/VLM evidence or SDGSAT/GHSL scene is present. NDVI, noise, full daily school/daycare service coverage, enriched fields and safety remain unavailable. Mapped lighting is not a safety measure.

## Calibration and integration contract

Command:

```powershell
.venv/Scripts/python.exe -m pipeline.livability_core fetch --cities all
.venv/Scripts/python.exe -m pipeline.livability_core build --cities turku
.venv/Scripts/python.exe -m pipeline.livability_core build --cities all
.venv/Scripts/python.exe -m pipeline.livability_core validate --manifest public/data/livability-core/releases/<release-id>/manifest.json
.venv/Scripts/python.exe -m unittest discover -s tests -p 'test_*.py' -v
```

Only `fetch` calls HTTP. Build and validation have no upstream request path. Observation checkpoints are keyed by source receipts, method/configuration hash and backbone artifacts, and checked before reuse. A changed source cache fails checksum validation instead of silently changing a release. Published versioned release files are not rewritten; repeating a successful build validates and returns the same path. A partial release directory is retained for diagnosis and refused rather than overwriting presumed immutable content.

The per-release **`manifest.json`** has `contract: livability-core-v1`, `schema_version: 1`, `publication_state: development`, method/configuration, attribution, metric definitions, limitations, calibration reference, city metadata references and data artifacts. Every reference has relative URL, SHA-256 and bytes. Data artifacts additionally identify city, municipality code(s), native `h3_r8`/`h3_r9` resolution and feature count. Every JSON shard is **≤5,000,000 bytes**. URLs resolve relative to this immutable manifest; no `current.json` is produced.

Shard features preserve original `id` (`<kunta>:<h3>`), domain, municipality, geometry, tier and native spatial resolution, plus:

- `raw`: source-explicit native-unit measurements, including explicit missing intended metrics;
- `normalized`: 0–100 values for non-neutral available raw metrics;
- `context`: nullable Paavo postal context with vintage/resolution and allocation prohibition;
- `evidence`: actual OSM network-origin node and projected location, origin method and distance-censor interpretation;
- `metrics`: proposed compact adapters. `jj_grn` is mapped pedestrian intersection density; `c15_rec` is LIPAS proximity; `c15_tr` is Föli evening departure rate; `nd_lit` is mapped lighting only where tag coverage is at least 50%. These are provisional source proxies, and their labels must retain that meaning. Other compact fields are null. `s_core` and `s_full` stay null because fewer than half the ten intended core dimensions have accepted implementations.

This is a **new data contract**, not a drop-in generic platform schema. The shared runtime/publisher owner must explicitly adapt it, preserve source-specific labels, context, provenance, missing semantics and confidence, and exclude `vis_n`/composites from the existing 17-metric codebook as needed. Each existing municipality/resolution can be replaced by the corresponding immutable core shard set; do not merge the original null-only backbone as duplicate features. PMTiles packaging belongs to the delivery owner. Do not rename these payloads to the existing platform contract or copy its unacquired-source metadata.

`calibration.json` records **linear 2nd–98th percentile** clipping across the combined selected-city footprint, independently for r8 and r9 so the much larger r9 count does not dominate r8. Each fragment has equal weight, including clipped boundary fragments; this is not population weighting. Direction reversal applies only to lower-is-better proximity metrics. Neutral, missing, empty or zero-variance metrics stay unscored. The Turku-only acceptance slice says `cities: [turku]`; the 20-city edition must list all 20. Never compare their normalized scores as if calibrated on identical populations. Atlas's 5th–95th rule is not used.

## Verification and real outputs

The initial Turku acceptance release is `public/data/livability-core/releases/core-bb3f193ca63fc5256f7f/manifest.json`: **646 r8 + 4,062 r9 = 4,708 fragments**, three shards, **9,424,782 data bytes**, maximum shard **4,698,649 bytes**. Source graph: **314,201 nodes / 679,000 directed edges**. Of **733** active LIPAS records, **714** connect under the conservative connector rule and **19** are withheld. Of the whole regional Föli feed's **3,582** stops, **2,033** connect to the bounded source graph (many withheld stops lie outside this city's domain).

Turku native r9 valid coverage: **936/4,062 grocery distances**, **1,634/4,062 LIPAS distances**, **1,104/4,062 lighting observations** (known-tag denominator), and **3,146/4,062 morning and evening departure rates**. Explicit zero scheduled rates remain zero; no origin remains null. All other city/operator transit is null.

**81 Python tests passed** after the first slice, including nine new workstream tests: source tampering, GTFS date exceptions and >24:00 times, 3D LIPAS points normalized to 2D, directed routing/censoring, projected line clipping, known-tag denominators, unknown-versus-zero lighting, calibration quantiles, neutral and zero-variance handling. Real LIPAS elevation coordinates exposed a mixed 2D/3D connector failure in the first build; the adapter now removes elevation before projected network work, with a regression test. Existing shared helpers were not edited.

### Accepted 20-city core source slice

Immutable manifest: **`public/data/livability-core/releases/core-55c06ba75ee58025e355/manifest.json`**. All **52,853 r8 + 330,167 r9 = 383,020** backbone fragments are present exactly once. The release has **187** data shards, **773,721,711** data bytes and maximum shard **4,700,169** bytes. This is a rich development JSON contract, not a claim of acceptable mobile whole-city transfer; the delivery owner should strip repeated evidence text and package native properties in PMTiles.

All **16,544 active LIPAS records** are retained in raw pages. **15,301** get conservative connectors; **1,218** located records fail the connector rule and **25** records lack usable geometry. These are distinct missing-data conditions, not silently substituted destinations.

| Native resolution | All fragments | Grocery distance | Pharmacy/general-care distance | LIPAS distance | Known lighting observation | Morning/evening departure rate |
|---|---:|---:|---:|---:|---:|---:|
| r8 | 52,853 | 2,438 | 1,263 | 7,240 | 8,476 | 571 / 571 |
| r9 | 330,167 | 15,808 | 8,286 | 41,489 | 31,065 | 3,146 / 3,146 |

Distance counts include only connected destinations within the 15-minute cutoff. Lighting counts use any explicit yes/no tag evidence; compact `nd_lit` further requires ≥50% known-tag coverage. Transit counts are **Turku only**. Low counts in the national buffered footprint are material coverage limitations, not whole-city measured access.

An actual repeat **20-city build succeeded with `socket.socket.connect` patched to throw on every connection attempt**, returned the identical immutable release and left its manifest modification time unchanged. This verifies offline source/cache reuse and no immutable rewrite. The build rechecked all retained source/index/input hashes before cache reuse, then verified every published shard and normalized value.

The initial and final core releases have different calibration cohorts. Retain the Turku slice for single-city acceptance evidence, and use the 20-city release for cross-city normalization.

### Environmental supplement (separate source-resolution contract)

The implementation also acquires the official SYKE **CORINE Land Cover 2024, 25 ha vector** archive (**169,689,453 bytes**) and **EU Environmental Noise Maps 2022** archive (**213,251,659 bytes**), each with exact URL/time/SHA-256/bytes receipts. The official [SYKE catalogue](https://www.syke.fi/en/environmental-data/downloadable-spatial-datasets), [CORINE metadata](https://metatieto.ymparisto.fi/geonetwork/srv/api/records/%7B65682849-C05E-4E7C-9C1C-1C94378BB166%7D), and [CC BY 4.0 terms](https://www.syke.fi/en/environmental-data/use-license-and-responsibilities) were verified before acquisition. CORINE was published **29 September 2026**, describes **2024** cover and is derived from existing mapping and satellite interpretation. Its minimum mapping unit is **25 ha**, minimum width **100 m**; H3 aggregation cannot create finer source detail.

```powershell
.venv/Scripts/python.exe -m pipeline.livability_core.environment fetch
.venv/Scripts/python.exe -m pipeline.livability_core.environment build --cities turku
.venv/Scripts/python.exe -m pipeline.livability_core.environment build --cities all
.venv/Scripts/python.exe -m pipeline.livability_core.environment validate --manifest public/data/livability-core/environment/releases/<environment-id>/manifest.json
.venv/Scripts/python.exe -m pipeline.livability_core.delivery --core-manifest public/data/livability-core/releases/core-55c06ba75ee58025e355/manifest.json --environment-manifest public/data/livability-core/environment/releases/<environment-id>/manifest.json
```

The environmental supplement has contract **`livability-environment-v1`**, versioned city/resolution rows keyed by the exact original `<kunta>:<h3>` ID. It references the same backbone artifacts and adds no duplicate display geometry. Rows expose `corine_coverage_pct`, forest share (311/312/313), artificial-surface share (class 1), water share (class 5), and nature-context share (classes 3/4 plus urban-green 141). A source coverage fraction below 99.5% or above 100.5% fails the percentage estimates to null. Classified absence is a genuine zero. These are **coarse land-cover fractions**, not NDVI, vegetation canopy or guaranteed public nature access; they must not be silently mapped to `nd_grn`.

Noise fields are unioned overlap with reported **≥55 dB Lden contours** and a point's maximum **reported band lower bound** (55/60/65/70/75). Road/rail/aviation overlap is never summed as decibels or duplicate area. **Lden includes evening/night penalties and is not daytime-only noise.** No intersecting contour stays null, because contours do not delimit all surveyed quiet land. These fields must not be substituted for the original `noise_db`/`nd_noi` without a new, explicit metric definition.

Environmental geometry is partitioned into bounded projected pieces, indexed locally and built offline. Tests prove partition area/hole preservation, robust overlay fallback when GEOS rectangle clipping fails, required CORINE coverage and real zero, noise overlap deduplication, and no-contour null behavior. Some official noise rings have orphan-hole orientation warnings and invalid geometry. The index retains exact warning strings and repaired-geometry counts in the manifest's **`source_quality`**; conversion follows the shapefile reader's exterior-ring interpretation and `make_valid`. The results remain provisional, and those repairs need an independent geometry/source audit before production classification. Failed partial indexes are retained and are not reused as complete sources.

The bundle tool validates both component releases and checks exact equality of **all city/resolution/H3 join identities** before writing its own immutable `livability-core-bundle-v1` descriptor. Component manifest URLs, SHA-256 and byte counts are pinned. This descriptor is the integration entry point; it changes no shared pointer. Runtime adaptation, labels, score acceptance and PMTiles delivery remain with the integration/delivery owner.

### Final environmental release and checks

**Integration entry point:** `public/data/livability-core/bundles/core-environment-80e912dd1f7a02d23cca.json`. The bundle validation matched **383,020 exact H3 identities across all 40 city/resolution pairs**. Both component manifest references are checksum/byte-verified, and the descriptor adds explicit environmental units, measured/estimated/derived status, source vintages, coarse source resolution and neutral context semantics. Serve the component trees alongside this descriptor so its relative URLs resolve. No shared `current.json` was changed.

The Turku environmental acceptance slice is `public/data/livability-core/environment/releases/environment-b91e743bd7764148ccb1/manifest.json`: **4,708 rows**, two shards, **1,361,602 bytes**, maximum shard **1,172,911 bytes**. CORINE fully supports all 4,708 fragments; reported noise contours intersect **1,562**, and **739** representative points fall inside a reported noise band.

The accepted 20-city supplement is **`public/data/livability-core/environment/releases/environment-b33f54aa3d605301c5be/manifest.json`**: **383,020 rows**, **56 shards**, **110,412,455 bytes**, maximum shard **4,040,135 bytes**. **382,991** fragments have sufficient CORINE source coverage; **29** (one in Joensuu and 28 in Lappeenranta) fail the coverage gate and retain null fractions. Reported noise contours overlap **27,328** fragments; **13,678** fragment representative points have a reported band lower bound. These are exposure-evidence counts, not surveyed quiet/noisy population counts. Six invalid source geometries were repaired; seven ring-conversion warnings are preserved in `source_quality`.

Environmental source SHA-256:

- CORINE: `518a90b440fef652cd0b0a61aac7f1af5c77a782ffbc07dde75f3292d15a320e`
- Noise: `ef1b2b10a496cc893315eb12e5502d64157c55e8a9de8b9361fe0cc7ae3afee2`

The actual all-city environmental build was repeated with **all socket connections forbidden**, validated the existing source index and all output shards, returned the same release, and left its manifest modification time unchanged. The full shared Python suite passed **103 tests** at final verification, including **17 workstream tests**. The suite includes concurrently added Atlas tests; that count is a shared-workspace observation, not a claim that this workstream authored all tests. `compileall` passed for the new module tree. No TypeScript/runtime/host files were changed by this workstream, so runtime/build validation belongs to the owner adapting this new contract.

Concrete final commands:

```powershell
.venv/Scripts/python.exe -m pipeline.livability_core build --cities all
.venv/Scripts/python.exe -m pipeline.livability_core.environment fetch
.venv/Scripts/python.exe -m pipeline.livability_core.environment build --cities all
.venv/Scripts/python.exe -m pipeline.livability_core.delivery --core-manifest public/data/livability-core/releases/core-55c06ba75ee58025e355/manifest.json --environment-manifest public/data/livability-core/environment/releases/environment-b33f54aa3d605301c5be/manifest.json
.venv/Scripts/python.exe -m unittest discover -s tests -p 'test_*.py' -q
.venv/Scripts/python.exe -m compileall -q pipeline/livability_core
```

Core and environmental per-city metadata, source receipts, calibration and all shards are versioned/pinned. Remaining acquisition/acceptance: other operators' authenticated transit feeds; PTV v12 and complete school/daycare/public-service semantics; geocoded establishment-level PRH/TOL data; finer summer vegetation/NDVI, actual walkable public forest/shoreline entrances and daytime-only noise semantics; independent OSM/source/route and repaired-noise-geometry audits; accepted weighting/composite model; street imagery/VLM and genuine selected nighttime scenes. Until those gates pass, missing dimensions and full scores stay null. Shared release publication, PMTiles conversion, mobile budgets and host rollout remain outside this file ownership.
