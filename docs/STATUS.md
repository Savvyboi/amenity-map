# Implementation status

**Final 24 November review:** `candidate-noise-20261124.json` selects `platform-vector-6aef9b80f37acf8bc868`, including all earlier increments and the verified national road/rail day/night source on 383,020 H3 identities. Brotli allocation is **514.9 MB active / 655.6 MB retained**, with complete original 0.7.0 rollback. All **185 Python / 103 JavaScript tests**, TypeScript, 36,424 exact vector tiles and final real-loader preflight (**89 requests; 40 native range archives**) pass. The archive gate remains below 15 MB through a pinned lossless gzip fallback, with exact geometry/data. Current/default/original candidate pointers remain untouched; no public deployment or upload occurred. National daycare/nature source studies are complete, with precise remaining data/entrance gates. Full scores, semantic street observations and fine nighttime illumination remain unavailable. [Final handoff](workstreams/data-followons-2026-11-24.md).

## Latest local data review · 24 November 2026

New named pointer **`candidate-data-20261124.json`** selects **`platform-vector-70460e2f6446b12264db`**. Three explicitly authorized GPT-6.2 Sol subagents supplied independent increments, completed and integrated by the primary agent. Matched local-network GTFS now covers all 20 cities on 24 November; official-service estimates retain all 383,020 H3 IDs with scoped missingness; six enriched cities have real summer 10 m NDVI and distinct night/Helsinki day-noise evidence; a separate Atlas spatial sidecar supplies compatible housing/LIPAS/Ryhti/environment joins. Existing 104-field workspace, 11 histories and unsupported native housing/rent geography remain intact. Full scores remain unavailable.

The Brotli review package is **511.4 MB active / 652.2 MB retained**, including the complete 0.7.0 rollback graph. This uses the under-1 GB fallback and exceeds the aspirational 500 MB active target by 11.4 MB. **164 Python tests / 103 JavaScript tests**, TypeScript, isolated build, all 36,424 tiles, exact 383,020 H3 IDs, and real Brotli HTTP loaders/ranges pass. Four real images received transient technical checks; zero road images passed semantic analysis. National population/field acceptance, wider source coverage, fine nighttime scenes and a local/free semantic backend remain open. No deployment, upload, push, account change or public activation occurred. All original pointers, sources, caches and immutable editions remain preserved. [Complete current evidence, measurements, commands and gaps](workstreams/data-increments-2026-11-24.md).

The following sections are retained historical handoffs and their original measurements.

## Delegated implementation round · 0.7.0 candidate

21–24 November 2026. Three user-authorized **GPT-6.1 Sol** subagents implemented production packaging, HSL transit expansion and analysis-only road imagery tooling in separate paths. The primary agent integrated the HSL supplement, added bounded tile-network recovery and updated the main plan. No other subagent model was used. Current/candidate pointers and previous immutable data remain preserved.

The new review pointer **`public/data/platform-live/candidate-next.json`** selects **`platform-vector-6e2e4619313b4ed8ce27`**. It adds source-specific HSL observations on **13,098 exact H3 identities** in Helsinki/Espoo/Vantaa. HSL is Saturday **2026-11-21**, distinct from the retained Föli Friday baseline. Every supplement row and metric/date definition is checked against compact tile indexes before staging. HSL remains uncalibrated neutral context with zero default weights; complete scores stay unavailable. Exact-origin joins and finite/null/zero semantics are checked. All **383,020 H3 fragments** and **3,018 Atlas identities** pass the actual offline loader; all 20 archives decode without missing identities and total **116,069,852 bytes**. Source and offline-build evidence: [transit-expansion.md](workstreams/transit-expansion.md).

Production inventory **`production-171c43dfe44d4f06908f134f`** measures **3,103,902,062 active bytes / 3,123,459,857 retained bytes**, plus a conservative 189-byte activation version. This passes the 4/5 GB map gates. The inventory uses exact existing object keys and local pointer snapshots; it makes no payload copies or cloud changes. Its real HTTP preflight exercised the application loaders, Atlas history/evidence and ranges from all 20 archives. Actual account storage/monthly operations remain unverified. See [production-packaging.md](workstreams/production-packaging.md).

