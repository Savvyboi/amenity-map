# Unified map platform workstreams

**Final 24 November follow-on:** the separate `candidate-noise-20261124.json` review adds source-pinned national road/rail day/night observations across the exact 20-city backbone. Final Brotli allocation is **514,923,759 active / 655,645,264 retained bytes** with full original 0.7.0 rollback; all **185 Python / 103 JavaScript tests**, native archive/source checks and final HTTP preflight pass. The build-only lossless gzip fallback keeps every archive below 15 MB. Daycare and broader nature/shoreline discovery have concrete receipts and unresolved reuse/coordinate/entrance gates. Unvalidated metrics and complete scores remain null. [Final source/coverage/commands](workstreams/data-followons-2026-11-24.md). No public activation or account action occurred.

**24 November data-review increment:** the user-authorized GPT-6.2 Sol data work is integrated in the separate `candidate-data-20261124.json` / `platform-vector-70460e2f6446b12264db` review pointer. Matched transit spans all 20 cities, scoped official services retain every frozen H3 ID, six-city environmental observations and compatible Atlas spatial joins are real and source-pinned. The new Brotli package measures **511,443,429 active / 652,164,934 retained bytes** with the complete 0.7.0 rollback graph. All 164 Python / 103 JavaScript tests and source/runtime/encoded-package checks pass. Full scores, semantic street imagery and fine nighttime illumination remain unavailable. [Current data work, source limits and commands](workstreams/data-increments-2026-11-24.md). Model labels and allocations below describe earlier completed rounds, not a restriction on this explicitly authorized round.

**0.7.0 review candidate:** named pointer `candidate-next.json` adds HSL transit observations in Helsinki/Espoo/Vantaa, with exact H3/origin/date binding and zero score weights. All 383,020 H3 identities and 20 native r8/r9 archives verify. Three GPT-6.1 Sol subagents implemented real transit expansion, production inventory/preflight, and analysis-only road imagery tooling. Production data is **3.104 GB active / 3.123 GB retained**. Six-city road plans contain 1,342,034 targets at the user's 40/km target; no real images have been analyzed. Existing current/candidate pointers remain unchanged. [platform-delivery.md](workstreams/platform-delivery.md), [STORAGE.md](STORAGE.md) and the workstream reports distinguish measured data, tooling and remaining production/account/model acceptance.

**Progress in 0.5.0:** D now has real national Paavo core extraction, official bilingual search and municipal shards; E has the real 20-city populated H3 backbone with all indicators explicitly unmeasured; F has an isolated implementation in the actual pinned Astro host with passing tests/checks/builds. The shared publisher/loader uses immutable SHA-256/byte-pinned releases and requests the selected municipality and H3 resolution. See [PRODUCTION-DATA.md](PRODUCTION-DATA.md) and [KOTIHIIRI-HOST-AUDIT.md](KOTIHIIRI-HOST-AUDIT.md). Production indicator enrichment, broader Atlas features, PMTiles/device budgets and remote rollout remain open. The original allocation below is retained as the full work plan.

Updated 20 November 2026. The product is one Finland map platform with three data domains: **Amenity Access**, **Neighborhood Atlas** and **Livability**. Every domain has professional and playful presentations of the same data. Users keep one geography, language, selection and map camera while changing domains or adding overlays.

**21 November user override:** street imagery is analysis-only, targeting four well-chosen photos per 100 m of road (40/km) before H3 aggregation. Do not deploy thumbnails or retain a permanent image archive. Preserve source IDs/links, derived observations, actual road/sample coverage and confidence. The original reference's 6–8-per-H3 sampling is superseded. `config/production-budget.v1.json` sets 4 GB active map, 5 GB retained map and 8 GB whole-account storage constraints; acquisition/VLM implementation and live account accounting remain pending. See [STORAGE.md](STORAGE.md).

The full supplied [Atlas specification](specifications/atlas-reference.md) and [Livability specification](specifications/livability-reference.md) are preserved as product references. Their proposed repositories and coding-agent instructions are not independent authorization to replace the host or build three applications. Keep the current standalone TypeScript/Vite/MapLibre package and adapt its host contract. Actual Kotihiiri framework/auth/router inspection is still required in the separate host checkout.

