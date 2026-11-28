# Finnish Amenity Atlas — coding-agent implementation plan

## Current execution plan · 24 November 2026

**Final follow-on review:** `candidate-noise-20261124.json` now selects **`platform-vector-6aef9b80f37acf8bc868`**, adding separate national-method road/rail day/night noise to all **383,020 exact H3 identities**. The completed source-supported scope measures **514,923,759 active / 655,645,264 retained Brotli-package bytes**, including complete original 0.7.0 rollback; conservative activation peak is **655,645,453**. The 500 MB aspiration is exceeded by 14.9 MB and the under-1 GB fallback holds. The final package is **`production-885fd20d638c30975fc85f29`**. A pinned build-only lossless gzip fallback keeps Kuopio at **14,701,089 bytes**, with exact geometry/observations and the existing 15 MB archive gate intact. All **185 Python / 103 JavaScript tests**, TypeScript, all **36,424 tiles**, and **89-request Brotli/native-range preflight** pass. Both earlier review candidates and every original pointer/edition remain intact; nothing was uploaded or activated. [Final source, bytes, commands and unresolved gates](docs/workstreams/data-followons-2026-11-24.md).

The bounded follow-up source studies also completed: national daycare coordinates remain unavailable under a verified reusable source contract; a 31-point nature/shoreline catalogue has no accepted route distances. Fine nighttime illumination, an explicit local/free semantic street backend and capture/quality gates, national population and field/entrance acceptance, Amenity place consolidation and calibrated complete scores remain open. Unavailable measurements stay null. `map.data=noise` opens the final local preview; `map.data=review` preserves the earlier 511.4 MB review.

**Latest completed local data increment:** `public/data/platform-live/candidate-data-20261124.json` selects **`platform-vector-70460e2f6446b12264db`**, with matched Tuesday transit for **all 20 cities / 383,020 exact H3 IDs**, source-scoped official schools/daycare/public services, six-city **10 m summer NDVI and distinct night/day noise**, and a compatible **3,018-postal Atlas spatial sidecar**. Complete scores remain unavailable. Original `candidate-next.json` / `platform-vector-6e2e4619313b4ed8ce27`, current pointers, source archives, caches, immutable editions and isolated Kotihiiri integration remain intact.

The new Brotli-only review package is **`production-5e57533068328badb800c3e4`**: **511,443,429 active / 652,164,934 retained bytes**, including the **complete original 0.7.0 rollback graph**, or **652,165,123** at conservative activation peak. The measured active addition is **21,204,903 bytes**. This exceeds the aspirational 500 MB goal by 11.4 MB and meets the under-1 GB fallback. Replace the landed transit/services/environment/Atlas portions of earlier broad estimates with these measured figures; remaining semantic street and fine nighttime outputs are still unmeasured. Keep encoded and decoded pins distinct and all native PMTiles ranges unchanged. No publication or upload occurred.

Three user-authorized **GPT-6.2 Sol** subagents supplied the independent data work; the primary agent completed integration and remaining audits/checks. **164 Python / 103 JavaScript tests**, TypeScript, isolated build, all **36,424 tiles / 383,020 H3 IDs**, and the Brotli real-loader preflight pass. Loopback preflight covers **88 requests / 5,931,921 bytes** and native ranges for all **40 active/rollback archives**. It does not replace production HTTPS/CDN/client/device/account acceptance.

Street discovery now has **22 real metadata records and four transient technical image checks**, with **zero accepted selected/semantically analyzed road photos** and no retained photos/thumbnails. A local/free semantic adapter, verified capture time and quality gates remain necessary. Independent HSY population, Digiroad/entrance and official Amenity candidate checks exist, while national allocation, field acceptance and complete scoring remain open. See [the current implementation, measured budgets, exact commands and remaining gates](docs/workstreams/data-increments-2026-11-24.md), [official services](docs/workstreams/service-enrichment.md), [environment](docs/workstreams/environment-enrichment.md), [transit](docs/workstreams/transit-expansion.md), [Atlas](docs/workstreams/atlas-extended.md) and [street discovery](docs/workstreams/street-vision.md).

The earlier allocation and handoff figures below describe the preserved 0.7.0 baseline. The new named candidate is review-only; no current/default pointer or public activation was changed.

The current product is **one** Kotihiiri map for Amenity Access, Neighborhood Atlas and Livability, in professional/playful presentations and FI/SV/EN. The historical amenity-only assumptions below are retained for methodological context; [STATUS.md](docs/STATUS.md), [PLATFORM-WORKSTREAMS.md](docs/PLATFORM-WORKSTREAMS.md) and the following user-directed constraints govern current implementation.

- **Analysis-only street imagery:** target four distinct well-chosen photos per 100 m of de-duplicated road corridor (40/km), before H3 aggregation. Prefer spatial spread, useful street views, quality, recent leaf-on captures and distinct image/panorama identities. Retain derived observations, source IDs/links/attribution, method versions and actual coverage/confidence. Image bytes are transient; no hosted thumbnails or permanent image archive. Do not fabricate coverage when fewer suitable photos exist. The six enriched cities remain the initial scope.
- **Compact delivery target:** work toward under **500 MB active** and keep an under **1 GB fallback** for the planned scope. Measure the release and retained union before committing either target, including content-encoded object bytes, manifests, indexes, source provenance and future derived data. The versioned 4 GB active / 5 GB retained / 8 GB whole-account checks still govern the unchanged 0.7.0 handoff. Whole-account accounting includes site data, other buckets and staging peaks. Source caches, imagery, build spools and long-term backups stay outside hosted R2.
- **Model for compact delivery:** GPT-6.2 Sol, including any separately authorized delegation. The completed 0.7.0 workstreams below retain their original model labels for the handoff record.
- **Release boundary:** preserve current/candidate pointers and immutable editions during work. Existing isolated host integration may be checked locally through the integration owner; no push, remote deployment, bucket/domain configuration, credential change or public activation occurs as part of these implementation workstreams.

| Workstream | Current owner/model | Concrete increment | Acceptance |
|---|---|---|---|
| Production packaging | `production_packaging` · GPT-6.1 Sol | Reachability-based upload inventory, storage preflight and safe publication order; preserve existing URLs, native PMTiles ranges and optional bounded rollback | Real selected graph verified; excluded data rejected; decoded/stored bytes explicit; 4/5/8 GB checks; cloud-account inputs distinguished from local measurements |
| Road-image analysis | `road_vision` · GPT-6.1 Sol | Real EPSG:3067 road plan, deterministic metadata selection and transient-byte analysis/result cache | Real retained-network slice, four/100 m target with gaps and provenance, no retained binaries, cleanup and missing-value tests; plan coverage never labelled analyzed imagery |
| Transit expansion | `transit_expansion` · GPT-6.1 Sol | Official HSL GTFS discovery/acquisition and standalone derived supplement for Helsinki/Espoo/Vantaa | Valid feed/service dates, directed 400 m walk, unique boardable trips and AM/PM periods, exact H3 IDs, null/zero/censor semantics, reproducible offline output |
| Shared integration | Primary agent | Bounded recovery for transient tile fetches, shared plan/contracts and final integration checks | Retries bounded and abortable; integrity failures fail closed; one map preserved; ready supplements integrated only through explicit contracts |

Implementation order: (1) execute these independent increments; (2) review source/output contracts and storage together; (3) integrate accepted derived supplements into a new immutable candidate; (4) verify full pipeline/runtime/package and relevant host/device/accessibility checks; (5) inventory real account usage and finish production origin/cache/CORS/ranges and source/model acceptance before activation. Independent field/route audits, wider transit/service coverage, daytime/nighttime raster enrichment, compatible Atlas housing/planning joins and calibrated complete scores remain subsequent gates.

Baseline for this round: module **0.6.2**, 82 JavaScript tests and seven host tests previously passed; current selected data **3.095 GB**, retained map union **3.115 GB**. Real national Atlas, 20-city core/environmental H3/PMTiles and provisional 100-municipality amenity data exist. Full livability composites and street-image analyses remain unavailable. New results must be recorded with their own actual test/build/coverage evidence.

**Implemented handoff:** module **0.7.0** and named review pointer `platform-live/candidate-next.json` (`platform-vector-6e2e4619313b4ed8ce27`) now include genuine HSL observations for Helsinki/Espoo/Vantaa on 13,098 exact H3 identities. HSL's Saturday 2026-11-21 snapshot stays distinct from Föli's Friday baseline. Staging rejects stale/mismatched indexes, all 20 archives decode to the full 383,020 H3 identities, and complete scores stay unavailable. The production inventory measures **3.104 GB active / 3.123 GB retained**, with no image payloads or source caches. The six-city road plan covers **33,550.834 km** of eligible mapped corridors and **1,342,034** target photos; proportional tail allocation maintains the citywide 40/km target. These are planning targets: **zero real images have been selected or analyzed**. The versioned analysis CLI supports bounded resumable batches with transient bytes only. See the three workstream reports for source pins, counts and reproducible commands.

### Available features and data at this handoff

| Area | Implemented and retained | Remaining work |
|---|---|---|
| Shared map | One canvas; Amenity Access, Neighborhood Atlas and Livability; professional/playful views; FI/SV/EN; search, shareable camera/selection, source evidence and text alternatives | Physical-device/GPU and comprehensive accessibility acceptance; production origin/cache/CORS/ranges |
| Amenity access | Provisional directed walking results for 100 frozen-cohort municipalities; six categories, 250 m cells, lazy facility evidence, OSM/library inputs, population context and withheld border results | Independent entrance/route/source audits, broader official services and accepted population allocation |
| Neighborhood Atlas | 3,018 postal areas, 308 municipalities, 11 baseline indicators; optional 104-field Paavo codebook/details, retained history, hierarchy, similarity/comparison, downloads and browser-local notes/favorites | Compatible housing/planning/environment/service joins; demographic context remains neutral |
| Livability backbone and context | 383,020 native r8/r9 H3 fragments across 20 cities; 20 PMTiles archives; mapped walking-network/tag coverage, grocery/health/recreation/LIPAS distances, water proximity, CORINE land cover and modelled 2022 Lden evidence | Schools/daycare and wider services, public-nature access, finer vegetation, daytime/nighttime observations and calibration |
| Scheduled transit | Föli Friday baseline plus HSL Saturday supplement for Helsinki/Espoo/Vantaa; directed walking access and distinct scheduled morning/evening departures | Remaining operators and matched representative service days; these snapshots do not establish comparable service quality |
| Street vision | Six-city road plan, quality/provenance-aware metadata selector, bounded resumable transient analysis CLI and validated derived-result cache | Verified provider metadata/access, supplied analysis backend, real observations and compact publication; zero real photos analyzed |
| Delivery | Versioned/hash-pinned data, verified upload inventory, strict native ranges, bounded fetch retry, module 0.7.0 and isolated host review patch | Actual cloud-account/storage/operation inventory and final release acceptance; no public activation |

### Compact delivery sequence

1. **Host the byte-preserving Brotli package only.** Local package `production-1140121b723cc702f6b11293` uses **490,238,526 active / 494,110,709 retained bytes**, including the compressed rollback data. Keep the full identity release and original sources local. Use one hosted data namespace from staging through rollout. Run `npm.cmd run production:package -- --candidate data/platform-live/candidate-next.json --encoding br` to reproduce the package. Separate stored and decoded pins preserve existing data and the 20 native PMTiles archives. Local actual-loader and isolated-host browser checks pass. Verify HTTPS, supported clients, cache/CORS, exact byte ranges and account inventory before seeking public rollout authorization. See [production packaging](docs/workstreams/production-packaging.md).
2. Keep the hybrid as a follow-on option if future enrichment needs additional headroom or startup needs lower transfer. The prototype measured **354,834,703 active / 378,700,320 retained with previous platform/pilot** with lossless visible WebP, compact lookup, lazy exact geometry and full evidence. It still needs integration of the one-map entry point and a version-aware manifest that allows vector-only domains. The proposed union with a complete Brotli rollback is **626.8 MB** when identical objects are shared.
3. For any later runtime change, verify all six categories, municipality/place/postal search, both presentations, FI/SV/EN, legends, exact hit testing, local favorites/notes, context, Atlas history/detail/comparison/downloads, H3 evidence and null/zero handling. Preserve keyboard and no-WebGL navigation and lazy source evidence. Measure the full host path, map start, deep-link/first-click data, mobile CPU and cache usage.
4. Connect a verified imagery metadata source and analysis backend. Measure a representative batch of real, derived results and provenance, including manifests and indexes, before fixing the street budget. Keep four suitable photos per 100 m as the offline sampling target, preserve gaps and capture/source/method metadata, and publish no image binaries. Then acquire remaining transit/public-service inputs and comparable days, finer daytime and accepted nighttime observations, and compatible Atlas housing/planning joins. Audit sources, entrances and routes before calibrating complete scores.

**Product decisions still open:** whether individual street-derived observations must be publicly inspectable or whether source-linked aggregates and an offline observation archive suffice, how long to retain an online rollback, and what to prioritize if measured new layers exceed the sub-500 MB budget. The measured lower-retention options drop information for modest savings, so full evidence and exact geometry remain the proposed defaults. No replacement has been activated. See [the benchmark comparison](docs/workstreams/compact-map-delivery.md) for receipts, projections and the review instructions.

Prepared 18 November 2026. Research and source availability checked on that date.

**Execution and integration update — 19 November 2026:** the eventual host is **https://kotihiiri.eu**, whose repository is **https://github.com/Savvyboi/kotihiiri**. The map is being built independently in `C:\Users\savva\Documents\amenity-map`. **Do not modify the Kotihiiri website or its repository from this project. A different coding agent owns integration.** References below to host inspection, mounting, host styling, deployment, and actual-host acceptance belong to that integration agent. This map project supplies the framework-neutral module, data pipeline, versioned artifacts, documentation, and integration test examples. These constraints supersede the original single-agent integration assumptions.

Population-method update: housing quantity/type, building size, OSM building tags, and Ryhti open attributes are now explicit inputs to the preferred allocation method in §9.2. Their completeness must be checked before using them to refine density estimates.

**Goal:** add an embeddable, engaging map to an existing website showing where everyday amenities are plentiful or difficult to reach across Finland’s 100 largest municipalities. Show low-density countryside and natural areas in their own contextual categories.

**Recommended implementation:** a versioned geospatial batch pipeline feeding a lightweight MapLibre map, with precomputed walking accessibility, static vector tiles, and small detail files. Develop the map as a separate, framework-neutral TypeScript module with a standalone local preview; the integration agent adapts it to the existing Kotihiiri framework. Start with open national data and a five-municipality pilot, then process all 100.