Road-vision tooling is isolated under `pipeline/street_vision/`; [street-vision.md](workstreams/street-vision.md) records deterministic road sampling, metadata selection, transient byte handling, result identities and coverage. Plans/targets are **not** analyzed photos. No real street photographs or VLM observations are claimed. Final sampling receipts distinguish full bins, proportional partial-tail selection, omitted road length and null imagery coverage.

**Final verification, 24 November:** **94 JavaScript tests, 141 Python tests and seven actual-host tests pass**. TypeScript, the emitted package check and build pass; Astro checks 89 files without diagnostics and the configured nested-base demo build produces 1,113 pages. The actual 0.7.0 host renders HSL overview/detail with one canvas, preserves lens/city/metric/camera through English → Swedish navigation, and fits a 390 px viewport (375 px document width). No warnings/errors were observed in this focused browser review; this does not establish physical-device, comprehensive screen-reader or production-CDN acceptance.

The final six-city street-plan receipt is `artifacts/street-vision/real-baseline-f8a0c2691430d40fb622.json`, independently verified in `verification-b2fb6be74a12a0f5ccaf.json`. It matches the final source/config, 33,550.834 km and 1,342,034 targets, with **zero selected/analyzed images** and null vision/confidence. The bounded source CLI resumes across repeated runs and counts only new analyses. Detailed final package/host/browser evidence is in [platform-delivery.md](workstreams/platform-delivery.md). Production origin/account/device/accessibility, real imagery/backend access and independent data/model gates remain open. No activation, push or deployment occurred.

## Analysis-only imagery and free-tier storage constraints

21 November 2026. The user ruled out stored street-photo thumbnails and set a target of **four well-chosen photos per 100 m of road (40/km)** for analysis. New `config/production-budget.v1.json` records this override to the original per-H3 photo sampling reference, transient image processing, retained derived/source/confidence records, **4 GB active map**, **5 GB retained map**, and **8 GB whole-account** storage targets. Imagery acquisition/VLM sampling is still unimplemented; this is policy and budget enforcement, not a claim of photo analysis completion.

The enhanced storage audit passes for **3.095 GB active / 3.115 GB retained**, supports a failing `--check-budget` gate and accepts a measured `--other-cloudflare-bytes` value for account accounting. Without that input the live account remains explicitly unverified. [STORAGE.md](STORAGE.md) supersedes the earlier 5–10 GB serving / 20–40 GB online-retention allowances and documents current official Cloudflare limits. The full historical host build's 22,038 pages exceed Pages Free's file limit; use the existing static R2/custom-domain architecture and count other public/private bucket usage before claiming free-tier fit. No deployment or source/model data changed.

## Browser delivery corrections and storage audit · module 0.6.2

21 November 2026. Browser testing exposed two failures missed by the Node delivery receipt: full vector fill colours compared a typed number with null, and the range source called native fetch with a source-object receiver. Both now have reproducing regression tests and fixes. **82 JavaScript tests**, TypeScript and the package checks/build pass. The standalone real vector candidate renders with one canvas and a hidden error status; its 390 px professional layout has no horizontal overflow. Actual-host follow-up is recorded in [workstreams/platform-delivery.md](workstreams/platform-delivery.md). This is not real-device memory or public-data/model acceptance.

`npm.cmd run audit:storage -- --verify` verifies the selected serving graph and writes `artifacts/storage-audit.json`. The selected amenity + platform candidate uses **3,095,114,684 bytes (3.10 GB)**. Retaining the prior platform pointer/edition and original pilot uses **3,114,672,479 bytes**, deduplicated. The development workspace is about **39.45 GB**, including source/index caches and duplicate/old outputs. [STORAGE.md](STORAGE.md) distinguishes measured data from a **5–10 GB** full-feature serving allowance, backup/build allowances and an optional **38.6–102.9 GB** thumbnail scenario. No cleanup, pointer activation or remote deployment occurred.

## Vector delivery candidate · module 0.6.0

