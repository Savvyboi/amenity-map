# Platform delivery workstream

## Final 0.7.0 handoff · 24 November 2026

The shared module is `artifacts/kotihiiri-amenity-map-0.7.0.tgz` (**257,372 bytes**, SHA-256 `143cca3a7135306f5a615af07107f4a75cd3ec55267e76475e4a2d08f355da27`). The isolated host vendors this exact archive, its lockfile integrity matches, and all **30** emitted runtime/declaration files match the built module. Review patch: `artifacts/kotihiiri-unified-map-0.7.0.patch`. No remote push, deployment, account configuration or current-pointer activation occurred.

Named data pointer `public/data/platform-live/candidate-next.json` selects **`platform-vector-6e2e4619313b4ed8ce27`**. It merges the final source-pinned HSL supplement for Helsinki/Espoo/Vantaa into the original 20-city core/environmental delivery. HSL covers **13,098 exact H3 identities**, has explicit Saturday **2026-11-21** semantics, and stays separate from the older Föli Friday fields. HSL definitions are neutral, zero-weight context; observed min/max colour extents are not a calibrated quality score. Estimated stop distances retain their measurement type, zeros remain observed, and no-origin/censored observations remain null.

The read-only adapter verifies core pins, every H3 identity/origin and source-specific fields. Staging compares every HSL compact-index value and metric/date definition with the supplement before adding provenance; stale pre-HSL tiles are rejected. A derived limitation scopes the historical “other operators unavailable” statement to original Föli/core fields without editing the source release. Only three archives changed; the other 17 are reused. All **383,020** H3 fragments and **3,018** Atlas identities pass the actual offline loader. All **36,424 tiles** decode without losing source identities; archives total **116,069,852 bytes**, largest **14,155,658 bytes**. Receipts: `hsl-platform-verification.json`, `offline-tiles-hsl.json` and the associated logs in `artifacts/platform-delivery/`.

Production inventory **`production-171c43dfe44d4f06908f134f`** passes full source pin verification and actual HTTP loaders/ranges: **3,103,902,062 active bytes**, **3,123,459,857 retained bytes**, conservative activation peak **3,123,460,046 bytes**. The inventory includes ten transit source/derived objects, preserves exact public keys and makes no analytical payload copies. It excludes raw GTFS, road/station plans and caches, imagery and unused drafts. Account storage/operations remain unverified. See [production-packaging.md](production-packaging.md) and its `preflight-1922024e09e43f92.json` receipt.

**Validation:** 94 JavaScript tests and 141 Python tests pass; TypeScript, root build and package import/declaration checks pass. The actual host's seven tests pass, Astro checks 89 files with no diagnostics, and the configured nested-base demo build generates **1,113 pages**. The large MapLibre/worker bundle warning remains a measured performance consideration, not a failed build. Final logs are named `final-0.7.0-*.log` under `artifacts/platform-delivery/`.

**Browser review:** actual host English HSL overview showed real zero and 17.5 trips/h, one canvas and no visible error. Both presentations rendered; at **390 × 844**, document width was **375 px** with no overflow/error. English → Swedish preserved city/lens/metric/camera. Native r9 at zoom 13 showed Helsingfors rows with **8.3, 14.5 and 0 trips/h** and the source date; no warning/error was captured in this focused review. Receipt: `artifacts/platform-delivery/browser-0.7.0.json`. Screenshots: `artifacts/platform-review/hsl-host-0.7-mobile.jpg` and `hsl-host-0.7-detail.jpg`. This verifies a local browser/viewport sample, not physical-device/GPU memory, full screen-reader/cross-city soak or production HTTPS/CDN/CORS/ranges. The older transient failures below are historical; a pre-response network failure now gets at most one abortable retry, while invalid HTTP/range/encoding/integrity and body failures still fail closed.

**Analysis-only imagery:** the six-city road plan, selector and bounded resumable transient analysis CLI are implemented and independently verified. The plan has **33,550.834 km / 1,342,034 targets**, with explicit omitted-tail support and conservative parallel-corridor limitations. **No real photos were selected or analyzed; no image binaries are retained.** Current provider metadata/access and a supplied analysis backend remain next work. See [street-vision.md](street-vision.md). Actual whole-account acceptance, source/route/model calibration and complete livability scores remain open; the existing current/candidate pointers are preserved.

21 November 2026. A concrete local module/data release and actual Kotihiiri integration are prepared. No push, deployment, cloud settings or shared current-pointer change occurred. Module 0.6.2 fixes two browser-only failures in the 0.6.0 candidate; the data edition stays unchanged.

## Browser follow-up and storage audit · 0.6.2

The in-app browser made the earlier blocked visual check possible. It exposed two real delivery bugs: the complete fill-colour expression compared numeric vector scores with null, and native browser fetch was called with the range-source object as its receiver. The fixes use the existing numeric no-data sentinel and a plain fetch call. Both regression tests failed before their corresponding fixes. Full colour expressions now validate across every livability metric and both presentations; a receiver-sensitive fetch test covers the browser constraint missed by Node's fetch implementation. Renderer errors keep their message in the developer console.