This document specifies a proposed product and methodology, not an already implemented or scientifically validated index. Numerical weights, cutoffs, performance budgets, and effort estimates below are engineering starting points to test in the pilot. Dataset facts are linked to primary sources in §23. The host is now known, but its repository has not been inspected or modified by the map-building agent. Host-specific facts must come from the integration agent rather than assumptions about Kotihiiri's stack.

## 0. Ownership, handoff, and implementation status

### 0.1 Two-agent responsibility boundary

| Work | Map-building project (this workspace) | Kotihiiri integration agent |
|---|---|---|
| Repository changes | This workspace only; no writes, branches, commits, pushes, workflows or deployments in the Kotihiiri repository | Inspect and edit `Savvyboi/kotihiiri` under its own instructions |
| UI | Framework-neutral `createAmenityAtlas` module, scoped styles, Finnish/Swedish/English strings, local preview, text alternative | Page/route, navigation, lazy loading, host typography/tokens, locale adapter, mount/unmount wiring |
| URL state | Supply serialisation helpers and selection callbacks; namespace `amenity.*` | Own browser history, existing query/hash, initial state, share URLs and navigation |
| Data | Acquisition, methods, quality gates, immutable release artifacts, schemas, attribution | Choose approved asset origin, configure base URL, CDN/CORS/cache/range support and CSP |
| Release | Build and validate deliverables; document schema changes and evidence gaps | Integrate a pinned compatible version, exercise actual-host tests, deploy and roll back the host |
| Acceptance | Standalone checks and data/model evidence | Actual Kotihiiri mobile/accessibility/performance, routing, privacy and deployment checks |

The map project may proceed with local fixtures and public data without waiting for host decisions. Missing host details remain documented assumptions; they are not permission to change the host. Production publication and actual-host acceptance remain separate from local map completion. Do not spawn or contact another agent merely because this plan mentions the integration role; the user's separate agent will perform it.

The integration handoff is [docs/INTEGRATION.md](docs/INTEGRATION.md). It defines imports, peer/runtime requirements, worker setup, mount/destroy, URL ownership, data paths and remaining production gates. The integration agent should report framework/bundler, desired route/base path, locale mechanism, asset origin, CSP constraints and existing MapLibre usage through the handoff process. The map builder should version incompatible contract changes rather than making undocumented host assumptions.

### 0.2 Initial foundation

Implemented locally on 19 November 2026:

- A TypeScript/MapLibre module and standalone Vite preview, with FI/SV/EN controls, municipality search, category controls, selected-area evidence and an equivalent list.
- A live StatFin adapter discovers annual dimensions and selects exactly 100 municipalities. The checked snapshot uses population at **31 December 2025** and boundaries at **1 January 2026**; FI/SV/EN municipality labels are retained.
- A WFS adapter discovers matching official 1:1,000,000 municipality outlines for **display only**. These do not satisfy the detailed analysis-boundary requirement in §4.
- A paginated Kirjastot.fi adapter retrieves **68 source-listed library records** in Turku, Raisio, Helsinki, Rovaniemi and Tornio. Current operation/public access remain unverified. Closed or stale records may occur; no eligibility or access claims are made from this preview.
- A separate, explicitly fictional 48-cell / nine-place walking fixture exercises exact directed routing, the configured six-category scoring model, oasis-anchor eligibility, a bridge, cross-boundary destinations, distinct physical-place counting, land context and limited-input withholding.
- Versioned development manifests, content-addressed immutable release directories, artifact checksums and a local atomic pointer. The browser resolves one release and validates all its artifacts. These are development artifacts, not accepted production datasets.

This foundation established WP0 and partial WP1/WP2 inputs. The subsequent real heatmap below extends it. Neither increment satisfies the national/host publication gates; the schema still rejects production releases pending a production contract and its checks.

### 0.3 Real neighbourhood heatmap pilot

**Presentation update:** the user requested stronger desert/oasis contrast and an Age of Empires-inspired feel. Module 0.2.1 uses sandy low-access colours, emerald high-access colours, original settlement icons, a compass, and parchment/bronze controls. This is an access-score metaphor, not a new land-cover classification. The terrain restyle preserved all 40 analytical artifact hashes; scoring, thresholds and candidate eligibility are unchanged. Shared presentation settings are in `src/map-theme.json` and can be rebuilt from existing outputs with `npm.cmd run heatmap:style`.

The user confirmed the intended visual: a neighbourhood-level heat surface of amenity deserts/oases. Module **0.2.0** now supplies a real, explicitly provisional **Turku–Raisio** walking-access pilot, with heat/category layers, an exact-cell view, nearby OSM neighbourhood labels, source-linked selected-area evidence, candidate-oasis markers and a text alternative.

- A bounded retained OSM snapshot supplies actual pedestrian topology, amenities, current municipal relation boundaries and coast/water geometry. Access is calculated in EPSG:3067 at 80 m/min over directed edges, not by blurring amenity dots.
- The pilot has 4,560 sampled 250 m analytical cells / 4,615 clipped display fragments. Up to four public-network origins yield medians and ranges; this is not a guarantee of every front door's walking time.
- Public-library supplementation uses a complete national query (744 located branches), filtered by a geographic halo after acquisition. Municipal boundaries do not clip destinations. Community spaces need explicit public-access evidence or the public-library baseline; student/common rooms do not automatically qualify.
- Official 1 km population cells verify grid alignment and provide parent-grid context. No 250 m resident allocation is performed. Coast/water masking and OSM residential evidence are implemented; national CORINE and housing-based allocation remain pending.
- Candidate anchors are grouped through mutual walking links of at most 400 m, with a marker at a real high-scoring anchor. No accepted oasis or 60-minute hub-reach claim is made.
- Seven raster surfaces are visual renderings of analytical cells. Exact cell values and explanations remain separate. SHA-256-checked 5 km detail blocks load on demand, while the browser pins one immutable release.

All scores are **provisional mapped access**. PTV/LIPAS, independent route/entrance/coverage audits, detailed official analysis boundaries, production PMTiles/regional loading, national scaling, population allocation and production fallback/refresh remain outstanding. This development pilot uses a bounded cached Overpass acquisition; nationwide implementation must use the planned regional/national PBF workflow. Other cohort municipalities are explicitly not mapped yet. The separate integration agent still owns every Kotihiiri change and actual-host acceptance. See [docs/STATUS.md](docs/STATUS.md), [docs/INTEGRATION.md](docs/INTEGRATION.md) and the release quality report for the exact readiness boundary.

### 0.4 Regional expansion implementation · 19 November 2026

**Numerical real-data expansion is complete for all 100 selected municipalities:** 852,379 display fragments, including 6,938 withheld. All 100 use the regional PBF method, with a new combined Turku–Raisio edition and the original pilot preserved separately. All 53 unit tests and the build pass; 7,444 shared-cell comparisons show zero score difference. These results do not satisfy independent audits, production PMTiles/performance, public-release gates or actual Kotihiiri acceptance.

Module **0.3.0** adds a pinned regional catalogue and selected-municipality loading, while preserving the original terrain pilot and its analytical artifacts. The frozen edition still has exactly 100 selected municipalities with population 2025-12-31 / statistical boundary reference 2026-01-01. [docs/COVERAGE.md](docs/COVERAGE.md) records the audited catalogue and exact per-municipality completion/withholding counts; do not infer national/public readiness from build completion.

The expansion now acquires one retained Geofabrik Finland PBF (source replication 2026-11-18T21:21:02Z), uses a reusable SQLite/RTree index and complete coastal-land polygons, and processes municipalities with 3.6 km halos and recipe/source-keyed checkpoints. The successful national index contains 3,621,405 ways and 309 assembled municipal boundaries and took 524.31 s. Source dates/hashes, download states, malformed-area recovery and resource evidence are in [docs/NATIONAL-EXPANSION.md](docs/NATIONAL-EXPANSION.md).

The library audit found two academic libraries mislabelled main_library in the earlier 744-located-record subset. Complete unfiltered directory acquisition now retains 1,031 unique records, followed by an explicit general-branch eligibility rule yielding 742 located candidates. Other branch types remain retained but unqualified for general community scoring pending access/audience review. Academic exclusions and canonical source-ID ordering are versioned in `config/library-eligibility.v1.json`. The preserved Turku–Raisio pilot contains neither excluded academic point; its analytical hashes are unchanged. Source acquisition completeness is separate from real-world completeness and eligibility approval.

Regional processing handles inland lake islands, stable samples on long rural directed edges, full-grid origins across domestic borders and conservative null scores near international/extract boundaries. Complete national public-library acquisition precedes geographic filtering. Six category weights and physical-place rules are retained; PTV/LIPAS remain explicit gaps. Official 1 km population remains parent context only.

Development delivery uses bounded regional GeoJSON/PNG collection shards, lazy 5 km evidence and a paged accessible list. Every artifact retains the 5 MB protection and SHA-256 checks. This is an implemented intermediate architecture; production PMTiles, zoom aggregation, mobile budgets, independent source/route audits, detailed official boundaries, CORINE, population allocation, automatic fallback and publication gates remain required. Actual Kotihiiri integration and host acceptance still belong entirely to the separate integration agent. See the updated handoff/runbook and `npm.cmd run package:integration` for a pinned local transfer.

## 1. Product decisions and scope

### 1.1 What the map should answer

1. What kinds of amenities can someone reach on foot from this area?
2. Which important categories are missing or far away?
3. Where are the nearest mixed amenity hubs, or “oases”?
4. Where do many residents live with poor access?
5. Which large areas are mainly countryside, forest, farmland, water, or non-residential land?
6. How reliable and current is the underlying information?

“Amenity oasis” works well; the plural is **amenity oases**. Use it in the interface alongside the plain-language description “many everyday amenities nearby.” “The Wilds” can be an optional playful label for natural areas. Farmland should be “Countryside,” rather than suggesting cultivated land is wilderness.

### 1.2 Fixed starting decisions

| Decision | Default |
|---|---|
| Municipality coverage | Exactly 100 municipalities, ranked by latest available complete annual resident population; include Åland municipalities if they qualify |
| First release reference | Discover latest year at build time; current official table and open grid include 2025 |
| Comparison scale | One national scoring scale and category definition across all municipalities |
| Travel mode | Typical walking, 80 metres/minute, equivalent to 4.8 km/h |
| Accessibility grid | 250 m squares in EPSG:3067; multiple sample origins where necessary |
| Open population data | Official 1 km grid, with its resolution retained in data contracts and UI |
| Category reach | Distances evaluated to 30 minutes; prominently show categories within 15 minutes |
| Oasis reach | Shortest walking time to a qualifying hub, searched to 60 minutes |
| Default map | Amenity access with contextual land categories; population-need and oasis-reach views available |
| Frontend | Independent TypeScript/MapLibre module; the integration agent uses the host stack to embed it; PMTiles is the production delivery target |
| Backend at viewing time | None required for initial release |
| Languages | Map exposes FI/SV/EN locale controls; integration agent connects the existing host language selection |
| Update cycle | Monthly amenity/network releases; annual population, municipality selection, and boundary refresh |
| Accounts and personal data | No user accounts; optional geolocation only after a user action |

Do not silently change to the latest monthly population estimate: that would mix reference dates and make the top-100 membership unstable. Freeze the selected cohort for each annual edition. Record the boundary vintage separately from the population date.

### 1.3 Required launch features

- All 100 municipalities searchable by official names, Finnish/Swedish alternatives, and common diacritic-free forms.
- Access colours, oasis markers, population-context information, and distinct natural/countryside/water/non-residential/unknown states.
- A selected-cell panel explaining the score with actual nearby facilities and travel times.
- Category-specific views: groceries, everyday errands, health basics, community spaces, food/drink, and recreation.
- A municipality summary with coverage and uncertainty, rather than a single unexplained league table.
- Permalinks retaining municipality, location, selected cell, language, and view.
- Visible attribution, method explanation, source dates, and a way to report missing or incorrect information.
- Usable mobile layout and an accessible text/list alternative.
- Failure handling that preserves the last successful published dataset.

### 1.4 Defer until after a validated launch

Public-transport and cycling scores; live opening-hours scores; wheelchair routing; business ratings; user accounts; free-form public submissions; historical change claims; arbitrary user weights; new-service simulations; automated recommendations about where people should move.

The first map describes **mapped physical access**, not affordability, service capacity, personal eligibility, quality, safety, or happiness. A clinic being near a home does not mean appointments are available. A café does not replace a free community space.

## 2. Measurement design: keep three quantities visible

Do not collapse amenity access, density, and hub proximity into an opaque weighted average. All three matter, but they answer different questions:

| Quantity | Meaning | Product use |
|---|---|---|
| Access score `A`, 0–100 | How close and varied the mapped amenity offer is | Main colour scale and basic access bands |
| Oasis travel time `T_hub` | Walking time to a qualifying mixed amenity cluster | Oasis-reach view, selected-cell detail, and “isolated” modifier for poor-access areas |
| Resident need `N` | Estimated residents exposed to low access, or resident density in such areas | Population-need view and municipal summaries |

Population affects context and the scale of need. It must not reduce a neighbourhood’s access score merely because more people live there. A per-capita count of shops is also not a capacity measure: one large supermarket and a small kiosk cannot be assumed to serve the same number of people.

Compute in this order: amenities and walking times → access score → qualifying oases → distance to oases. Then combine with population and land context for map labels and summaries. This avoids circularly defining an oasis using distance to an oasis.

## 3. Data sources and acquisition

### 3.1 National source inventory