The local candidate `platform-vector-3d6be5f9cd9402aba692` integrates the peer's real core20 and environmental bundle with 20 genuine PMTiles v3 archives, native r8 overview/r9 detail, source-specific raw measures, neutral CORINE/Lden context and lazy evidence. All 383,020 source identities survive offline decoding of 36,424 tiles. Archives total 115,581,103 bytes; largest 14,155,658 bytes, below the 15 MB city assertion. Incomplete composites remain unavailable. The original 0.5.0 current pointer/releases remain unchanged pending browser/mobile acceptance.

The optional geometry-bound Atlas workspace brings 104 Paavo metadata fields, retained history, hierarchy, similarity, comparison and browser-local persistence beside the existing single canvas. Demographic measures remain neutral. New `map.camera` URL state preserves camera through locale routes. Legacy JSON APIs remain available at their original immutable locations.

80 JS tests, 103 Python tests, package checks/build and seven actual-host tests pass; Astro checks89 files without diagnostics and the configured demo build creates 1113 pages. The HTTP/Node receipt exercises80 city/resolution switches over two passes: 160 genuine partial archive requests, zero legacy H3 JSON requests, a 1,302,900-byte maximum platform-data step, at most 49,342 cached rows and 16 artifacts. This excludes browser/GPU and full amenity-runtime costs; it is not mobile acceptance. Windows Computer Use stopped because it could not determine the browser URL confidently enough for policy enforcement, so current vector visual/390px/device validation is outstanding. No push or deployment occurred. See [workstreams/platform-delivery.md](workstreams/platform-delivery.md).

## Real platform data and isolated host integration · 0.5.0

The shared release `platform-762ba1c4c5d092164111` contains real national Paavo data: **3,018 postal areas, 308 municipalities and 11 observed 2024 contextual indicators** on 2026 postal boundaries. Official FI/SV names support nationwide search; source suppression remains null. A demographic quality ranking is not inferred.

All **20 city backbones** use verified 2025 population grids and NLS 1:10,000 boundaries: **52,853 r8 + 330,167 r9 = 383,020 H3 fragments**. All 17 proposed livability indicators remain null. This is spatial backbone readiness, not core/enriched scoring or PMTiles readiness.

The real pointer/manifest/artifacts are hash-pinned, prepared offline from retained source receipts, and verified through the actual loader across every municipality and H3 resolution. The offline verification read 420 pinned resources, matched all 3,018 search identities and all 383,020 cells, and enforced the 16-entry cache limit. **59 JavaScript tests and 72 Python tests pass**, plus TypeScript checks. Source data is documented in [PRODUCTION-DATA.md](PRODUCTION-DATA.md).

The actual Astro host has a reviewable local integration in `integrations/kotihiiri/` on pinned current main. Seven host tests, a clean 89-file Astro check, the 22,038-page default build and a configured 26-page nested-base build pass. [KOTIHIIRI-HOST-AUDIT.md](KOTIHIIRI-HOST-AUDIT.md) records the architecture, URL configuration, static SVG fallback, scope and remaining deployment acceptance. No remote push or deployment has been performed.

Remaining work includes real livability service/network/daytime/environment/imagery/night-light indicators; calibrated score semantics; PMTiles and measured mobile transfer budgets; broader Atlas StatFin sources, history, hierarchy, comparison/persistence/content; and an accepted public data origin and rollout. National H3 JSON is approximately 279 MB and remains a development delivery. Current files and tests establish a real source slice without claiming the original specifications are fully complete.

## Unified platform foundation · module 0.4.0

Updated 20 November 2026. The package now provides one shared map platform for Amenity Access, Neighborhood Atlas and Livability, with professional and playful presentations. The local foundation adds shared state/layers and explicit synthetic Atlas/Livability integration fixtures. These fixtures are not real national postal statistics, official boundaries, populated H3 grids or verified satellite/street-vision results.

[PLATFORM-WORKSTREAMS.md](PLATFORM-WORKSTREAMS.md) splits shared interface/data/presentation work from Atlas production ETL, Livability core20/enriched6 pipelines and actual Kotihiiri integration. [INTEGRATION.md](INTEGRATION.md) replaces the amenity-only mount handoff with the unified lazy API and preserves legacy compatibility. Package preparation now includes recursive lazy assets/declarations, the fixture data and the workstream plan.