## Work allocation and dependencies

### Implementation round · 21–24 November

User-authorized subagents are restricted to **GPT-6.1 Sol or Terra**. This round uses three GPT-6.1 Sol workers, with the primary agent owning shared integration and the plan. Workers do not change shared current pointers or another worker's files.

| Worker | Owned files | Increment and handoff |
|---|---|---|
| `production_packaging` | New production-package scripts/tests, `artifacts/production-data/**`, `workstreams/production-packaging.md` | Verified deployable object inventory and budget/header/publication-order contract; no live upload |
| `road_vision` | `pipeline/street_vision/**`, its config/tests/cache/derived outputs, `workstreams/street-vision.md` | Real road sampling, metadata selection and transient image-processing/result contract; no fabricated analyzed coverage |
| `transit_expansion` | `pipeline/transit_expansion/**`, its config/tests/cache/supplement outputs, `workstreams/transit-expansion.md` | Genuine additional-operator GTFS and exact-ID derived transit supplement, initially HSL cities |
| Primary agent | Shared runtime, package commands, source integration, root plans/status | Bounded abortable tile-fetch recovery, review handoffs, integrate accepted supplements and run final checks |

Completion requires implementation and real retained-data receipts, not just a plan or synthetic tests. Existing immutable data and the current/candidate pointers remain pinned. Future promotion must also pass actual account storage/operation checks and production origin/data/model acceptance. Historical responsibility allocation below remains the broader roadmap.

The three bounded increments are implemented: [production packaging](workstreams/production-packaging.md) has a real named-candidate upload inventory and HTTP loader/range preflight; [transit expansion](workstreams/transit-expansion.md) has the offline-reproducible three-city HSL supplement and shared tile adapter; [street vision](workstreams/street-vision.md) has six real road plans, metadata selection and bounded resumable transient analysis. Source-image acquisition/analysis and actual account/deployment acceptance remain separate next steps. The primary agent owns final package/host checks and the review patch.

| Workstream | Scope/owner | Depends on | Acceptance boundary |
|---|---|---|---|
| A · Shared platform | Platform owner: map lifecycle, common state/URL, layers, locale, search, details and presentation | Common contracts; existing amenity loader | One canvas and shared state; existing amenity API compatible |
| B · Shared data and analytics | Data owner: feature/metric schemas, fixture generator, missing values, scoring and comparison | A's API contract | Deterministic offline fixtures, finite/null data and tested scoring |
| C · Amenity presentation | Amenity owner: professional styling plus preserved playful atlas | Existing amenity renderer/model | Appearance toggles preserve camera, scores, category and selection |
| D · Atlas production data | Atlas ETL owner: national Paavo/StatFin, hierarchy, timeseries and later enrichments | B, shared source cache and municipal crosswalk | Real national outputs and Atlas-specific source/size/privacy gates |
| E · Livability production data | Livability ETL owner: populated H3, core20, enriched6 and PMTiles | B, shared source cache and municipal crosswalk | Real per-city outputs and tier/source/confidence gates |
| F · Kotihiiri integration | Host integrator: single route, imports/worker, locale/router, CSP, hosting and rollout | A–C and concrete transfer; D/E releases plug in later | Actual host build, browser/lifecycle/accessibility checks and rollback |

A–C and the F handoff form the local integration foundation. D and E can proceed independently after the shared schema/source contract is stable. F may integrate clearly labelled fixtures for review; it must not publish them as real Atlas/Livability results. This split assigns responsibility without claiming that production pipelines or host work are complete.

## Common contract before expansion