| Need | Recommended source and access | Licence/access position | Use and limitation |
|---|---|---|---|
| Population ranking | Statistics Finland StatFin table **11ra**, PxWeb JSON API [S1] | Open data, CC BY 4.0 [S4] | Use municipal resident counts for the latest complete annual year; query current metadata before selecting variables |
| Population distribution | Statistics Finland **Population grid data 1 km × 1 km**, WFS or OGC API Features [S2] | Open data, CC BY 4.0 | Official resident totals per source grid; only inhabited grids are included |
| Building attributes for population allocation | Syke **Ryhti completed-building open data**, national CSV/JSON packages or OGC Features [S21] | CC BY 4.0 for open content | Documented dwelling counts, area/storeys, purpose and status; check actual field coverage and dates before weighting |
| Building footprints and housing detail | Same OSM Finland PBF, retaining building tags [S22] | ODbL | Residential types, footprints, mapped storeys and dwelling counts; usable fallback/supplement, with local completeness checks |
| Detailed population upgrade | Statistics Finland **Grid Database**, 250 m option [S3] | Paid product, with its own agreement | Optional later improvement; a purchase does not automatically grant public redistribution rights |
| Municipal boundaries | National Land Survey **Division into administrative areas, vector**, preferably 1:10,000 analysis geometry [S5] | CC BY 4.0, with source and delivery-date attribution | Official codes and Finnish/Swedish names; includes water, so it is not a land mask |
| Boundary fallback | Statistics Finland municipal statistical areas [S6] | Open data | Useful where its regional vintage matches the chosen statistics; check the year rather than assuming the current-year layer exists |
| Shops, restaurants, cafés, many other POIs | OSM Finland PBF from Geofabrik [S7] | ODbL; attribution and database obligations apply [S14] | Broad national baseline; completeness varies geographically and by category |
| Walkable roads and paths | Same OSM snapshot | ODbL | Reproducible pedestrian graph; not evidence that every missing path is impassable |
| Public service locations | Suomi.fi Finnish Service Catalogue / PTV **API v12** [S8] | CC0 content; integration-specific API key required | Fetch physical service channels and their service links; public-service catalogue, not a complete business directory |
| Libraries | Kirjastot.fi library directory API v3 [S9] | CC BY 4.0 attribution requirements | National specialist supplement; distinguish public libraries, restricted libraries, departments, and mobile libraries |
| Sport and recreation | LIPAS API v2 [S10] | CC BY 4.0 | Specialist supplement; operational status and facility type matter; a ski route is not a permanently accessible indoor sports venue |
| Natural areas, farmland, water, built-up context | Syke national **CORINE Land Cover 2024, 20 m raster** [S11] | Obtain applicable open licence and attribution from dataset metadata | Preferred national land-context baseline; catalogue lists a September 2026 release; class semantics must be mapped explicitly |
| Optional detailed land context | Syke 2 m land cover 2022; NLS topographic buildings and water [S11, S13] | Source-specific open terms; retain exact provenance | Use cropped areas where finer masking is useful; do not download the much larger 2 m dataset merely to make the MVP function |
| Urban/rural context | Syke urban–rural classification [S12] | Open dataset; verify metadata | Optional descriptive overlay. Verified classification is based on 2018 conditions, despite newer web-page update dates |

**Important distinctions:** the free 250 m statistical grid is geometry, not free 250 m population counts. The paid Grid Database and the open 1 km population product are different products. WMS provides rendered pictures; use WFS, OGC Features, or downloaded files for calculations.

Do not make Google Places, commercial business listings, review sites, or scraping a launch dependency. Their storage/redistribution terms and costs would change the architecture. Additional city feeds can improve coverage later through the same adapter interface.

### 3.2 Concrete connector starting points

**StatFin population ranking**

Working metadata URL checked during this research:

`https://pxdata.stat.fi/PxWeb/api/v1/en/StatFin/vaerak/11ra.px`

Use GET for metadata and POST to the same URL for data. Request `json-stat2`, decode dimensions explicitly, and select municipal codes only. At the research date, relevant metadata uses:

- Area variable: `alue_23_20260101`; municipal values have the form `KU091`.
- Information variable: `contentscode`; population value `vaerak-vaesto`.
- Year variable: `timeperiod_y`; latest annual value `2025`.

These are **observed current values, not permanent schema assumptions**. The adapter must discover and validate codes from metadata, store the metadata snapshot, and fail clearly on an unrecognised structure. Never guess that an aggregate such as a region is a municipality. Sort by population descending, then official municipal code ascending for a deterministic tie break. Retain leading zeros when normalising `KU091` to `091`.

Use the table’s stated regional division, currently 1 January 2026, when choosing analysis boundaries. Preserve both `population_reference_date=2025-12-31` and `boundary_reference_date=2026-01-01`.

**Population grid**

- WFS base: `https://geo.stat.fi/geoserver/vaestoruutu/wfs`
- OGC Features base: `https://geo.stat.fi/inspire/ogc/api/pd`

Discover layers with `GetCapabilities` or collections. Inspect schema with `DescribeFeatureType` or collection metadata. Select the wanted year explicitly; avoid guessing a layer name. Read all pages, record expected/received counts, and deduplicate by official grid ID. The source description includes total population and broad age groups; use total population for v1 and preserve suppression/null values in any later age views. A documented complete national snapshot is required before interpreting an absent source grid as uninhabited.

**PTV v12**

- Production docs: `https://docs.palvelutietovaranto.suomi.fi/api-documentation/v12/`
- Production gateway: `https://api-gw.palvelutietovaranto.suomi.fi`
- Header: `x-api-key`, supplied by the batch job’s secret configuration.

The final v12 search API was announced on **10 November 2026**. Version 11 is scheduled to leave service in April 2027. Implement new work against v12 and store its OpenAPI specification with adapter fixtures. Discover exact physical-location endpoints and pagination from that specification; do not copy v11 resource names into v12. No production v12 API call was executed for this plan because no key was supplied.

The organisation obtains and owns its integration key. The current key guide describes one-year validity: record expiry and renewal ownership. Keep keys out of browser bundles, URLs, screenshots, and logs. If the key is not available during development, continue with checked-in synthetic fixtures, OSM, libraries, and LIPAS. Mark public-service coverage as limited; do not remove its category or renormalise weights to make scores look complete.

Fetch published **physical** channels with usable visiting coordinates. A service with a telephone, email, web page, postal address, or an administrative area is not automatically a visitable amenity. One building/channel serving many service descriptions should not become many independent places. Wellbeing services counties and other organisations can operate across municipal boundaries: query nationally or by geometry, not just the municipality’s own organisation ID.

**Kirjastot.fi**

Use `https://api.kirjastot.fi/v3/library?format=json&limit=50&skip=0` as a documented-format starting request. Increment `skip` until pagination is complete and validate response totals. The directory contains public and special libraries and mobile units. Include public permanent branches in the general index; treat mobile-library stops as schedule-dependent extras, not permanently open fixed branches. Do not ingest staff/person records.

**LIPAS**

Start with the official repository’s v2 documentation and live Swagger at `https://api.lipas.fi/`. Use the documented `/v2/sports-sites` and `/v2/sports-site-categories` resources, current status filters, and actual pagination contract. Geometry may be points, lines, or areas. Convert routes and large facilities to usable access locations, not arbitrary centroids. Snapshot facility-type mappings and exclude permanently out-of-service features.

**OSM**

Primary extract: `https://download.geofabrik.de/europe/finland-latest.osm.pbf`. Retain the data timestamp, file hash, and extract extent. Parse PBF tags directly; convenient SHP exports may omit tags needed for access restrictions, lifecycle status, and deduplication. Use pyosmium/osmium processing, not repeated public Overpass queries across 100 municipalities.

**Residential-building inputs**

Ryhti completed-building packages are advertised at `https://paikkatiedot.ymparisto.fi/geoserver/www/open_building.csv.gz` and the corresponding `.json.gz` URL. The OGC entry point is `https://paikkatiedot.ymparisto.fi/geoserver/ryhti_building/ogc/features/v1/`; its collections listing includes `open_building`. Prefer a versioned bulk snapshot for national processing, and inspect actual schema, null/sentinel values, usage-status codes, and update dates. The published open attribute specification lists `apartment_count`, `floor_area`, `gross_floor_area`, `number_of_storeys`, `main_purpose`, and permanent building ID [S21]. Do not infer that the more detailed authenticated/contractual product is also open, or assume that a documented field is populated everywhere.

Extract OSM buildings from the already acquired PBF rather than a new nationwide Overpass query. Preserve `building`, `building:use`, `building:levels`, `building:flats`, relevant lifecycle tags, and building/part relations. Match records cautiously; building parts, relation members and multiple source representations must not become extra homes. NLS footprints/use classes can be a further fallback; its feature API requires a key, while download routes offer another acquisition option [S23].

### 3.3 Adapter contract and provenance

Every adapter produces raw snapshots plus normalised records with:

- Source, source ID, source snapshot ID, URL, licence identifier, fetch timestamp, source update timestamp where present, and original geometry/CRS.
- Operational and public-access status, with `unknown` distinct from `yes`.
- Original names and tags/classifications needed to explain category assignment.
- Explicit `complete`, `partial`, `unavailable`, or `stale_reused` acquisition state.

Implement timeouts, bounded retry with backoff/jitter, documented rate limits, pagination, checksums, resumable downloads where supported, and schema validation. Honour `Retry-After`. A successful HTTP response containing an error object is a failure. Never publish an empty acquisition result as proof that a municipality has no amenities.

## 4. Spatial units, scope, and reference systems

### 4.1 Use aligned squares first

Use EPSG:3067 for distances, buffers, area calculations, grid construction, and population joins. Use longitude/latitude EPSG:4326 at web-export boundaries. Web Mercator may be used by the renderer, never for Finnish distance or density calculations.

Build a deterministic 250 m lattice aligned to the official population-grid origin. Verify alignment against downloaded source geometries and coordinates. Do not assume an arbitrary world-zero origin will match. Each access cell has a stable ID derived from size and lower-left projected coordinates; each population cell retains its original source ID. A 1 km parent should contain exactly 16 aligned, unclipped 250 m children.

Store analytical cells intact. Create separate display fragments for municipality/land clipping. A display fragment references its parent cell and municipality; fragments do not create extra residents. Do not regenerate the underlying grid separately for every municipality.

Hexagons can be added as a presentation alternative after validation. They do not increase population accuracy and complicate joins; do not make H3 an MVP dependency.

### 4.2 Boundaries must not cut off access

Select the 100 municipalities for **display**, but include amenities, paths, and oasis candidates outside those boundaries when computing access. A resident in Raisio should be able to reach a service in Turku; a service in a municipality ranked 101st still counts for nearby residents.

Define nested analysis domains in metric coordinates:

- `D0`: full, unsimplified target-municipality union, including detached parts.
- `D1`: `D0` buffered by 5 km; evaluate potential oasis entrances here.
- `D2`: `D0` buffered by 8 km; obtain amenities and complete network geometry here.

At 80 m/minute, 60 minutes to an oasis plus 30 minutes for the oasis’s own amenity qualification is at most 7.2 km of walking, before connector allowance. The proposed halos include margin. Enforce the cost model’s maximum speed and connector bounds, and add an automated halo-sufficiency test. If later profiles allow faster travel, recompute the domains. Keep full intersecting ways/relations so cropping does not break a bridge, path, or facility.

Overlapping domains should be dissolved and processed as connected regional chunks to avoid reprocessing neighbouring municipalities. Retain separate graph components for islands; do not discard everything outside the largest component.

**International edges:** the Finnish extract can miss useful services and paths just across a national border. Audit Tornio/Haparanda in the pilot. Acquire neighbouring-country OSM data within the halo where pedestrian crossings are valid and enable it deliberately, with a country field and coverage notice. Do not infer permission to cross a border merely because lines connect. If foreign access is excluded, show that limitation for affected areas and withhold an unqualified desert conclusion there.

### 4.3 Origins within access cells

Accessibility describes representative locations, not every front door in a square.

1. Prefer documented residential-building access points or public-network nodes serving residential buildings.
2. Use up to four deterministic representative origins for a cell with separated residential pockets or disconnected network components. Preserve each origin’s component.
3. Where building evidence is unavailable, use valid public-network sampling locations and label residential support as uncertain. A centroid may be a fallback only after a barrier-aware connection check.
4. For non-residential centres and oasis detection, also evaluate relevant public entrance nodes. Do not require residential population for a shopping/community centre to be an oasis.
5. Route each origin independently. Store median access score, minimum/maximum score, and sample count. If valid residential-support weights exist, use a weighted median and retain the weights’ method.

Do not snap a centroid across a river, railway fence, motorway, lake, or private compound. Prefer an explicitly mapped access route. Otherwise use a bounded connector to a plausible accessible segment after land/barrier checks. Starting connector thresholds: 100 m maximum for origins and facility access, with longer cases flagged for review. Include the connector’s walking time in all routes.

If an inhabited area has no valid origin, its access is **unknown**, not zero. Flag mixed access when residential origins differ by at least 20 score points, straddle the poor-access cutoff, or have conflicting reachability states. Preserve the range and component information; a good side of a river must not erase a poorly served side. Use the median valid origin-to-hub time for the ordinary cell summary, alongside its range. Apply an “isolated” cell label only if all assessed residential origins are beyond 30 minutes and none has an unresolved routing/coverage state; otherwise show mixed or uncertain hub reach.

## 5. Amenity taxonomy and normalisation

### 5.1 Balanced default categories

| Group | Weight | Choice target `K` | Include in default index | Important exclusions/qualifications |
|---|---:|---:|---|---|
| Groceries | 0.25 | 2 | Supermarkets and genuine everyday food shops | Do not count vending machines, alcohol-only shops, or an ordinary petrol station as a full grocery shop |
| Everyday errands | 0.10 | 2 | Post offices, verified parcel-service points/lockers, other explicitly mapped daily-service counters | Supermarket and an independently evidenced parcel counter can be separate functions, but not duplicate the same service record |
| Health basics | 0.10 | 1 | Pharmacies and eligible primary-care service locations | Exclude office headquarters, specialist-only consulting rooms, and web-only services; disclose appointment/eligibility limits |
| Community and free public space | 0.25 | 1 | Public libraries, public community centres, comparable generally accessible indoor meeting spaces | Cafés are food/drink; school buildings, religious premises, clubs, and age-limited spaces require evidence of suitable public access |
| Food and drink | 0.15 | 3 | Restaurants, cafés, eligible takeaways | Cap repetition; a nightlife strip must not substitute for groceries or community facilities |
| Recreation and local public life | 0.15 | 2 | Public playgrounds, accessible sports facilities, useful parks and recreation entrances | Exclude private gardens, inaccessible sports grounds, and natural land merely because it is green |

These weights are policy choices, not statistical findings. The higher community weight reflects the civic-tech purpose. Review the balance with local users and keep the published default fixed across municipalities. Optional later profiles must have separate model IDs and clear names.

### 5.2 OSM mapping seeds

Create a reviewed `taxonomy.yml`; the examples below are starting rules, not a complete parser specification:

- Groceries: `shop=supermarket`; `shop=convenience` where it genuinely sells everyday food. Specialist food shops may be supplementary subtypes with an explicitly configured contribution.
- Food/drink: `amenity=restaurant|cafe|fast_food`, excluding disused, proposed, and private records.
- Community: `amenity=library|community_centre|social_centre`; inspect `access`, `community_centre:for`, opening/operational status, and specialist-library type.
- Health: `amenity=pharmacy`; eligible `healthcare=centre|clinic` and matching public-service records after subtype review.
- Errands: `amenity=post_office|parcel_locker`, verified parcel-service nodes/counters. Exclude collection boxes from a full post-office subtype.
- Recreation: `leisure=playground|sports_centre|pitch|park`, plus mapped accessible entrances and LIPAS classes; apply access and seasonal rules.