**Final local validation:** 48 JavaScript/TypeScript tests and 53 Python tests pass. The 0.4.0 build and emitted-package declaration check pass, including the lazy `/platform` subpath and compatibility root API. The built lazy entry also imports in plain Node, and its URL helpers preserve unrelated query/hash state. Vite reports a large standalone-preview chunk warning; the build succeeds, while production bundle/mobile budgets remain open.

Focused browser review verified one canvas across all three domains and both presentations, Åbo search, historical Atlas year selection, overlays, seven disabled enriched controls in a core city, English/Swedish locale changes, and a 390 px layout without horizontal overflow. Screenshots are retained at `artifacts/platform-review/playful-amenity.jpg` and `artifacts/platform-review/professional-atlas.jpg`. These are local interface checks, not full screen-reader, actual-host or independent data audits.

Existing amenity analytical releases and their evidence below remain the baseline. Real Atlas/Livability source acquisition, nationwide/statistical output gates, PMTiles, storage/content features and actual-host acceptance remain pending. No Kotihiiri checkout or live site has been modified or deployed here. The 0.4.0 transfer includes the new fixture data, lazy assets, nested declarations and updated handoff alongside the pinned existing amenity releases.

## Current regional corrections · module 0.3.1

Catalogue `cohort-2025-44292352a5a88f8f` covers **100 municipalities in 99 corrected PBF regions**: **852,350 display fragments**, including **6,938 withheld fragments**. Cohort references remain population 2025-12-31 / statistical boundaries 2026-01-01. The original `turku-raisio-terrain-cb5c7f4e769b` pilot remains separate and unchanged.

[CHANGELOG.md](CHANGELOG.md) records the seven review fixes: sidepath and seasonal exclusions, directional pedestrian access, conditional/closing gates, immutable catalogue publication, validated population cache/checkpoint inputs, and startup request supersession. Keyboard focus restoration and stricter lazy-evidence validation are also covered. Corrected regional results use `fi-walk-year-round-v0.2`; the original pilot retains its historical profile.

**Verification:** 75 tests pass (26 TypeScript / 49 Python), full build and emitted-package declaration check pass. Every regional artifact/detail passed the audit; **7,440 shared-cell comparisons** have zero score difference. All **126 same-source forward-Dijkstra category comparisons** pass. The actual frontend loader passed all **100 municipalities plus one lazy detail block each over local HTTP** in 26.88 s. Focused browser checks cover corrected-catalogue rendering, keyboard focus, category/list selection, lazy evidence and withheld-score handling in English/Swedish; no console errors were observed. Full screen-reader and actual-host acceptance remain pending.

The correction changed **35,201 matched cell scores**, removed **29 fragments** with no remaining eligible network sample, and changed no retained fragment's quality classification. This is numerical impact evidence, not an independent field audit. Source receipts and review evidence are under `artifacts/review-2026-11-19/`.

Source index v3 retains conditional-only nodes: **529,138 tagged nodes / 3,650,482 ways / 16,148 assembled relations / 309 municipal boundaries**, 1,537,646,592 bytes, 481.17 s. Earlier indexes are preserved. Every regional source epoch includes validated population inputs, checked again before checkpoint reuse. Staged publication keeps the previous catalogue pinned until requested regions succeed; matching immutable catalogue files are not rewritten.

Preservation checks compare the pilot against the prior verified transfer: all **48 artifacts plus its manifest** match, its pointer is unchanged, and the model, theme and compiled CSS are byte-identical. Six weights remain fixed. No Kotihiiri repository/site was inspected, modified or deployed; the integration agent was not contacted.

**Still pending:** independent source/entrance/route audits, detailed official analysis boundaries, CORINE/PTV/LIPAS, population allocation, accepted hub reach, international/ferry acceptance, production PMTiles/zoom aggregation, mobile budgets, refresh/fallback/rollback, publication gates and actual-host acceptance. All results and manifests remain provisional/development-only.

`npm.cmd run package:integration` prepares the 0.3.1 transfer for this pinned catalogue. Historical transfers remain separate. [COVERAGE.md](COVERAGE.md), [NATIONAL-EXPANSION.md](NATIONAL-EXPANSION.md) and [INTEGRATION.md](INTEGRATION.md) describe its exact coverage, limits and handoff.

## Historical 0.3.0 expansion snapshot