**82 JavaScript tests pass**, along with TypeScript, the root build and emitted package checks. The isolated host vendors `kotihiiri-amenity-map-0.6.2.tgz`; its tar/lock integrity and all 30 emitted runtime/declaration files match. Seven host tests pass; Astro checks 89 files with no diagnostics, and the configured nested-base demo build produces 1,113 pages. Logs are under `artifacts/map-0.6.2-*.log` and `artifacts/host-0.6.2-build.log`.

Actual host observations: one canvas, real Turku vector colours, r8 overview and r9 detail at camera zoom 13, professional/playful switching, Finnish → English preserving city/lens/presentation/camera, and CORINE forest-context selection with real values. At 390 × 844 the document scroll width was 375 CSS pixels, with one canvas and no visible map error. The final English professional detail view also had no visible error. `artifacts/platform-review/vector-host-0.6.2-mobile.jpg` retains the mobile rendering, and `artifacts/platform-delivery/browser-0.6.2.json` records observations and limits.

**Remaining acceptance:** two transient `Failed to fetch` warnings appeared on detail navigation, including one on the Finnish detail deep link. Their cause is unresolved; the subsequent English detail view rendered successfully. Do not interpret the final hidden error status as a clean network trace. Real-device/GPU memory, comprehensive keyboard/screen-reader checks, repeated cross-city visual soak, production origin/CSP/CORS/ranges, and data/model acceptance remain open. Current stays pinned to the previous edition.

`npm.cmd run audit:storage -- --verify` verifies the selected serving files without counting old/unreferenced outputs. Live amenity + platform uses **3,095,114,684 bytes**; live plus previous platform/pilot uses **3,114,672,479 bytes**, deduplicated. Candidate-plus-previous independently matches the existing transfer's **2,108 files / 782,438,257 bytes**. [STORAGE.md](../STORAGE.md) records a **5–10 GB** full-feature serving allowance, **20–40 GB** for three editions/headroom, **100–200 GB** build allowance excluding imagery, and optional thumbnail scenarios. These allowances are assumptions, not completion evidence. No cleanup occurred.

## Selected artifacts and rollback

| Artifact | Selected edition |
|---|---|
| npm module | `artifacts/kotihiiri-amenity-map-0.6.2.tgz` |
| Candidate pointer | `public/data/platform-live/candidate.json` |
| Immutable platform | `public/data/platform-live/releases/platform-vector-3d6be5f9cd9402aba692/manifest.json` |
| Tile manifest | `public/data/platform-tiles/manifest-d4e8561e35b2e6bfb168.json` |
| Core/environmental handoff | `public/data/livability-core/bundles/core-environment-80e912dd1f7a02d23cca.json` |
| Atlas sidecar | `public/data/atlas-extended/releases/atlas-extended-ffbe7ca2afd3ab528d0d/manifest.json` |
| Separate data transfer | `artifacts/platform-delivery/platform-data-platform-vector-3d6be5f9cd9402aba692.tar.gz` |
| Review patch | `artifacts/kotihiiri-unified-map-0.6.2.patch` |

The previous `current.json`, `platform-762ba1c4c5d092164111`, remains unchanged. Its pointer is also retained at `artifacts/platform-delivery/previous-pointer.json`. All previous immutable editions remain available. Candidate activation is a later atomic release step after browser/device/data-origin acceptance.

The separate data archive contains **2,108 pinned files**, **782,438,257 uncompressed bytes**, **175,904,490 compressed bytes**, SHA-256 **`f470ce91809d9a132c4f4cdee722eda6e63ba16d10ba4164d9a5002702931375`**. Adjacent `*-HASHES.json` and `*-receipt.json` enumerate it. It includes the candidate and previous pointer/releases, runtime references, legacy platform JSON and only the selected Atlas sidecar. It excludes raw caches, unreferenced outputs, npm/host output and amenities. Reuse the existing separately pinned amenity transfer. Data must stay outside host Pages output.

## Native delivery and semantics

Twenty genuine PMTiles v3 archives total **115,581,103 bytes**. Largest Kuopio: **14,155,658 bytes**, below the strict **15,000,000-byte city assertion**. MapLibre GeoJSONVT **6.3.3**, vt-pbf **4.3.3**, official Protomaps Python writer **3.8.1**, browser reader **4.5.0**; no GDAL driver assumption. Every one of **36,424 addressed tiles** was decoded and matched against the retained encoder spool. All **52,853 r8 + 330,167 r9 = 383,020 source identities** survive. This is offline content/geometry verification, not a browser-rendering claim. Native r8 occupies zooms 8–11; r9 zooms 12–14 and overzooms thereafter.

The explicit adapter verifies peer-owned bundle/component/shard pins and exact environmental H3 joins without editing peer files. Raw source-specific measures retain names/units, descriptions, coverage and per-resolution 2nd–98th calibration footprint. Constant non-neutral ranges stay unscored. Default scoring weights are zero; no incomplete composite is inferred. Context/network-origin evidence is pinned in 64 lazy partitions per city. Paavo remains postal context, never H3 population.