Lifecycle tags such as `disused:*`, `abandoned:*`, `proposed:*`, `construction:*`, and relevant explicit closed status override a normal-looking amenity tag. An old timestamp alone does not prove closure. Unknown opening hours do not mean closed.

Keep pay requirement, indoor/outdoor, age restrictions, membership, appointment requirements, seasonal operation, wheelchair information, and opening-hours evidence as separate fields. Do not claim universal access when those are unknown. For obvious generally public businesses, ordinary public entry can be an explicit documented assumption; do not apply that assumption to institutional or private buildings.

### 5.3 Deduplication and multi-function places

Use a canonical physical place plus **category functions**, retaining links to every source record.

1. Match explicit official IDs and established cross-references first.
2. Match compatible category, normalised names/addresses, and spatial containment or distance next.
3. Use roughly 20–40 m as a candidate search distance, not an unconditional merge rule.
4. Resolve a POI node plus its building polygon as one place when evidence supports it.
5. Keep different tenants in the same mall, different branches of a chain, and unrelated facilities with similar names separate.
6. Prefer the specialist source for its own facility attributes; never discard conflicting source evidence silently.
7. Store deterministic merge decisions and manual overrides with reasons, timestamps, and stable crosswalks.

A library providing a meeting room is one community place. A supermarket hosting a separately verified postal counter may supply two different functions, but contributes only once to the oasis’s count of distinct physical facilities. A single PTV channel linked to 12 service descriptions is still one physical place.

For parks, campuses, shopping centres, and sports grounds, retain usable public entrances and facility geometry. Route to entrance locations and deduplicate by canonical place ID; multiple entrances are not multiple amenities.

## 6. Walking graph and routing computation

### 6.1 Graph requirements

Build a positive-cost pedestrian graph from the snapshot in `D2`, using OSM node topology and suitable access tags. Split edges at actual junctions and attached origins/destinations. Geometric crossings without a shared traversable node must not become intersections; bridges and tunnels retain their levels.

Include suitable footways, pedestrian streets, residential streets, permitted service roads, paths, crossings, and steps. Honour pedestrian-specific access overrides, private/no-access restrictions, barriers, and documented conditional restrictions. A cycleway needs a valid walking interpretation. An ordinary car one-way restriction should not automatically make walking one-way.

Walking cost starts with projected/geodesically verified edge length divided by 80 m/minute. Add only explicit, documented penalties for crossings, stairs, or other represented obstacles. Store penalties separately and test them; avoid invented precision about traffic-light waiting times.

Seasonal paths, ice routes, and ferries require special treatment:

- Disable ice/seasonal-only links in the standard year-round profile unless their availability is explicitly supported.
- Do not assign ferry travel time from route distance divided by walking speed.
- For v1, disable ferry edges from the ordinary walk-only graph and flag ferry-dependent components. Show “ferry-dependent access not modelled” where relevant.
- A later ferry-aware profile requires validated travel and waiting-time assumptions, its own model ID, and separate test cases.

The ordinary walking profile is not a wheelchair-accessibility profile or a winter-maintenance guarantee. Keep these limitations in the methodology panel rather than cluttering every interaction.

### 6.2 Efficient distance calculation

Avoid an all-origins × all-amenities matrix and avoid an HTTP route request per cell/place pair.

Recommended approach:

1. Store graph topology as compact adjacency arrays, backed by a compiled graph implementation where beneficial. Use Python orchestration, not a nationwide NetworkX object graph as the production assumption.
2. Insert facility entrances with connector costs and canonical place IDs.
3. For each category, compute the nearest `K` **distinct canonical places** at graph nodes, bounded to 30 minutes. A multi-label multi-source Dijkstra is one option; repeated bounded origin searches with a spatially pruned candidate set are a simpler pilot fallback.
4. For directed graphs, propagate on the reverse graph to obtain origin-to-destination distances.
5. Multiple entrances to one place share one destination identity. Retain the best entrance path and do not let the place occupy multiple `K` slots.
6. Separately retain up to five nearest distinct eligible physical places across all categories within 15 minutes for oasis qualification. The smaller per-category choice targets must not hide additional places needed for this count.
7. Distances to each selected origin include origin and destination connector costs; retain destination IDs for explanations.
8. Compute oasis eligibility from these category results and the distinct-place count, then run a separate multi-source shortest-path calculation from qualifying hub entrance nodes to all origins, bounded to 60 minutes.

Benchmark a small, brute-force exact implementation against the optimised implementation. Prefer correctness over building a complex custom accelerator before measuring need. A Python heap implementation is acceptable for the pilot; move the measured bottleneck to a compiled/Numba/native implementation only if required.

Use explicit states: `reachable`, `beyond_cutoff`, `disconnected`, `unsnappable`, `source_unavailable`, and `not_applicable`. Store missing numeric times as `null`, with a status field. A finite cutoff is not proof that the destination can never be reached.

## 7. Access-score specification

### 7.1 Distance decay

For a walking time `t` in minutes, use this continuous initial decay function:

```text
f(t) = 1                              when 0 <= t <= 5
       1 - 0.05 * (t - 5)            when 5 < t <= 15
       (30 - t) / 30                 when 15 < t < 30
       0                             when t >= 30 or no reachable place within cutoff
```

Thus 5 minutes gives 1, 15 minutes gives 0.5, and 30 minutes gives 0. Scores are intended to reward genuinely close amenities, while the interface separately reports a familiar “within 15 minutes” count.

An unknown acquisition/routing state is not the last branch of this function: handle uncertainty before scoring. Do not convert a failed download to zero access.

### 7.2 Category and overall scores

For group `g`, let `t1 ... tK` be times to the nearest distinct eligible places, padded with zero-contribution absent places when fewer than `K` exist within cutoff:

```text
nearest_g = f(t1), or 0 if none exists
choice_g  = min(1, sum(f(tj) for j = 1..K_g) / K_g)
S_g       = 0.85 * nearest_g + 0.15 * choice_g
A         = 100 * sum(weight_g * S_g for all six groups)
```

Weights sum to 1. Category scores and `A` must stay in [0,1] and [0,100] respectively. For each origin store the raw score, nearest times, eligible place IDs, and number of distinct categories within 15 minutes. Aggregate to cell display values as specified in §4.3. Round the displayed headline to a whole number; retain full internal precision.

This design strongly rewards having a category nearby, while modestly recognising choice. More identical restaurants eventually have no additional effect. A pharmacy across a closed bridge does not count as nearby just because its straight-line distance is small.

Do not renormalise a municipality’s weights if a source is unavailable. Reuse a recent complete snapshot if possible; otherwise mark the result as limited or withhold the affected overall conclusion. Browsing a single category changes the displayed metric, not the national model’s definition.

### 7.3 Oasis detection

Evaluate potential hub anchors on public-access nodes in `D1`, including qualified POI entrances and representative cell origins. A provisional qualifying anchor must satisfy all of:

- `A >= 70` using the fixed default model.
- At least four of the six groups have a place within 15 minutes.
- Groceries within 15 minutes.
- An eligible community/free-public-space place within 15 minutes.
- At least five distinct physical facilities overall within 15 minutes.
- No blocking coverage/routing-quality flag.

Community eligibility is deliberately part of an oasis; a motorway retail park without a public social space can have high access in some categories without receiving the oasis badge. Explain this clearly in the methodology.

Group qualifying anchors into connected hubs using actual pedestrian connections and a configurable 400 m walking link, never point proximity across water. Clustering is for names/markers and outlines only. Keep all qualifying anchor nodes for nearest-hub routing, so a large centre is not reduced to a distant centroid. If clustering creates one extensive city-centre hub, keep the accurate extent; optional subcentre names can be editorial metadata later.

Use deterministic tie breaking for anchor IDs and document hub-ID continuity across releases with a previous-to-current crosswalk. Draw the hub outline as a descriptive extent; do not claim every point in its convex hull has identical access. Use the highest-scoring anchor as a marker position rather than placing a geometric centroid in a river or building.

Compute `T_hub` after hub detection. For a location already at a qualifying anchor, this is zero. Explain that it is time **to the hub’s access area**, not a promise that every service in that hub is reachable within that same time. Also show direct category travel times to prevent this misunderstanding.

If there are no qualifying hubs, store `no_qualifying_hub_within_search`, not an arbitrary invented large travel time. In a small town an amenity-rich centre can still be useful without meeting the chosen oasis standard; show its category results without lowering the standard for that municipality.

## 8. Map classes, density, and “The Wilds”

### 8.1 Separate land context from access

Keep `land_context`, `residential_support`, `access_band`, `oasis_eligible`, `hub_reach_band`, and `quality_state` as separate data fields. Derive the user-facing label with a deterministic rule order. Do not use one overloaded numeric class code for all concepts.

Land context is based on measured cell land-cover fractions and building evidence, not municipal average density. Starting thresholds are configurable:

| Context | Starting rule |
|---|---|
| Water | Water portion is masked; mixed shoreline cells keep their land portion |
| Natural land / optional “The Wilds” | At least 80% natural land, low local population context, and no affirmative residential-support evidence in the shown fragment |
| Countryside / farmland | At least 80% agricultural land, low local population context, and no affirmative residential-support evidence in the shown fragment |
| Other non-residential land | Evidence supports industrial, transport, utility, or other non-residential use; avoid a residential desert label |
| Residential or mixed | Residential evidence exists, including low-density villages and isolated homes |
| Context uncertain | Land cover or residential evidence conflicts/is missing |

Use an initial low-density context threshold of **100 residents per km² of land** at the population source/support scale, with sensitivity tests at 50 and 200. Do not call that an official Finnish settlement definition.

Density denominator is land area, with extremely small coastal land fragments handled explicitly. Preserve the source’s raw 1 km cell area and the computed land-area denominator separately. Where all available density evidence is too coarse to identify a residential pocket, retain “context uncertain” or “sparsely settled” rather than confidently erasing residents into The Wilds.

A forest park within a dense 1 km population cell can remain “Natural land” even if the low-density Wilds label is inappropriate. A low-density village with known homes remains residential and can have poor access. Public recreation amenities within countryside remain visible when selected or when recreation is shown.

### 8.2 Access bands and display labels

| Access result | Initial score band | Label/use |
|---|---:|---|
| Poor | `A < 25` | “Amenity desert” only for residential/mixed areas with sufficient evidence |
| Limited | `25 <= A < 45` | “Few amenities nearby” |
| Moderate | `45 <= A < 65` | “Some amenities nearby” |
| Strong | `65 <= A < 80` | “Many amenities nearby” |
| Very strong | `A >= 80` | “Rich amenity access” |
| Qualifying oasis | Independent criteria in §7.3 | Oasis marker/badge; score alone is insufficient |

An oasis badge can occur in the strong band because its qualifying threshold is 70. Keep score bands and oasis membership separate in the legend.

For a poor-access residential area, add hub context:

- Hub within 15 minutes: “low local access, near an oasis.”
- More than 15 to 30 minutes: “low local access, an oasis is farther away.”
- More than 30 minutes or no qualifying hub found within 60 minutes: “isolated amenity desert,” provided network and source evidence are adequate.
- Unknown/ferry-dependent/border-limited routing: show the limitation instead of “isolated.”

Keep the numerical score as the main continuous colour value. Use hub outline/badge and an isolation marker/pattern as secondary signals; do not distort the colour score by secretly adding a hub-proximity bonus. Proximity already partly affects category accessibility, so adding it again would double count access.

Apply precedence for display: outside target coverage → water/context-only mask → blocking unknown state → residential access band with optional oasis/isolation badges. Non-residential hubs can still have an oasis marker and an access detail panel.

The playful names should be optional presentation strings. Offer neutral labels such as “low mapped amenity access” in the explanatory text and downloads. Do not suggest an area is undesirable to live in merely because a chosen index is low.

## 9. Population model, need, and municipal statistics

### 9.1 Default population policy

The open source provides official counts per 1 km cell, not household locations or exact residents per 250 m child. Keep two explicit layers:

1. **Official source population** at the original grid resolution, with date and grid ID.
2. **Estimated analytical allocation**, only where needed for population-weighted statistics, with a published method and uncertainty.

Never copy a 1 km count into 16 children and sum it. Never display a repeated parent count as “residents in this square.” The selected-cell panel should say, for example, “Population context: official 1 km grid; local allocation is estimated.”

### 9.2 Preferred allocation using residential buildings and housing types

**Recommendation:** use buildings to locate likely residential capacity inside each official population cell. Preserve the cell’s official population total. This is often called dasymetric population mapping. It refines the spatial allocation of a known total; it does not directly observe people in houses.

Counting all buildings equally would treat a shed, detached house, and large apartment block alike. Instead, use dwelling counts when reliable, then residential area/size and housing type as fallbacks. Housing type should inform the capacity estimate and its uncertainty, not become a second arbitrary multiplier added to known dwelling counts.

#### 9.2.1 Evidence hierarchy

| Preference | Residential support | Treatment |
|---|---|---|
| 1 | Valid dwelling count for a canonical residential building | Use dwellings, with a calibrated residents-per-registered-dwelling prior where justified |
| 2 | Residential floor area with verified meaning | Convert to dwelling-equivalent or resident-equivalent support using calibrated type-specific assumptions |
| 3 | Footprint × usable residential storeys | Approximate residential floor area; qualify mixed use and unknown floors |
| 4 | Footprint plus reliable residential type | Apply a pooled, documented type-specific size prior; mark imputed fields as estimates |
| 5 | Confirmed residential footprint only | Low-information area-weighted support; compare sensitivity against better-evidenced methods |
| 6 | Residential land support only | Coarser fallback with lower confidence |
| No adequate evidence | Ambiguous or missing residential support | Retain unallocated population and uncertainty; do not force a precise distribution |

Put all support values in a comparable unit before mixing hierarchy tiers. Do not directly add a dwelling count of 20 to an area of 2,000 m². Raw housing weights are allocation aids, not independently established resident counts.

**Ryhti and OSM can complement one another.** Use verified registry attributes where available and OSM footprints/types to supplement geometry or gaps. Prefer explicit permanent-ID links; otherwise use containment/address/geometry evidence with an audited crosswalk. A registry point inside an OSM polygon is a candidate match, not a guarantee of one-to-one identity. One complex can contain several registry buildings; one outline can include multiple wings. Preserve unresolved one-to-many matches rather than copying the same apartment count to every part.