**Real-data builds complete for all 100 selected municipalities:** 852,379 display fragments, including 6,938 with withheld scores. The regional edition uses national-PBF processing for all 100, including a new combined Turku–Raisio region; the original 0.2.1 pilot remains separate and unchanged. All **53 tests** pass (15 TypeScript / 38 Python), plus the build. Internal checks pass for every artifact/detail and 7,444 shared-cell comparisons (zero score difference). The 126 same-source forward-Dijkstra category comparisons pass; independent real-world audits remain pending.

The frozen selected cohort remains exactly 100 municipalities: population **2025-12-31**, statistical boundaries **2026-01-01**. [COVERAGE.md](COVERAGE.md) gives the exact audited catalogue, completed municipalities, actual build times and withheld cells. The original 0.2.1 Turku–Raisio terrain release is retained unchanged. Kotihiiri has not been modified, integrated or deployed.

National bulk acquisition, spatial indexes, municipal halos, complete coastal/island land polygons, inland water subtraction, stable rural edge samples and shared full-cell origins across domestic municipal borders are implemented. The completed national index has **509,146 tagged nodes / 3,621,405 ways / 16,148 assembled relations / 309 municipal boundaries**, occupies **1,510,617,088 bytes**, and took **524.31 s**. Raw archives have source metadata, hashes and resumable acquisition states. Public-library acquisition is national before geographic filtering; six weights, restrictions, directed routing and physical-place deduplication remain.

The pinned regional catalogue loads one selected municipality, with verified collection shards under 5 MB, lazy 5 km evidence and a 200-entry list page. Failed switches retain the previous dataset with a retry. Border-affected cells have null scores, no category scores/sample ranges and no candidates. OSM analysis geometry has a separate vintage from the cohort reference. Population remains official 1 km context without 250 m allocations.

Library source auditing corrected the earlier claim that all 744 located subset records were public branches: two were academic records mislabelled main_library. Complete unfiltered acquisition now retains 1,031 unique directory records; the general-branch eligibility baseline contains 742 located candidates. Academic records, mobile/school/specialist types and unqualified common rooms do not fill general public-community access. Other library types remain explicit eligibility gaps. The raw subset/full directory and exclusion evidence are retained; the original pilot contains neither excluded academic point.

See [NATIONAL-EXPANSION.md](NATIONAL-EXPANSION.md) for source hashes, recovery evidence and limits. `scripts/audit-regions.mjs` checks the pinned catalogue and generates the cohort table. Reports distinguish numerical completion, independent source/route audits, national/public readiness and host integration. Memory peaks are cumulative across a build process, not isolated municipal measurements.

**Still pending:** independent source/entrance/route audits, detailed official analysis boundaries, CORINE, PTV/LIPAS, international/ferry validation, population allocation, accepted hub reach, production PMTiles/zoom aggregation/range policy, national/mobile budgets, automatic fallback, refresh/rollback and publication gates. All manifests remain development-only.

The real frontend loader passed all 100 municipality loads over local HTTP, including one lazy detail block per municipality, in 26.02 s. The receipt is `artifacts/regional-loader-check.json`; `npm.cmd run check:regions -- --http` repeats it against the local preview. This is a schema, integrity and loading check, not a browser rendering or accessibility check.

The new browser inspection could not be completed: the computer-use helper timed out before a usable window was returned. Earlier desktop/mobile checks below are historical 0.2.1 evidence, not acceptance of regional switching. `npm.cmd run package:integration` prepares the local transfer; the separate agent owns every Kotihiiri change and host check.

## Historical 0.2.1 pilot snapshot

19 November 2026 · module 0.2.1. The standalone preview contains a real Turku–Raisio walking-access heatmap, presented as a strategy atlas with sandy low-access areas, emerald high-access areas, parchment/bronze panels, a compass and original clickable settlement markers. Kotihiiri's repository/site have not been modified or deployed.

The terrain restyle changed no scores or classifications: all 40 non-render analytical artifacts have identical SHA-256 hashes to the preceding release. Presentation settings live in src/map-theme.json; npm.cmd run heatmap:style regenerates raster colours from existing results without fetching data or rerouting. The latest visual check is [the strategy-atlas screenshot](terrain-preview.jpg).