- Use string municipality codes as the shared geographic key. Preserve postal codes, H3 cells and amenity fragment IDs in separate namespaces. Version official postal/municipal crosswalks and boundary vintages.
- Share raw-source acquisition/cache receipts for Statistics Finland, OSM/Digiroad, PTV, LIPAS and environmental sources. Preserve dataset license, vintage, coverage and measurement type; a metric label is not sufficient provenance.
- Perform spatial joins, buffers and raster statistics in EPSG:3067. Export display geometry as EPSG:4326. Render native postal, H3 and amenity resolutions together; do not imply equal spatial precision or an unvalidated combined score.
- Use strict finite numbers or `null`, including suppression, unavailable scenes and missing enrichment. UI/no-data colour, denominators and exports must agree. Real zero stays distinct from unknown.
- Keep static-first delivery and offline builds after source caching. Visitors fetch versioned artifacts, not upstream APIs. Production manifests need schema/version/checksum/bytes, atomic pointers, previous-good fallback and rollback.
- Professional and playful views share data, filters, weights, confidence, attributions and statistical interpretation. Presentation cannot hide fixture or provisional labels.
- FI/EN/SV UI and metric labels must have key parity. Search official Finnish and Swedish names regardless of current locale. Avoid changing host global styles/auth/routing.

## A–C: Integration foundation

The local implementation introduces the lazy `createMapPlatform` API through `@kotihiiri/amenity-map/platform`, `map.*` state helpers, a single renderer and common controls. Existing `createAmenityAtlas` remains available and gains professional/playful presentation control. The new-domain fixture payload provides synthetic postal and livability polygons, metadata-driven metric labels, years, source/license records and core/enriched null handling. Approximate fixture polygons are not official boundaries or real H3 cells. Weight overrides share the `0..1` metric-default scale, while the UI shows percentages. Historical year selection affects Atlas, not Livability's current metrics.

Run the fixture generator, TypeScript checks/tests, Python tests, build and emitted-package declaration check. Verify all three domains and both presentations, overlays, selection, missing values, weights, history helpers and cleanup. Compare baseline amenity release artifacts to ensure presentation work does not alter analytical data. Record actual commands/results in the implementation report; historical test counts are not new evidence.

## D: Neighborhood Atlas production stages

1. **Core extraction and strict contracts.** Discover/cache current Paavo postal geometry, tabular indicators and municipality keys, then relevant StatFin tables. Validate APIs/table metadata before selecting fields. Keep postal codes as five-character strings and explicitly handle corporate/PO-box and suppressed values. Export the full codebook, summaries, per-area detail, hierarchy, geometry and optional CSV through a versioned adapter consumed by the shared platform. Mirror production Python/TypeScript contracts; the current generic fixture contract does not satisfy the full detailed Atlas specification.
2. **National acceptance.** Establish the actual vintage and postal area count, with the specification's 2,900–3,150 bound as a check requiring investigation if exceeded. Every summary ID must match its detail and geometry; no NaN/Infinity; Finland bounds; licensed sources. Target TopoJSON ≤1.2 MB gzipped and summaries ≤500 KB gzipped. Cache raw inputs and build offline; never issue nationwide live Overpass queries.
3. **Analytics and persistence.** Keep Atlas p05/p95 winsorization, direction-aware normalization, neutral-metric exclusion and at least 50% configured-weight coverage. Add percentiles, hierarchy comparisons and five similar areas with documented missing-data treatment. Implement favorites, shortlist, notes and import/export behind a host storage adapter without assuming an auth backend. Add filters, rankings and comparison winners with the 0.5% relative tie tolerance.
4. **Enrichment and content.** Add services, transport, environment, health/tax and planning adapters, each with EPSG:3067 joins and actual coverage/vintage. The full-stage gate is at least 50 validated metrics, usable history and source attribution. Then implement profiles, comparison, leaderboards, planning and sources pages under the host's single platform route hierarchy; content routes must not instantiate duplicate maps.

Do not claim nationwide coverage from the 50-record fixture. Test Åbo/20100 and Swedish-majority areas, null PO-box values, correct year data, keyboard use and persistence reload. Production quality/similarity outputs need Python/TypeScript parity tests, not just fixture UI checks.

## E: Livability production stages