Ryhti’s open `main_purpose` is less detailed than its separate detailed classification product. OSM can add housing distinctions where mapped, but availability must be measured rather than assumed.

#### 9.2.2 OSM building interpretation

| OSM evidence | Use in the allocation model |
|---|---|
| `building=apartments` | Apartment-building class; do not assume a particular number of flats |
| `building=house`, `detached`, `semidetached_house`, `terrace` | Housing-form evidence, subject to mapped-unit interpretation |
| `building=residential` | Residential use known, subtype unknown |
| `building:flats` | Mapped residential-unit count; validate and distinguish from address/entrance numbering |
| `building:levels` | Above-ground level information; roof and underground levels are separate |
| Building polygon | Footprint area in EPSG:3067, with holes and parts handled correctly |
| `building=yes` | Unclassified structure, requiring other evidence before assigning residential capacity |
| `building:part` and building relations | Geometry hierarchy; not extra independent residential buildings |

These tag meanings are documented by OSM [S22]. Missing flats/levels/type must remain missing in the source record. If an inferred value is needed, store it separately with the prior/model version and an uncertainty range.

Handle the following explicitly:

- An entire terrace can be one outline, while another mapper may split the same kind of row into individual houses. The population result should not change substantially just because the outlines were split.
- Resolve duplicate relation/way/part geometries. For varying-height buildings, partition usable footprints and apply part attributes without adding both parent and part areas. Account for `building:min_level` where relevant; do not treat elevated sections as solid residential space down to ground level.
- Do not multiply a supplied whole-building floor-area field by storeys again. Exclude roof-only parts and unsupported assumptions about basement/attic occupancy.
- Allow mixed-use buildings to have residential capacity when supported; a ground-floor shop does not make all upper floors commercial. Conversely, do not assume every floor is residential because the main type says apartments.
- Garages, warehouses, agricultural sheds, offices and ordinary hotels do not supply permanent-resident support without affirmative residential evidence. Dormitories, care accommodation and other communal housing need their own reviewed treatment, since household priors may not apply.
- Completion is not occupancy. Handle demolished, disused, planned and under-construction records through dated status rules. Holiday-home capacity must not automatically become permanent population. Retain confirmed exceptional residential use where evidence exists.

**OSM-only mode is a valid fallback**, provided the same official population constraint, completeness checks and uncertainty rules are applied. Do not promise that all Finnish municipalities have adequate housing-type, floor or dwelling-count coverage; first measure it in the five-municipality pilot and then the national build.

#### 9.2.3 Weight construction and population conservation

For a building `b`, a proposed common-unit support weight is:

```text
D_b = observed dwelling count, when usable
      otherwise estimated residential floor area / typical dwelling area for its type
      otherwise another explicitly recorded lower-evidence fallback

w_b = D_b * mu_type
```

`mu_type` is a calibrated resident-support factor per registered dwelling. Its treatment of vacancy must be explicit: if calibrated against all dwellings, do not apply a separate vacancy discount a second time. Where no trustworthy local calibration exists, use a pooled prior and report a sensitivity range. Do not assert a fixed universal number of residents per detached house or apartment.

Estimate priors from permitted independent housing statistics, registry records with usable dwelling/area information, or suitable pooled calibration samples. Use regional/type pooling where local samples are small. Do not infer population from nearby amenity counts; that would make the amenity-need model partly circular. No machine learning is necessary for the first implementation.

Intersect support with aligned 250 m cells and source 1 km boundaries to obtain `r_ij`, the comparable support in child/fragment `i` within population cell `j`. A simple building may use residential-support area fractions; a point-only building may be assigned to its valid location cell. Do not invent a detailed footprint when only a point is known. Very large buildings crossing cells, municipality lines or the coastline require deliberate geometry handling and quality flags.

For an adequately supported parent cell, allocate:

```text
p_hat_ij = P_j * r_ij / sum(r_kj for eligible fragments k)
```

Synthetic illustration: a source square contains 1,000 residents and validated residential support is split 80%/20% between two housing pockets. Allocate 800/200 to those pockets, rather than distributing 62.5 residents to each of the 16 child squares. The example illustrates the constraint, not a measured Finnish case or proof of 250 m accuracy.

Calculate support across the entire source population cell, including portions outside the selected 100 municipalities, before cropping. Split it at municipal boundaries. The sum of allocated and unallocated population must equal each source total within floating-point tolerance.

If support is inadequate, use an explicitly lower-evidence whole-parent method or retain some/all population as unallocated. Do not give the entire parent population to whichever houses happen to have detailed tags. Preserving grid totals does not necessarily reproduce official municipal totals; report differences rather than silently rescaling incompatible totals.

#### 9.2.4 Completeness, timing and validation

Measure building footprint coverage, known residential type, usable dwellings, valid area/storeys, registry-to-footprint matches, and imputation rates by municipality and source grid. Compare independent sources where available; good agreement does not automatically imply independence if one dataset was imported into the other.

Inspect implied residents per dwelling/floor area and parent-to-child concentration for outliers. A positive population cell with almost no credible housing support must trigger review, coarse fallback or unallocated status. Unknown buildings are not proof of empty land. Refuse a confident “Wilds” exclusion when residents cannot be located reliably.

Use building completion/demolition evidence consistent with the population reference date. A new 2026 apartment block must not attract the official population of a 2025 square simply because the building file is newer. Where historical building states cannot be reconstructed, flag the temporal mismatch and avoid an unqualified historical-density claim. A separate current-capacity overlay can be added later without relabelling it as observed current population.

Test type-aware weights against uniform 1 km allocation and footprint-only allocation. Validate finer locations against independent licensed/public small-area population evidence where available and use spatially separated calibration/evaluation areas. Matching the official 1 km totals is a conservation check, not evidence that the within-cell placement is right. Do not call uncalibrated low/high scenarios statistical confidence intervals.

Publish only suitable aggregated population outputs. Keep building-level support and any intermediate resident allocation internal; no inferred household/building occupancy tooltips. Public values below source resolution remain labelled modelled, with an allocation-model ID, source dates and evidence tier. Dense and sparse areas must use comparable methods or carry explicit comparability flags.

### 9.3 Need formulas

For a display/analysis fragment with estimated residents `p_hat_i` and valid access `A_i`:

```text
shortfall_i       = max(0, (45 - A_i) / 45)
need_mass_i       = p_hat_i * shortfall_i
need_density_i    = need_mass_i / residential_or_land_area_km2_i
```

Use `need_density` for a comparable intensity view, with the denominator named in the legend. Use `need_mass` for aggregating affected population-equivalents; do not call that quantity an actual headcount. Report estimated people below a specific band separately by summing `p_hat_i` for those cells.

Keep low-population need values meaningful even if the map makes high-density concentrations easier to see. This view describes exposure to a distance-based shortfall, not measured service queues, seat capacity, or underinvestment.

### 9.4 Municipality summaries

Publish official municipality population separately from estimated resident exposure. Useful measures are:

- Population-weighted median and interquartile range of access.
- Estimated resident share with poor access, and share with at least four groups within 15 minutes.
- Estimated resident share within 15/30 minutes of an oasis.
- Estimated count and share of residents with unknown/unallocated access evidence.
- Category gaps, number of qualifying oases, source vintage, and coverage state.
- Natural/countryside land area as context, not as a score penalty.

For any proportion, specify whether the denominator is all modelled residents or only assessed residents. Prefer displaying `assessed share` and `unknown share` together, so a municipality with many unknown cells is not rewarded by dropping them from the denominator. Do not describe a sample of wholly contained 1 km cells as a whole-city statistic.

Withhold a resident-based ranking if less than 90% of estimated resident mass is assessed or the residential allocation is not comparable. Keep exploration available with a limited-data badge. Treat 90% as an initial publication rule to revisit after calibration, not proof that amenity coverage is complete.

Neighbourhood names are a search/presentation layer. Finland does not provide one universally consistent, uniformly licensed neighbourhood boundary system for this purpose. Use verified municipal boundaries where available; otherwise say “this area,” use grid-based summaries, and avoid fabricating neighbourhood polygons or using postal areas as if they were identical.

## 10. Map interaction and visual design

### 10.1 A heat-map feel with stable geographic meaning

Use a continuous colour ramp over precomputed grid polygons. At neighbourhood zoom, reveal subtle cell boundaries on selection; keep the ordinary view visually soft and uncluttered. The map can feel warm, playful, and exploratory without inventing smooth detail between observations.

Do **not** use a standard point-density heatmap as the main analytical layer. Its appearance changes with zoom, counts nearby points rather than reachable categories, and can smear a shopping centre across a lake. A forest with no mapped shops is not automatically an amenity desert.

Use a tested ochre-to-teal or similar colour-vision-friendly access ramp, with distinct neutral treatments for natural land, agriculture, industrial/transport land, unknown data, and water. Avoid using the same green for an oasis and a forest. Combine colours with labels, patterns, outlines, and accessible text. Verify the final palette over the actual basemap; do not assume a palette name guarantees sufficient contrast.

At low zoom show municipal summaries or genuinely aggregated overview cells, labelled with their aggregation method. At high zoom show 250 m access cells. Merely zooming must never change a cell’s score or the national class thresholds. Natural/countryside context can be simplified and dissolved more aggressively than residential access data.

If a blurred decorative overlay is explored later, mask it at water/context boundaries and keep the exact classified layer and legend available. It must not affect the score, hit testing, or exported results.

### 10.2 Main controls

- Search with local autocomplete for the 100 municipality names and available place/neighbourhood names.
- View switch: **Amenity access**, **Oasis reach**, **Population need**.
- Category switch showing the six individual category scores and nearest times. Keep the overall default available with one click.
- Context visibility control for natural land/countryside; the default still makes these areas distinct.
- Legend with plain-language bands, the oasis qualification rule, and an unknown-data state.
- Information button opening methodology, sources, source dates, and current edition.
- Optional “Use my location,” activated only by a user action; locate the existing precomputed cell rather than claiming a fresh door-to-door route.

Do not put unimplemented cycling/transit modes in the main controls. Do not expose technical data-processing switches to ordinary users.

### 10.3 Selected-area panel

The first screen of the panel should show:

1. Area/place name where verified, municipality, plain-language class, and whole-number access score.
2. “Four of six categories within 15 minutes,” or the relevant count.
3. A compact six-row category table with nearest place, estimated walk, and access qualifications.
4. Nearest oasis and time, with explicit no-hub/unknown/ferry states.
5. Population context and whether the value is official source-grid data or a modelled estimate.
6. A short evidence note if coverage is limited or origins have materially different access.

An expanded section can show the contributing facilities, sources, sample-score range, original population-grid size, and calculation date. Use synthetic examples in development and mark them clearly. Do not present invented facility names or times as findings from Turku or another real municipality.

Times should be rounded to whole minutes; use “under 1 min,” “over 30 min,” or “not assessed” as appropriate. Never display `Infinity`, `NaN`, zero for unknown, or “no amenities” when the real state is missing data. A category-specific grocery gap can be shown even in an area with a high overall score.

Clicking a listed place can highlight its entrance and source link. Route lines are optional: precomputed nearest-place evidence does not itself provide a reconstructable path. If adding route lines, retain predecessor/path references or supply a validated on-demand routing service later; never draw a straight line and label it a walking route.

### 10.4 Mobile, accessibility, and language

- At small widths, use a bottom sheet with a visible collapse control and sufficient remaining map area.
- Use cooperative gestures so scrolling the host page is not trapped by the map. Provide a clear full-screen/expanded view.
- Make search, view selection, legend, area selection through a list, details, and close actions keyboard operable.
- Provide a meaningful list/table alternative for selected municipality results. Thousands of individually focusable map cells are not an accessible substitute.
- Announce selection updates sparingly through an appropriate live region; avoid announcing every pan.
- Ensure focus indicators, sensible focus restoration, labelled controls, contrast, and reduced-motion support. Target WCAG 2.2 AA and test manually as well as with automated tooling [S19].
- Keep UI strings in locale files from the beginning. Use official Finnish/Swedish names where supplied, fall back predictably, and preserve original facility names.
- Avoid automatic flying/zoom animation when reduced motion is requested.
- If WebGL fails, show the municipality summaries and searchable text view rather than an empty rectangle.

Playfulness should come from colour, naming, concise explanations, and satisfying selection. Avoid endless animation, punitive labels about neighbourhoods, and decorative elements that obscure evidence.

## 11. Architecture and repository integration

**Ownership:** this section is a shared contract, not authorization for the map-building agent to change Kotihiiri. Host-specific implementation, verification and deployment belong to the separate integration agent (§0).

### 11.1 Batch computation, static delivery

The website downloads precomputed outputs. Public data APIs and graph processing are used by the build pipeline, not by every visitor.

```mermaid
flowchart TD
    A["Official population and boundaries"] --> D["Versioned normalised data"]
    B["OSM amenities and walking paths"] --> D
    C["Public-service and specialist feeds"] --> D
    D --> E["Walking accessibility and oasis model"]
    E --> F["Quality checks and release artifacts"]
    F --> G["Map tiles and small detail files"]
    G --> H["Map embedded in existing website"]
```

A persistent database and public application API are unnecessary for v1. Use local GeoParquet/Parquet intermediates with geospatial libraries. Add PostGIS later only if query/update volume, collaboration, or server-side features justify it.

### 11.2 Suggested implementation tools

| Responsibility | Default | Notes |
|---|---|---|
| Pipeline | Python, locked supported version | Reuse repository conventions where present |
| HTTP and schemas | A maintained HTTP client plus typed validation | Bounded retries, explicit timeouts, fixtures |
| Vector processing | GeoPandas, Shapely, PyProj, PyArrow | Spatial indexing and partitioned GeoParquet; avoid loading all nationwide geometries repeatedly |
| Raster masks | Rasterio/GDAL, NumPy | Windowed reads and categorical resampling |
| OSM extraction | osmium/pyosmium | Preserve IDs, complete ways/relations, access and lifecycle tags |
| Graph computation | Compact adjacency plus a compiled backend where needed | igraph is a candidate; benchmark top-K logic instead of assuming a built-in routine satisfies every requirement |
| Frontend | Host framework plus TypeScript | Do not add a second application framework solely for the widget |
| Map rendering | MapLibre GL JS | Reuse an existing compatible map instance when straightforward |
| Tiles | Tippecanoe → PMTiles | Explicit low-zoom aggregation and full-detail validation |
| Frontend checks | Host test tools, browser integration tests, accessibility tooling | Use the repository’s established tools first |
| Releases | Existing CI plus object/static storage | Larger geospatial builds may need a separate worker |