### Working in the 0.2.1 pilot

- A common 250 m EPSG:3067 analysis grid across both municipalities, aligned against official 1 km population cells: 4,560 sampled analytical cells and 4,615 clipped display fragments.
- Actual pedestrian routing over 739,418 OSM nodes and 1,565,768 directed edges. Shared OSM nodes determine connectivity; drawn crossings create no extra junctions. Private/conditional/seasonal/ferry links are excluded; explicit pedestrian directions are respected.
- A retained bounded OSM snapshot with 2,896,656 elements, category taxonomy, canonical-place deduplication and land/water checked connectors. Destinations beyond municipal borders and disconnected graph components are retained.
- Library supplementation from the complete national library/main_library query (744 located source records), filtered geographically after acquisition. The later audit found two misclassified academic records outside this pilot's halo; its results are unchanged. Borders do not clip destinations, and unqualified common rooms are excluded.
- Exact canonical-place top-K routing on reversed directed edges, fixed six-category weights and continuous decay. Missing PTV/LIPAS coverage is reported without renormalising weights.
- Up to four public-network samples per cell, median scores, sample ranges and source-linked place/time explanations. These are representative network locations, not surveyed front doors.
- Seven heat surfaces, exact-cell mode, category selection, amenity toggle, collision-reduced neighbourhood labels, walking-connected candidate hubs, FI/SV/EN UI and an accessible list.
- Official 1 km population context, without residents assigned to 250 m cells or buildings. Missing parent cells remain unknown.
- Content-addressed immutable development releases, checksums, session-pinned manifests, coalesced lazy 5 km evidence blocks and verified raster blobs.
- All 100 annually selected municipality names remain in the inventory. Only Turku and Raisio have scored walking coverage; others are explicitly not mapped yet.

Current source counts, exclusions, versions and measurements are in the quality-report.json artifact referenced by public/data/walking-pilot/current.json. Raw sources remain in ignored data/raw/, separate from public outputs.

### 0.2.1 verification and limits

Tests compare the accelerated top-K algorithm with brute-force searches on directed graphs, multiple entrances and deterministic ties. They cover restrictions, topology, walking-based clustering, coast/water masking, zero versus unknown colours, source pagination, population precision, cohort identity, artifact integrity, lazy evidence and URL preservation. Browser checks cover heat/category layers, real selections, source links, permalink reload, locales and exact-cell/point controls.

Current verification: **39 tests pass** (11 TypeScript, 28 Python), plus the build and public-package declaration check. The built app was exercised under `/embedded/map/`, with no worker/data-path errors. A 390 px mobile check had no horizontal overflow; Swedish labels, Raisio selection and keyboard selection from its 803-area list worked. [Verified heatmap screenshot](heatmap-preview.jpg). These are standalone checks, not Kotihiiri or a full screen-reader audit.

Every walking result is provisional. Source completeness, inferred entrances and actual paths need independent local audits. PTV and LIPAS are not integrated. The OSM coast/water mask does not provide the planned national CORINE context. Residential tags are binary support, not dwelling counts or allocated population.

Neighbourhood names are nearby OSM labels, not official polygons. Analysis boundaries are current OSM relations, separate from the cohort's 2026 official display vintage. Oasis markers are connected candidates, not accepted hubs or a hub-reach index. Category within_15_min values are lower bounds from retained top-K evidence and are flagged count_is_lower_bound; oasis qualification separately checks five distinct facilities.

No national PMTiles build, measured national/mobile performance pass, production refresh/rollback, automatic prior-release fallback, manual screen-reader audit or Kotihiiri acceptance has been completed. Raster smoothing is visual; exact cell values are independent. Startup still uses bounded pilot GeoJSON and must not simply be expanded to all 100 municipalities.

### Next work at the 0.2.1 snapshot

Independently audit pilot paths, entrances and missing/closed amenities; integrate LIPAS and authenticated PTV v12; add detailed official boundaries, national land context, building-supported origins/allocation and uncertainty. Move regional outputs to PMTiles and regional startup loading before scaling. Expand the remaining pilot municipalities, then all 100 after data/geographic gates pass. The separate Kotihiiri agent owns host changes, CSP/CDN, actual-host checks and deployment.