1. **Populated urban backbone.** Verify the 20-city configuration against the intended annual cohort and official municipality codes/bounds. Use official populated 1 km grid cells, a 500 m buffer, projected processing and real H3 resolution 8/9 identifiers. Record H3/geospatial versions and reject broad forest/sea filling. Approximate fixture hex-like polygons are not the H3 backbone.
2. **Core20 source slice.** Start with Turku end to end, using genuine core sources and explicitly labelled enrichment stubs. Ingest Paavo, Digitransit, Digiroad/OSM, PTV, LIPAS, PRH/YTJ, SYKE and daytime satellite indicators. Verify current endpoint availability, access terms, metric semantics and missing coverage before automation. Retain morning/evening transit periods and pedestrian-network distances. Then scale validated core outputs to the specified 20 cities.
3. **Enriched6 street vision.** Limit Mapillary/VLM to Helsinki, Espoo, Tampere, Vantaa, Oulu and Turku. Target four well-chosen, distinct photos per 100 m of de-duplicated road corridor before H3 aggregation, with seasonal/pedestrian/quality and spatial-spread selection. Process bytes transiently; cache derived results by image ID plus analysis/model/prompt version, source attribution and actual covered length/sample confidence. Preserve gaps/nulls when images are unavailable and never count repeated panorama crops as independent locations. No permanent photo archive or deployed thumbnails. Confirm provider access/credentials and usage limits before live acquisition; none are required for offline metadata tests.
4. **Enriched6 nighttime analysis.** Accept explicitly selected snow-free autumn SDGSAT/GHSL scenes with provenance. Missing scenes produce `null`, never invented lighting. Mask motorways, ports, rail yards and industry; validate path radiance, contrast and warmth against ground context. Treat the proposed evening-safety formula as a model requiring calibration, uncertainty and a precise interpretation. Validate dark-sky and commute overlays before presenting them as findings.
5. **Static packaging.** Apply Livability's distinct robust 2nd–98th percentile calibration across its accepted footprint; do not silently replace it with Atlas's 5th–95th rules. Store compact native values, `s_core` and nullable `s_full`, source metadata and tier status. Produce/verify per-city PMTiles and metadata; confirm supported GDAL/PMTiles tooling rather than assuming a driver version. Test real tile rendering, zoom/resolution switching, slider expressions, core-tier renormalization, attribution and <15 MB city budgets.

A valid enriched city can still have missing/low-confidence cells. The UI must derive enabled weights from actual metric availability and city tier. Core and full scores should remain distinct for meaningful cross-city comparison.

## F: Kotihiiri acceptance and rollout

Use [INTEGRATION.md](INTEGRATION.md) as the concrete host contract. First inspect the real checkout's router, CSS, auth, bundler and MapLibre setup. Mount one lazily loaded platform under an agreed route. Connect existing host locale/history, configure static URLs and worker once, preserve unrelated URL state and route backward compatibility, and clean up during asynchronous navigation.

Test both styles across all domains, overlay combination, native-resolution details, history, locale, keyboard/text alternatives, 390 px layout, WebGL/worker failures and repeated mount/unmount. Measure real bundle/request/memory cost. Verify CSP, content types, caching and PMTiles range requests when archives arrive. Publish only a pinned accepted release, retain its prior edition and test rollback. No Kotihiiri deployment has occurred from this workspace.

## Completion criteria

| Milestone | Required evidence |
|---|---|
| Local platform foundation | Fixture/contracts/scoring checks, package/build checks and browser review of shared interface |
| Atlas core production | Cached real national outputs, synchronized strict schemas, IDs/count/privacy/size/source checks |
| Livability core production | Genuine populated H3 and verified core20, missing data and city/tile checks |
| Enrichment accepted | Source availability, sampling/scene/masking evidence, confidence and calibrated interpretation |
| Actual host integrated | Host build/tests, URL/lifecycle/accessibility/mobile/CSP checks and pinned data |
| Public release | Independent data/model acceptance, attribution/privacy review, measured budgets, refresh/fallback/rollback |

Keep these milestones separate in reports. A successful local fixture build is sufficient to review the platform integration, and leaves the later production and host gates explicitly open.