Choose current supported releases at implementation time and lock them. This plan does not prescribe unverified package-version combinations. Retain software licence notices for shipped dependencies.

### 11.3 Repository layout

The following were original logical locations. Keep them in the independent map workspace; the integration agent decides how to import/package them without restructuring the host. The first increment uses `pipeline/`, `src/`, `config/`, `public/data/`, `tests/` and `docs/` as documented in the README:

| Path | Responsibility |
|---|---|
| `docs/amenity-atlas/` | Methodology, source registry, architecture decisions, runbook |
| `config/amenity-atlas/` | Taxonomy, weights, land classes, routing profile, publication rules |
| `data-pipeline/amenity-atlas/sources/` | One adapter per source |
| `data-pipeline/amenity-atlas/geo/` | Grid, masks, boundaries, origin generation, joins |
| `data-pipeline/amenity-atlas/routing/` | Graph, connector validation, nearest-category and hub calculations |
| `data-pipeline/amenity-atlas/model/` | Scores, classes, hub grouping, population exposure, summaries |
| `data-pipeline/amenity-atlas/export/` | Tiles, detail shards, search index, manifest, downloads |
| `components/amenity-atlas/` | Embeddable map, controls, panel, text fallback, host adapter |
| `tests/amenity-atlas/fixtures/` | Small synthetic geometry/network/provider fixtures |
| `.github/workflows/` or existing CI equivalent | Validation, data builds, preview/release promotion |

Large PBFs, rasters, intermediate graphs, and nationwide tile archives belong in artifact storage, outside ordinary Git history. Check in configs, source contracts, small permitted fixtures, and reproducible build scripts. Keep source snapshots and generated analytical outputs separately from website application releases.

### 11.4 Host contract

Expose a small adapter such as:

```ts
type AmenityAtlasOptions = {
  container: HTMLElement;
  manifestUrl: string;
  locale: "fi" | "sv" | "en";
  initialMunicipalityCode?: string;
  onSelectionChange?: (selection: { cellId: string | null }) => void;
};

type AmenityAtlasInstance = {
  setLocale(locale: "fi" | "sv" | "en"): void;
  setMunicipality(code: string): void;
  destroy(): void;
};
```

The map builder implements the framework-neutral equivalent. The integration agent wraps it using the host's idioms and lazy-loads when the map approaches the viewport or is opened. The module scopes CSS, exposes a font token, isolates errors and cleans up its resources on `destroy()`. Host typography/design-token mapping, shared-worker policy and actual navigation lifecycle checks belong to the integration agent. The shipped API also exposes a readiness promise and state helpers; use the exact current signature in `src/index.ts` and `docs/INTEGRATION.md` rather than treating the illustrative type above as exhaustive.

The host owns navigation and its existing query string. Namespace map parameters rather than replacing the page hash or overwriting unrelated parameters. Do not assume deployment at `/`: test subdirectory/base-path hosting explicitly. Use configured asset URLs, not hard-coded localhost or root-relative paths.

If the integration agent establishes that the host cannot integrate JavaScript modules conveniently, agree a standalone iframe delivery with responsive sizing and an explicit `postMessage` contract. This is a future fallback; the first increment does not implement iframe messaging. Restrict message origin and schema; preserve permalink access through a separate full map URL. Do not rebuild the established website.

## 12. Data contracts and exports

Use versioned schemas with validation in pipeline and frontend. Proposed core entities:

| Entity | Required fields |
|---|---|
| `source_snapshot` | ID, provider, dataset, reference/fetch dates, URL, hash, licence, completeness, record counts, schema hash |
| `municipality` | Official code, FI/SV names, annual rank, official population, population date, boundary date, geometry/bounds |
| `population_cell` | Source grid ID, source count or suppression state, reference date, source resolution, geometry, land area |
| `residential_building_support` | Canonical/source building IDs, reference dates, geometry/point, housing-type evidence, dwellings/area/storeys, observed versus imputed values, common-unit support, matching and quality flags; internal |
| `amenity_place` | Canonical ID, source references, multilingual names, geometry, public entrances, status, access qualifications |
| `amenity_function` | Place ID, category, subtype, eligibility, source evidence, confidence flags |
| `graph_snapshot` | Source snapshot, routing-profile version, CRS, node/edge counts, component statistics, input hashes |
| `origin_result` | Stable origin/cell ID, component, connector quality, category top-K times/places, score, hub reference/time/status |
| `access_cell` | Cell ID, population-parent reference, samples, score/range, land fractions, residential support, bands, quality flags |
| `population_allocation` | Parent ID, fragment ID, estimated residents, method, support weight, allocation status; internal, no building-level public export |
| `oasis` | Stable/release ID, anchor nodes, display outline, chosen marker, category evidence, source/model versions |
| `municipality_summary` | Metrics, denominator definitions, assessed/unknown proportions, uncertainty and publication state |
| `release` | Release ID, schemas, model ID, source snapshots, artifact URLs/hashes, build commit, quality report |

Keep seconds internally, metres for distance, square metres for area, and explicit units in schemas. Do not mix seconds/minutes in interchangeable field names. Use nullable values plus enums for unavailable results.

### 12.1 Suggested release files

| Artifact | Purpose |
|---|---|
| `manifest.json` | Entry point linking one internally consistent immutable release |
| `municipalities.json` | Cohort, names, bounds, official populations, summary metadata |
| `search-index.json` | Small local name index; additional detail indexes can be lazy-loaded |
| `access.pmtiles` | Access cells, carefully prepared overview layers, context, oasis markers/outlines |
| `amenities.pmtiles` | Optional separate point layer, loaded only at appropriate zoom/category selection |
| `details/<block-id>.json` | Selected-cell evidence, partitioned by deterministic 5 km analysis block or measured equivalent |
| `summaries/<municipality-code>.json` | Detailed municipality statistics and coverage |
| `methodology.json` and human-readable page | Thresholds, definitions, provenance, model limitations |
| `attribution.json` and displayed credits | Machine-readable and human-readable source/licence notices |
| `quality-report.json` | Build checks, warnings, missing-source effects, publication decisions |
| `downloads/` | Source-compatible analytical tables and the documented licensing package |

Full category arrays, long names, and raw source tags belong in details, not every vector tile. The initial map request should not fetch all cells/amenities nationally. Coalesce concurrent requests for the same detail block, cache them, and cancel unnecessary requests when selections change.

The public tile cell properties should be compact: stable feature ID, cell ID, score/band, context class, hub-reach band, and quality bits. Use separate detail records for explanations. Assign string IDs or safe integer IDs; do not round 64-bit source identifiers through JavaScript numbers. A municipality-clipped display fragment needs a unique feature ID while retaining the shared analytical cell ID.

### 12.2 Configuration starter

Keep all numerical model choices in one validated, versioned configuration. This is an illustrative shape; generate the production schema and reject unknown fields:

```yaml
model_id: fi-amenity-access-v0.1
analysis_crs: EPSG:3067
access_grid_m: 250
population_source_grid_m: 1000
population_allocation:
  model_id: fi-building-allocation-v0.1
  preserve_official_grid_totals: true
  use_residential_housing_types: true
  allow_osm_only_fallback: true
  require_source_date_checks: true
  require_comparable_support_units: true
  publish_building_population: false
walking_speed_m_per_min: 80
amenity_cutoff_min: 30
hub_cutoff_min: 60
halo_hub_m: 5000
halo_data_m: 8000
connector_max_m: 100
nearest_share: 0.85
choice_share: 0.15
weights:
  groceries: 0.25
  errands: 0.10
  health: 0.10
  community: 0.25
  food_drink: 0.15
  recreation: 0.15
choice_targets:
  groceries: 2
  errands: 2
  health: 1
  community: 1
  food_drink: 3
  recreation: 2
oasis:
  min_score: 70
  min_categories_within_15_min: 4
  required_categories_within_15_min: [groceries, community]
  min_distinct_places_within_15_min: 5
  clustering_walk_distance_m: 400
context:
  dominant_land_fraction: 0.80
  low_population_density_per_land_km2: 100
publication:
  min_assessed_resident_fraction_for_ranking: 0.90
```

Also version the piecewise decay breakpoints, score bands, source eligibility rules, seasonal assumptions, and manual overrides. An output must identify every configuration version used to create it.

## 13. Tile generation, hosting, and performance

### 13.1 Tile preparation

Create separate overview and detail layers rather than allowing the tiler to arbitrarily drop “small” access cells. At overview scales, use documented aggregation and carry unknown/resident coverage. A mean access score should never turn missing cells into zeros or imply that uninhabited forest dominates residents’ access.

For detail zooms, every assessable residential access cell must remain selectable. Verify tile feature counts against source output, including cells touching tile and municipality edges. Preserve IDs across tile boundaries. Clipping/simplification must not create selectable water cells, duplicate summaries, or scoring gaps.

For context-only rural areas, polygonise/dissolve categorical land cover and avoid storing millions of empty scored cells unnecessarily. Generate accessibility for residential support, useful public-network origins, and potential hubs; a 250 m forest square does not need an expensive route calculation to display as natural context. Precompute aggregate context for overview zooms.

Use Tippecanoe’s direct PMTiles output or the documented conversion route [S17]. Fix min/max zooms, source-layer names, and property retention explicitly. Do not use a drop-to-fit option that silently erases residential results. Measure oversize tiles and adjust overview aggregation or layers instead.

### 13.2 Hosting contract

PMTiles can be read directly by MapLibre through its protocol adapter [S16]. Storage/CDN must correctly support HTTP byte-range requests [S18]:

- A range GET returns `206 Partial Content` and the correct `Content-Range`.
- Cross-origin requests have appropriate CORS, including exposed headers required by the client and working preflight where necessary.
- Compression/transformation must not change the archive’s byte offsets; do not apply whole-file content encoding to a PMTiles archive.
- URLs are immutable per release, served through HTTPS, with stable ETags and correct caching.
- A deployment-base-path test covers the actual host configuration.

Test the production-like CDN, not just a local server. If the existing host cannot serve ranges reliably, place archives on compatible object storage or export ordinary XYZ vector tiles. Do not let a failed range request trigger an accidental full national archive download.

Self-host an appropriate basemap or select a provider whose terms and usage allowance fit the traffic. Do not depend on demonstration tile URLs or assume the public OpenStreetMap tile service is an unlimited production CDN [S15]. Serve required style, glyph, sprite, and attribution assets consistently; a map can otherwise fail even when overlay tiles load.

Local municipality/place search avoids a geocoder dependency. Add address search only through an approved provider or self-hosted service later. The public Nominatim endpoint must not be used for client-side autocomplete or recurring national bulk geocoding [S15].

### 13.3 Initial performance budgets

These are targets to measure, not promises about unbuilt software:

| Operation/resource | Starting acceptance target |
|---|---|
| Host page when map is unused | No map bundle/data fetch until lazy-load trigger |
| Initial metadata/search | About 250 KB compressed or less; split additional indexes if larger |
| First useful map view | Under 3 seconds on representative midrange Android and a controlled ordinary mobile connection |
| First-view overlay transfer | Aim for about 1 MB compressed or less; measure basemap separately |
| Selection detail shard | Aim for 250 KB compressed or less; split large urban blocks |
| Pan/zoom | Responsive interaction without repeated long main-thread tasks; record browser traces |
| Live public-source calls per visitor | Zero |
| Nationwide input memory | Bounded regional chunks, never an assumed full-country in-memory geometry matrix |

Test the actual host page as well as a standalone map. Include repeated mount/unmount, navigation away/back, slow network, tile failures, and WebGL context loss. Mobile memory and network costs often matter more than desktop frame rate.

## 14. Data quality and uncertainty

Keep quality components separate: acquisition completeness, source recency, category corroboration, routing/snapping quality, origin representativeness, land context, and population allocation. A single attractive “confidence 92%” would imply knowledge the system does not have.

Use user-facing states such as **standard coverage**, **limited coverage**, and **not assessed**, backed by specific reason codes. “Standard coverage” means pipeline and review criteria passed; it must not claim that all real amenities have been mapped.

Required checks include:

- Unexpected provider-wide or category-wide count changes.
- Duplicate rates and ambiguous merges, especially mall tenants and PTV service channels.
- Missing coordinates, swapped latitude/longitude, wrong CRS, out-of-country records, and invalid geometries.
- Population conservation, source-grid alignment, and all boundary joins.
- Unsnappable amenity/origin rates by municipality and category.
- Bridge, ferry, island, and disconnected-component effects.
- Oases or desert classifications appearing/disappearing because a source failed.
- Unusually different scores near administrative boundaries.
- Cross-source mismatches such as an official library missing from the normalised community group.

Do not use OSM amenity count per resident as a direct estimate of completeness: genuinely poorly served areas would appear “poorly mapped,” and dense mapper activity could appear “good access.” Use independent specialist-source comparisons and review samples.

Where sparse mapping could explain a low score, say “low mapped amenity access; data may be incomplete.” Unknown is a separate map state. Reusing a previous complete source snapshot is preferable to publishing fabricated absences; make the older date visible.

## 15. Calibration and local validation

### 15.1 Pilot cohort

Start with **Turku, Raisio, Helsinki, Rovaniemi, and Tornio**. These provide a useful test set for a connected municipal border, dense urban form, extensive rural/natural land, and international border access. These are proposed test cases, not findings that their specific neighbourhoods are deserts or oases.

Extend manual review to an island/coastal municipality such as Pargas and a bilingual/Åland case such as Mariehamn if they fall in the selected cohort. If not, retain a small technical fixture or extra QA study without changing the published top-100 selection.

### 15.2 Review protocol

1. Select at least 12 locations in each initial municipality, stratified across predicted access bands, population contexts, and coverage states. Include border/bridge cases and places where the prediction is uncertain.
2. Check source-listed amenities against authoritative local information where available. A disagreement is not automatically a model error: identify stale POIs, missing POIs, classification mistakes, route errors, or a weighting choice.
3. Inspect at least five walking paths per municipality, including a barrier case. Use independently checked pedestrian access, rather than comparing two APIs that reuse the same faulty source without noticing.
4. Review proposed oases for actual category diversity, grocery access, free public community space, and public entrances.
5. Ask a small group of local reviewers whether the explanation matches what the map measures. Agreement about an area’s desirability is not the test.
6. Record each discrepancy as a reproducible case with place IDs, snapshot/model version, expected interpretation, and resolution.

Known local examples should validate the model; do not manually boost a famous city centre or lower a disliked district to make the map look intuitive.

### 15.3 Sensitivity analysis