CORINE 2024 25 ha/100 m land-cover fractions and reported 2022 Lden contour/band evidence have their own neutral labels. They do not become NDVI, canopy, public nature access, daytime-only noise or safety. Coverage failures, no-contour unknowns and source repair limitations remain explicit. Missing MVT fields remain unavailable; real observed zeros stay zero. The renderer uses an expression-only **-1** unavailable-score sentinel and a no-data swatch; it never persists the sentinel as a measurement.

## Shared runtime and Atlas

One MapLibre instance serves all domains, overlays and both presentations. The protocol registers only when vector delivery is used on the mounted route. Inactive archives are removed/aborted; final teardown removes the protocol. Strict ranges reject HTTP 200 full-file fallbacks before buffering, enforce exact ranges/pinned total sizes, cap responses and check consistent ETags. Entire-archive SHA-256 is verified **offline**; partial browser ranges do not verify the full digest.

Text indexes/evidence preserve list/detail use on WebGL/worker failure. Platform cache bounds: **16 artifacts / 50,000 rows**. Each active archive has **32 header/directory entries**; MapLibre has **64 cached tiles / two zoom levels**. One active city archive is retained per mounted map. Route teardown aborts map/data/evidence/provider work.

The Atlas workspace loads beside the same canvas on its lens, validates its manifest and actual postal-geometry binding, and selects existing map identities through callbacks. It retains the peer's neutral 104-field codebook, hierarchy/distributions, descriptive similarity, four-area comparison, local favorites/notes and import/export. It introduces no auth backend or parallel route. An explicit postal/municipal identity join hydrates the existing map year control with the 11 histories for **2010–2024**. Unsupported years never inherit current values; monetary history stays nominal. Incompatible native price/rent classifications are not joined to polygons. `map.camera` preserves longitude/latitude/zoom/bearing/pitch through the host's existing locale/URL helpers.

## Verification and limits

- **80 JavaScript tests / 103 Python tests pass**, including real sidecar/history joins, Python/TS parity, metadata/storage contracts, expressions, actual20-city ranges, repeated city/zoom switching on one mocked renderer and WebGL/worker text fallbacks. The intermediate peer storage failure was fixed by its owner; the final suite passes.
- TypeScript, root build and emitted package declaration/import checks pass. `offline-tiles.json` records full archive/tile verification; `platform-data-verification.json` beside it records actual loader traversal of all 308 municipalities and both native H3 resolutions.
- `http-budget.json`: **80 city/resolution steps**, **two passes**, **160 partial archive requests**, **zero legacy H3 JSON requests**, **29,623,729 wire bytes** overall, **1,302,900-byte maximum platform-data step**, at most **49,342 cached rows / 16 artifacts**. Node heap after GC peaks at **82,796,512 bytes**; combined local client+origin RSS at **375,545,856 bytes**. These are Node/HTTP measurements, excluding full amenity loading and browser/GPU/device costs; they are not mobile acceptance.
- The actual isolated Astro host vendors 0.6.0 and its lockfile. Seven host adapter tests pass; the checker reports no diagnostics across 89 files; configured nested-base/council-demo build produces **1,113 pages**, Pagefind indexes 26. Assets remain lazy and data stays separate.

**Historical 0.6.0 browser limitation:** Windows Computer Use stopped because it could not determine the current browser URL confidently enough to enforce policy. No further UI input was attempted then. The 0.6.2 follow-up above supersedes that rendering/locale/390px block, while recording its unresolved fetch warnings and other remaining acceptance gates. Historical 0.5.0 screenshots are not vector acceptance.

Vite retains its large MapLibre chunk warning (about 1.1 MB minified / 305 KB gzip, plus a roughly 548 KB worker). Archive-size gates pass, but full app/mobile budgets and production HTTPS/CORS/cache/range/CSP still need acceptance. No source/model or public-release acceptance is implied.

## Reproduce locally

```powershell
node pipeline/platform_tiles/build.mjs --core-manifest public/data/livability-core/bundles/core-environment-80e912dd1f7a02d23cca.json
node --experimental-strip-types scripts/stage-platform-tiles.mjs public/data/platform-tiles/manifest-d4e8561e35b2e6bfb168.json --atlas-workspace public/data/atlas-extended/releases/atlas-extended-ffbe7ca2afd3ab528d0d/manifest.json --livability-bundle public/data/livability-core/bundles/core-environment-80e912dd1f7a02d23cca.json
node scripts/check-platform-tiles.mjs public/data/platform-tiles/manifest-d4e8561e35b2e6bfb168.json
node --experimental-strip-types scripts/check-platform-release.mjs --candidate
node --expose-gc --experimental-strip-types scripts/measure-platform-delivery.mjs
npm.cmd test
npm.cmd run test:pipeline
npm.cmd run build
npm.cmd run check:package
```

`package-platform-delivery.mjs` verifies/packs references and refuses to overwrite its immutable data archive. `serve-platform-data.mjs` provides a local range/CORS/cache origin, not production hosting. Follow the isolated host's `site/MAP-INTEGRATION.md` for configuration. Keep current pinned until the remaining browser/device/origin checks are accepted.