Rerun the pilot with walking speeds of 60/80/90 m/min, ±20% category-weight perturbations with weights re-normalised globally, poor-access cutoffs around 20/25/30, oasis score thresholds around 65/70/75, density thresholds of 50/100/200, and one versus multiple cell origins. Faster profiles require sufficient halo/network coverage.

Report:

- Share of assessed residential cells changing access band.
- Estimated resident mass changing desert status.
- Oases that are robust versus threshold-sensitive.
- Differences due to population-allocation support.
- Outcomes for low-density inhabited villages and new residential areas absent from older source data.

Publish the chosen configuration and rationale once reviewed. Preserve a model version whenever weights, taxonomy, routing assumptions, or classification rules change. Do not market the index as an objective or official deprivation measure.

## 16. Required tests and release gates

Tests should verify important behaviour and mathematical/geographic invariants. Avoid snapshot tests that merely copy a large implementation output without checking its meaning.

### 16.1 Model and taxonomy tests

| Case | Expected result |
|---|---|
| Decay at 0, 5, 15, 30, and beyond 30 minutes | 1, 1, 0.5, 0, 0; continuous and non-increasing between breakpoints |
| All groups fully satisfied at short distance | Score 100, subject to precise configured choice targets |
| Only food/drink present, even hundreds of venues | At most its 15-point group weight; no oasis |
| Grocery missing but other groups strong | Overall score may be strong; no oasis badge; grocery gap stays visible |
| One library in three sources | One physical community facility; no multiplied score or oasis distinct-place count |
| One place has multiple entrances | Best valid route retained; one choice slot per place/category |
| Twelve services share one PTV physical channel | One physical place, with reviewed eligible category functions |
| Two cafés in the same mall | Remain distinct if evidence shows different businesses |
| Closed/disused and web-only services | Excluded from ordinary eligible physical amenities |
| Optional source unavailable | No weight renormalisation; limited/unknown handling rather than fabricated zeros |
| Unknown versus beyond-cutoff | Different statuses and UI text; no NaN/Infinity in public JSON |
| Equal-score candidates | Deterministic tie break and repeatable output |

### 16.2 Geographic and population tests

- A shop across an unbridged river must not have a short walking route.
- Adding a valid bridge changes the route; a geometric road crossing at a different level does not.
- Nearest segment connectors cannot jump across water, barriers, or restricted land.
- Car one-way and walking restrictions are interpreted separately.
- A valid service just outside a target municipality contributes exactly as an equivalent internal service.
- A service outside the top-100 cohort still contributes within the buffer.
- The halo result matches a larger-domain reference on sample border origins.
- A distant island component remains in analysis; a ferry-dependent area is flagged, not attached by an imaginary walk.
- Oasis clustering cannot merge two riverbanks merely because points are close in Euclidean distance.
- Nearest oasis time uses the nearest qualifying access anchor, not its label centroid.
- A 1 km source grid corresponds to 16 aligned 250 m children before clipping.
- Allocated plus unallocated population equals each source-grid count, including cross-municipality fragments.
- Cropping the top-100 display does not redistribute outside residents into it.
- No municipal or national total is obtained by summing repeated source-parent counts.
- Equivalent terrace geometry split into individual houses versus a whole row gives comparable total support; dwelling counts are not copied onto all parts.
- An apartment block with missing floors is not forced to one storey, and an area field already covering all storeys is not multiplied again.
- Adding well-tagged OSM buildings to an incomplete parent does not silently push all residents into them; fallback/unallocated status remains visible until support is adequate.
- A registry point and its matched OSM footprint are one support entity, with explicit handling of one-to-many matches.
- A building completed after the population reference date does not absorb an earlier population total without a temporal-mismatch flag.
- Housing-type allocation weights have comparable units; missing versus explicitly zero dwellings remain distinguishable.
- Low-density homes remain inhabited context; confirmed empty forest/farmland does not become a residential desert.
- Coastline fragments, municipal enclaves, geometries with holes, Åland names, and coordinate transformations are covered by small fixtures.

### 16.3 Source-contract and frontend tests

Use small retained API/schema fixtures for changing providers, pagination, deleted records, errors returned with HTTP 200, missing IDs, absent language fields, and incorrect CRS. Live smoke tests should be rate limited and separate from deterministic unit tests.

Frontend integration tests must cover search, municipality selection, all views/categories, map selection, detail loading, unknown states, permalink reload, locale switching, mobile panel operation, keyboard-only use, WebGL failure, stale manifests, tile failure, and nested-path hosting. Check that library bundles and requests contain no source API secrets.

Verify cell detail numbers against the exact release manifest, not an independently rebuilt dataset. Automated accessibility checks are useful; manually test focus, screen-reader detail flow, and colour/pattern interpretation as well.

### 16.4 Publication gates

A release can be promoted only when:

1. The cohort contains exactly 100 valid, uniquely coded municipalities, with a recorded population reference and boundary vintage.
2. Required source snapshots are complete, or documented previous complete snapshots are reused with appropriate flags.
3. Population conservation, score bounds, routing invariants, stable-ID checks, and schema validation pass.
4. The normalised counts and distributions pass review thresholds against the last accepted release. Unexpected changes produce a reviewable diff.
5. Every target municipality has a summary, coverage state, and either valid results or a clearly visible not-assessed state.
6. Required manual pilot cases have been resolved; unresolved evidence limitations suppress claims rather than disappearing.
7. Attribution, source-compatible download package, methodology, and quality report match the release.
8. Tiles and detail shards pass integrity checks, and CDN/range/CORS/base-path smoke tests pass.
9. The frontend works with the published schema and has a successful last-known-good fallback.

It is acceptable to show a municipality as limited-data while collecting better evidence. It is not acceptable to claim all 100 have comparably reliable resident rankings simply because every map tile was generated.

## 17. Pipeline stages and operational workflow

Implement restartable stages with input/config hashes and deterministic outputs. A change to a taxonomy must invalidate normalisation and downstream results; a map colour change should not recompute nationwide routes.

| Stage | Inputs | Outputs | Main failure gate |
|---|---|---|---|
| `discover` | Source metadata, source registry | Current schemas, availability, chosen years, cohort proposal | Unsupported schema or incompatible year |
| `fetch` | Selected source URLs/keys | Immutable raw snapshots, manifests, hashes | Partial pagination, failed integrity, missing required snapshot |
| `normalise` | Raw sources, taxonomy | Places/functions, source links, merge audit | Invalid geometry, excessive ambiguity, unexpected category loss |
| `prepare-geo` | Boundaries, grids, land cover/buildings | Domains, cells, context, origins, population support | Misalignment, invalid masks, inconsistent CRS |
| `build-network` | OSM roads/paths, routing profile | Graph/components, entrance/origin connectors | Invalid topology/costs, excessive snapping failure |
| `score-access` | Graph, eligible category destinations | Top-K evidence and origin/cell scores | Algorithm mismatch, missing category state |
| `detect-oases` | Qualifying anchors, graph | Hub membership, marker/outline, hub travel times | Circular model or invalid connectivity |
| `summarise` | Access, population, boundaries | Resident estimates and area/municipality summaries | Conservation or denominator error |
| `validate` | All analytical outputs | Machine-readable report and human-readable diff | Required gate failure |
| `export` | Validated outputs | Tiles, detail shards, indexes, notices, release manifest | Missing features/artifacts/schema mismatch |
| `promote` | Complete immutable release | Updated current-release pointer | Broken production-like smoke checks |

Provide a single documented command to build a small fixture/pilot and another to build the selected cohort. The precise CLI naming should follow the repository. Make “build” separate from “promote”; completing local data processing must not automatically alter production.

### 17.1 Update and deletion semantics

- Amenity and routing snapshots monthly to start. Refreshing once per day does not make population data daily.
- Rebuild population and the annual cohort after the official update has been checked; publish an edition change rather than silently replacing the comparison group.
- Record source data dates individually; `built_at` is not the date every record was observed.
- Use source-specific deletion/operational semantics. Only infer removal from a complete replacement snapshot or a documented deletion feed.
- Keep stale-source policy explicit. A proposed starting rule is to flag amenity snapshots older than 90 days; this is not a guarantee that younger records are correct.
- Maintain source/key availability and expiry checks. Alert maintainers on a failed scheduled build while continuing to serve the accepted release.

### 17.2 Atomic release and rollback

Publish to a new immutable release path, validate files and URLs, then atomically update a small `current.json` pointer. Clients resolve the pointer once and use the pinned manifest and artifact URLs for the session. This prevents tiles from one release being combined with details from another.

Keep at least two previous successful releases and their manifests/quality reports. Rollback changes the pointer to an accepted previous version. Long-cache immutable assets; use short caching for the pointer. Include schema/model compatibility checks in the frontend and a useful fallback if a newer schema is unsupported.

Raw snapshots and intermediate graphs need a retention policy with storage costs and source licences considered. At minimum preserve the evidence needed to reproduce published editions, manual corrections, model versions, and release manifests.

### 17.3 Observability

Record stage timings, peak memory, bytes downloaded, input/output counts, per-municipality/category counts, snapshot ages, graph/component statistics, origin failures, estimated assessed residents, tile sizes, release size, and reasons for any withheld metric. Log IDs and public operational metadata; do not log API credentials or precise end-user locations.

Keep correction records reviewable and reversible. A missing-place report should identify the source/cell/release, not silently patch a colour on the map. Prefer correcting the upstream source where appropriate, with local overrides used as explicit temporary evidence.

## 18. Licensing, privacy, and source attribution

This section is a concrete source/deployment requirement, not a claim that a legal review has already been completed.

- Display OpenStreetMap attribution with a link to its copyright/licence page, plus required credits for the basemap and other sources.
- Maintain individual source licences and dates: Statistics Finland, NLS, Kirjastot.fi, LIPAS, Syke, and PTV as applicable. PTV’s CC0 status does not remove obligations from the other sources.
- Treat OSM-derived amenity/network databases and cross-source merges carefully. Separate tables are useful for provenance, but do not automatically make a linked/merged database “independent” under the ODbL. OSMF distinguishes derivative and collective databases and produced works [S14].
- Plan for a source-compatible public database/download offer for the OSM-derived portions and document how the combined database’s share-alike and attribution obligations are met. Do not simply label all generated files “CC BY” or assert that a computed index is exempt.
- Check licence compatibility for the intended merge/distribution. If a particular supplement cannot be included in a compliant merged downloadable database, use an independently assessed separate layer or exclude that supplement; do not assume bytewise separation resolves the issue.
- Do not bundle paid 250 m population data, expose restricted counts through tiles, or publish derived fine-area values beyond its agreement. Retain the open-data route as the baseline.
- Publish only suitable aggregated population outputs. Do not expose inferred building occupancy, source-system contact-person data, or personal staff details.
- Optional geolocation stays in the browser to select precomputed data. Do not persist coordinates, search strings, or location-specific analytics by default. Treat location permissions and any external map/search requests in the host’s normal privacy disclosure.
- Sanitize source names/descriptions as text; validate source URLs and disallow script URLs. Treat external feed text as untrusted content.
- Store credentials in build-time secrets; authenticate correction/admin operations if later introduced. Production data storage should be read-only to visitors.

## 19. Phased coding-agent work packages

Each package should produce a reviewable change and a concise completion note listing behaviour, validation, and remaining evidence gaps. Build a functioning vertical slice early; avoid delivering only a visually convincing mock with fabricated scores.

### WP0 — establish independent contracts and inspect the host separately

**Map-builder tasks:** read this workspace's instructions; establish the independent module, preview, schemas, source/licence inventory, versioned model and handoff. Confirm the current 100-municipality selection programmatically. **Integration-agent tasks:** inspect Kotihiiri framework, routing/base path, map dependencies, styles, locale handling, CI, hosting, CSP, analytics and available secrets; identify the integration page and report its host contract. The map builder does not inspect secrets or modify the host to do this work.

**Done:** documented host adapter, model/source schemas, selected pilot, reproducible development entry point, and a clear statement of which live data connectors are available. Missing PTV credentials do not block fixture-based implementation.

### WP1 — trustworthy inputs and a minimal model

**Tasks:** implement StatFin metadata/query adapter, boundary acquisition, official population-grid adapter, OSM extraction including building tags, Ryhti open building snapshot adapter, specialist connectors, source manifests, taxonomy, and deduplication. Audit actual dwelling/area/type coverage; keep an OSM-only fallback available. Use a small synthetic walking fixture and a compact real pilot extract. Build a source-health report before creating polished map styling.

**Done:** repeatable normalised places, all-source provenance, top-100 cohort file, population-grid validation, and tested classifications. Partial feeds cannot masquerade as complete results.

### WP2 — walking-access vertical slice

**Tasks:** map builder generates aligned access cells and valid origins, builds the graph, implements bounded exact reference routing and category scoring, and exports a small tile set and cell details into a standalone preview. The integration agent mounts the supplied module in the actual host using the documented adapter.

**Map increment done:** selecting a real pilot cell shows source-backed places and walking-based results, with clear population resolution and unknown states; at least one real river/bridge and municipal-border case passes in the standalone preview. Synthetic tests alone do not satisfy this gate. **Integration increment done:** search and a shareable selection work inside Kotihiiri, verified by the integration agent. Neither increment silently stands in for the other.

### WP3 — oasis, density, land context, and summaries

**Tasks:** implement oasis qualification/clustering and nearest-hub travel times; integrate land masks and residential-support rules; implement housing-type/dwelling/size allocation with dated evidence, population conservation, uncertainty/fallback rules, need view, municipality summaries, and coverage withholding. Compare footprint-only and type-aware estimates during calibration.

**Done:** residential deserts, oases, natural land, farmland, water, non-residential land, and unknown areas remain distinct; the three product views explain their own measures. Resident estimates never repeat the source count across children.

### WP4 — pilot validation and production-quality interface

**Tasks:** complete the five-municipality audit, sensitivity study, mobile/text alternatives, Finnish/Swedish/English handling, styling, selected-area explanations, attribution, error handling, and performance measurements.

**Done:** map builder resolves or qualifies audit issues, freezes thresholds/source/taxonomy decisions and verifies the standalone module. Integration agent verifies the host page's accessibility and realistic-device behaviour. International/island limitations are documented in the affected results.

### WP5 — all 100 municipalities

**Tasks:** regionalise processing; benchmark and optimise measured bottlenecks; complete all-source snapshots and national outputs; inspect count changes and outliers; validate tiles and CDN delivery; produce downloadable methodology/data and quality reports.

**Done:** every selected municipality loads and has a truthful coverage state; all publishable summary metrics meet the stated evidence rules. Nationwide performance is measured rather than extrapolated from central Helsinki alone.

### WP6 — release and maintenance handover

**Map-builder tasks:** prepare production data/module artifacts, compatibility notes, quality reports, refresh/rollback tooling and maintainer runbook. **Integration-agent tasks:** configure the approved serving origin and host CSP/base paths, run actual-host smoke tests, deploy the integration, verify atomic promotion/rollback and connect operational ownership. Agree credentials/refresh ownership explicitly; no browser API keys and no Kotihiiri deployments from this workspace.

**Done:** the established website displays the map successfully; a failed refresh leaves it serving the accepted data; a maintainer can reproduce, inspect, promote, and roll back a release without editing pipeline internals.

## 20. Effort, compute, and cost planning

### 20.1 Scope-based effort estimate

For experienced developers using coding-agent assistance, a reasonable product-level planning allowance is **several weeks**, with source access, geographic edge cases, and review driving uncertainty. The allowances cover both the map-building and integration roles; host inspection/integration belongs to the separate Kotihiiri agent and can overlap independent pipeline/module work. A rough breakdown is:

| Work | Engineering effort allowance |
|---|---:|
| Host inspection, schemas, source spike | 1–3 days |
| Input adapters, taxonomy, provenance, deduplication | 3–6 days |
| Walking graph, origins, bounded access model | 4–8 days |
| Oasis, land/population handling, summary statistics | 3–6 days |
| Embedded UI, mobile/accessibility, explanation and locales | 3–6 days |
| Pilot calibration, nationwide scaling, release/runbook | 4–8 days |

These are implementation allowances, not a guaranteed calendar schedule or a claim about coding-agent speed. Reuse from the host can reduce work; API access, ambiguous data, and local review can add calendar delay. A credible prototype can arrive earlier than a defensible national public release.

### 20.2 Compute starting point

Prototype with a few regional extracts and measure. An initial pilot worker might use 4–8 vCPU, 16–32 GB RAM, and tens of GB of scratch disk. A full build may justify 8–16 vCPU, 32–64 GB RAM, and 100–250 GB of temporary disk, but these are capacity reservations to test, not measured requirements. Streaming, raster windows, regional chunks, and cached snapshots should keep requirements bounded.

Do not assume a default hosted CI runner has enough RAM/disk for a full national graph/raster build. CI can validate code and promote artifacts while a separate scheduled worker handles large data stages.

### 20.3 Cost model

Separate these costs in a measured budget:

- Build-worker runtime and stored source/intermediate snapshots.
- Published tile/detail archive storage.
- CDN bytes and object/range requests; PMTiles does not eliminate GET requests.
- Basemap/search provider traffic, if an external provider is selected.
- Monitoring and occasional source/correction maintenance.
- Optional paid detailed population data and its redistribution terms.

Use measured archive sizes, first-view/pan traffic, active map sessions, and refresh runtimes to estimate monthly cost. Obtain current provider prices during implementation; this plan does not assume a particular free tier or quote stale monthly prices. A static-delivery architecture avoids the need to pay for a live routing/database server simply to display results.

## 21. Main risks and responses

| Risk | Consequence | Required response |
|---|---|---|
| Uneven OSM coverage | False-looking deserts | Specialist supplementation, independent audits, visible limited-data state |
| 1 km population presented as 250 m truth | Misleading density and resident statistics | Preserve source resolution; label/conserve estimates; withhold precise claims when support is inadequate |
| Coarse/old residential evidence | New homes erased into countryside | Residential-support overrides, source dates, uncertainty state, local QA |
| Density used as a hidden access penalty | Large populations appear poorly served regardless of distance | Keep access and resident need separate |
| Restaurants dominate counts | Nightlife districts become universal oases | Category weighting, saturation, grocery/community qualification |
| Municipal clipping before routing | Artificial border deserts | Buffered cross-boundary graph and destination acquisition |
| River, island, private-path or ferry errors | Impossible short walks | Topological network, tested connectors and explicit profile exclusions |
| PTV v11 implementation | Near-term integration rewrite | Use v12; verify production schema and build-time key |
| Provider outage/deletion misinterpretation | Sudden artificial access collapse | Complete snapshots, stale reuse, change gates, accepted-release fallback |
| Database licence assumptions | Incompatible public distribution | Provenance plus a documented source-compatible publication design |
| Nationwide routing/tiles built naïvely | Slow builds and unusable mobile map | Bounded queries, regional chunks, overview/detail layers, measured budgets |
| “Fun” labels read as social judgement | Distrust or stigmatisation | Neutral descriptions, transparent method, optional playful wording, correction route |
| Model changes presented as real-world improvement | False trends | Versioned models; hold change claims until like-for-like comparisons exist |

## 22. Agent kickoff brief and final definition of done

The following can be used as the first implementation instruction:

> Work only in the independent `amenity-map` workspace. Build the pipeline and a framework-neutral, embeddable Finnish Amenity Map module plus a local preview. Its eventual destination is kotihiiri.eu, but a separate coding agent owns all changes to https://github.com/Savvyboi/kotihiiri and the live website. Do not modify, branch, push or deploy that repository/site. Maintain the explicit module/data contract and handoff in §0 and `docs/INTEGRATION.md`; provide the integration agent with compatible artifacts, schema/model versions, URLs to configure, lifecycle/locale/state APIs, worker/CSP requirements, verification evidence and outstanding gates. Implement WP0–WP2 first, with real source acquisition and clearly separated fixtures. Follow the methodology and publication gates; withhold real access conclusions until routing and source evidence support them. Continue independent map work while host integration proceeds elsewhere. Report map readiness separately from host integration and public-release readiness.

The project is complete when:

Completion below is **joint product acceptance**. The map builder supplies evidence for its artifacts; the integration agent supplies evidence for Kotihiiri embedding, hosting, deployment and actual-host checks. A local preview or handoff-ready module does not mean the live website is integrated or the national index is validated.

- The established website embeds the map without a framework rewrite or broken navigation/styles.
- Exactly the selected 100 municipalities are available, with annual selection and boundary dates recorded.
- All eligible nearby amenities contribute across municipal boundaries; results are based on tested walking paths.
- Oases require a useful mix of amenities; poor-access residential areas are distinguished from natural land and countryside.
- Density and resident exposure are shown transparently at an appropriate evidence level.
- Every selected area can explain its result with source-backed category evidence and understandable uncertainty.
- The UI works on mobile, by keyboard, and through a usable text alternative.
- All source and derived-data obligations are reflected in attribution and publication artifacts.
- All required checks pass; local/pilot audits and performance measurements are retained.
- Data refresh, atomic promotion, and rollback work, and a failed source update cannot silently turn the country into an amenity desert.

## 23. Primary references and research limits

All links below were consulted on 18 November 2026. Recheck availability, API schema, source vintage, and terms when implementing. The table distinguishes source documentation from this plan’s own proposed methodology.

| Ref. | Primary documentation | Supports |
|---|---|---|
| S1 | [StatFin 11ra table](https://pxdata.stat.fi/PxWeb/pxweb/en/StatFin/StatFin__vaerak/11ra.px/), [current JSON metadata](https://pxdata.stat.fi/PxWeb/api/v1/en/StatFin/vaerak/11ra.px), [PxWeb API guide](https://statfin.stat.fi/api1.html) | Annual municipality population, current dimensions/codes, API workflow |
| S2 | [Population grid data 1 km × 1 km](https://stat.fi/en/services/statistical-data-services/geographic-data/population-grid-data-1-km) | Official open grid resolution, inhabited-grid scope, available years, interface addresses |
| S3 | [Grid Database](https://stat.fi/en/services/statistical-data-services/geographic-data/grid-database), [250 m statistical grid geometry](https://stat.fi/en/services/statistical-data-services/geographic-data/statistical-areas/grid-net-for-statistics-250-m) | Paid detailed data versus grid geometry |
| S4 | [Statistics Finland terms of use](https://stat.fi/en/about-us/get-to-know-statistics-finland/legislation/terms-of-use) | Open-data licence and attribution |
| S5 | [NLS administrative areas, vector](https://www.maanmittauslaitos.fi/en/maps-and-spatial-data/datasets-and-interfaces/product-descriptions/division-administrative-areas-vector) | Boundaries, scales, names/codes, update cycle, source terms |
| S6 | [Statistics Finland municipal statistical areas](https://stat.fi/en/services/statistical-data-services/geographic-data/statistical-areas/municipality-based-statistical-units) | Boundary-source alternative and interface addresses |
| S7 | [Geofabrik Finland download](https://download.geofabrik.de/europe/finland.html) | OSM extract formats and timestamps |
| S8 | [PTV v12 release announcement, 10 November 2026](https://kehittajille.suomi.fi/ajankohtaista/palvelutietovarannon-version-12-hakurajapinta-valmis), [v12 technical guide](https://kehittajille.suomi.fi/palvelut/palvelutietovaranto/ptv-tietojen-hyodyntaminen-ja-integraatiot/tekninen-dokumentaatio-integraation-toteuttajalle-versio-12), [key guide](https://kehittajille.suomi.fi/palvelut/palvelutietovaranto/ptv-tietojen-hyodyntaminen-ja-integraatiot/tekninen-dokumentaatio-integraation-toteuttajalle-versio-12/api-avaimen-kayttoohje-ptv-rajapintaversio-12), [production API reference](https://docs.palvelutietovaranto.suomi.fi/api-documentation/v12/) | Production v12, v11 transition, CC0 content, credentials and gateway |
| S9 | [Kirjastot.fi API v3 documentation](https://api.kirjastot.fi/v3-doc.html) | Directory scope, formats, pagination, languages and licence |
| S10 | [LIPAS official repository](https://github.com/lipas-liikuntapaikat/lipas), [v2 data-model guide](https://github.com/lipas-liikuntapaikat/lipas/blob/master/docs/api-v2.md), [University of Jyväskylä project description](https://www.jyu.fi/en/node/129134/lipas-liikunnan-paikkatietojarjestelma) | Facility API/model, status, categories, licensing and source-hosting guidance |
| S11 | [Syke downloadable datasets](https://www.syke.fi/en/environmental-data/downloadable-spatial-datasets), [CORINE 2024 metadata](https://metatieto.ymparisto.fi/geonetwork/srv/api/records/%7B65682849-C05E-4E7C-9C1C-1C94378BB166%7D), [Syke licence terms](https://www.syke.fi/en/environmental-data/use-license-and-responsibilities) | Land-cover options, national raster availability and dataset-specific terms |
| S12 | [Syke urban–rural classification explanation](https://www.ymparisto.fi/fi/rakennettu-ymparisto/kaupunkiseudut-ja-kaupungistuminen/kaupunki-maaseutuluokitus), [metadata](https://ckan.ymparisto.fi/dataset/kaupunki-maaseutu-luokitus-ykr) | Context classification, administrative independence and 2018 reference conditions |
| S13 | [NLS Topographic Database](https://www.maanmittauslaitos.fi/en/maps-and-spatial-data/datasets-and-interfaces/product-descriptions/topographic-database), [GeoPackage delivery](https://www.maanmittauslaitos.fi/en/geopackage) | Optional building/water/context support; not a promise of residential floor-area or occupancy fields |
| S14 | [OSM copyright/licence](https://www.openstreetmap.org/copyright), [attribution guidelines](https://osmfoundation.org/wiki/Licence/Attribution_Guidelines), [collective-database guideline](https://osmfoundation.org/wiki/Licence/Community_Guidelines/Collective_Database_Guideline_Guideline), [produced-work guideline](https://osmfoundation.org/wiki/Licence/Community_Guidelines/Produced_Work_-_Guideline) | ODbL, attribution and distribution distinctions |
| S15 | [OSM tile-use policy](https://operations.osmfoundation.org/policies/tiles/), [public Nominatim policy](https://operations.osmfoundation.org/policies/nominatim/) | Why production tiles/search must have a deliberate suitable delivery plan |
| S16 | [MapLibre PMTiles example](https://maplibre.org/maplibre-gl-js/docs/examples/pmtiles-source-and-protocol/), [PMTiles MapLibre integration](https://docs.protomaps.com/pmtiles/maplibre) | Browser-side vector archive integration |
| S17 | [Creating PMTiles](https://docs.protomaps.com/pmtiles/create) | Supported tiling/conversion workflow |
| S18 | [PMTiles cloud-storage requirements](https://docs.protomaps.com/pmtiles/cloud-storage) | Range requests, CORS and request-cost considerations |
| S19 | [WCAG 2.2](https://www.w3.org/TR/2023/REC-WCAG22-20231005/), [non-text contrast explanation](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast) | Accessibility target and meaningful visual cues |
| S20 | [pyosmium](https://docs.osmcode.org/pyosmium/latest/), [igraph](https://python.igraph.org/en/stable/), [GeoPandas](https://geopandas.org/en/stable/docs.html), [Rasterio](https://rasterio.readthedocs.io/en/stable/) | Suggested processing-tool documentation |
| S21 | [Ryhti open services and bulk packages](https://ryhti.syke.fi/en/front-page/services/), [open/public building-field specification, 27 May 2026](https://geoportal.ymparisto.fi/meta/julkinen/dokumentit/Ryhti_rakennustiedot_EN.pdf), [building dataset metadata](https://ckan.ymparisto.fi/fi/dataset/rakennetun-ympariston-tietojarjestelman-rakennustiedot) | Open building attributes, access distinction, source quality and national acquisition options |
| S22 | [OSM building types](https://wiki.openstreetmap.org/wiki/Key:building), [building levels](https://wiki.openstreetmap.org/wiki/Key:building:levels), [dwelling counts](https://wiki.openstreetmap.org/wiki/Key:building:flats), [building parts](https://wiki.openstreetmap.org/wiki/Key:building:part) | Building geometry/type/floor/unit semantics; not a guarantee of Finnish completeness |
| S23 | [NLS Topographic Database API technical description](https://www.maanmittauslaitos.fi/en/maastotietokannan-kyselypalvelu/tekninen-kuvaus) | Building-use/height classes and API access requirements |

**Research limits:** source pages, StatFin metadata, the Ryhti open-building attribute table and advertised collection listing were inspected; no national data acquisition, host-repository audit, routing benchmark, coverage audit, or live authenticated PTV integration was performed. Building-field completeness and within-grid population accuracy have not been measured. The specific thresholds, oasis definition, housing priors, sampling/allocation rules, halos, deployment architecture, and schedule are this plan’s recommendations. They need implementation and the stated validation before public claims. The retrieved WFS documentation establishes the advertised service, but actual layer names, schemas, record counts, and pagination still need connector-level verification.




