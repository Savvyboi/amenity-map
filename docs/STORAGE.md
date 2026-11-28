# Map storage estimate

Candidate inventory measured 21 November and final handoff checked 24 November 2026. GB below means 1,000,000,000 bytes. File sizes are logical disk bytes, separate from HTTP transfer, browser memory and filesystem allocation.

## Final national-noise review · 24 November 2026

The latest **`candidate-noise-20261124.json`** / **`platform-vector-6aef9b80f37acf8bc868`** package is **`production-885fd20d638c30975fc85f29`**: **514,923,759 active / 655,645,264 retained bytes**, or **655,645,453** at activation peak. It includes all data below plus national road/rail day/night measurements on all 383,020 H3 IDs. Active growth is **24,685,233 bytes** over the preserved 490,238,526-byte Brotli baseline. The 500 MB aspiration is exceeded by 14.9 MB, and the under-1 GB fallback holds. Complete 0.7.0 rollback, stored/decoded pins and all native ranges remain intact. The source and private lossless gzip build tool stay local. No format switch, source deletion, account change or public activation occurred. **185 Python / 103 JavaScript tests** and the **89-request / 40-archive Brotli HTTP preflight** pass. [Final measured allocations and commands](workstreams/data-followons-2026-11-24.md).

## New local data review · 24 November 2026

`candidate-data-20261124.json` selects `platform-vector-70460e2f6446b12264db`. Brotli package **`production-5e57533068328badb800c3e4`** measures **511,443,429 active / 652,164,934 retained bytes**, or **652,165,123** at conservative activation peak. Retention includes the **full original 0.7.0 graph and its pointer snapshot**, previous platform and original pilot, sharing exact keys. No existing baseline was removed. The active increment is **21,204,903 bytes** over the preserved 490,238,526-byte Brotli baseline. Active data exceeds the 500 MB aspiration by 11.4 MB, while active and retained both meet the under-1 GB fallback. The enforcement policy remains 4/5/8 GB; actual account storage/operations remain unverified.

This covers measured matched 20-city transit, source-scoped official services, six-city summer NDVI/noise/narrow nature endpoints and Atlas housing/service/environment/planning evidence. Earlier 630–769 MB full-scope estimates are not measurements of this increment. Replace the landed portions with the real allocation; reserve additional bytes only for still-unavailable outputs. The four technical street-image QA results cannot establish the future semantic-result budget. Complete scores, fine nighttime illumination and semantic street measurements remain unavailable.

Host only the verified Brotli representation plus native identity PMTiles/PNG/CSV.gz/pointers. Full identity editions, original sources, raster and graph caches, street technical QA and build spools stay local. Separate stored/decoded pins and native byte ranges remain intact. The explicit `scope:'rollback'` graph counts retention without falsely classifying rollback-only bytes as active. [Current source/output measurements and reproducible commands](workstreams/data-increments-2026-11-24.md).

## Preserved 0.7.0 compact baseline · 24 November 2026

The selected local Brotli package `production-1140121b723cc702f6b11293` stores **490,238,526 active / 494,110,709 retained bytes** for the same verified 0.7.0 graph. The hosted plan uses one copy of this package, including its rollback data, from staging through rollout. The uncompressed release stays local. Budget **494,110,898 bytes** for the map at the conservative activation peak, before other account data. Mutable pointers keep their original bytes and are accounted for in that peak. See [the package, validation and rollout plan](workstreams/production-packaging.md#selected-brotli-package).

For future headroom, the hybrid prototype combines lossless visible WebP, lazy exact clipped geometry, compact lookup and full evidence for a **354.8 MB active / 378.7 MB retained** allocation. The compact design goal is **under 500 MB active**, with **under 1 GB as a fallback** for future planned scope. The existing 4/5/8 GB enforcement policy remains in force. See [the measured alternatives and browser receipts](workstreams/compact-map-delivery.md).

## Selected release measurement

**0.7.0 review increment:** named pointer `platform-live/candidate-next.json` selects HSL-integrated `platform-vector-6e2e4619313b4ed8ce27`. Its production inventory measures **3,103,902,062 active bytes / 3,123,459,857 retained bytes**, or **3,123,460,046 bytes** at the conservative activation peak. Run `npm.cmd run production:package -- --candidate data/platform-live/candidate-next.json` and preflight the returned package. This is **3.104/3.123 GB**, comfortably within the map targets; actual whole-account compliance remains unverified. The audit's default `candidate.json` still measures the unchanged earlier edition in the table below.

`npm.cmd run audit:storage -- --verify` follows the selected manifests, verifies pinned sizes and SHA-256 values, deduplicates shared paths and writes `artifacts/storage-audit.json`. It does not delete data, change a pointer or copy development caches to hosting. Use `--skip-workspace` for a faster release-only report.

| Selected data | Files | Bytes | Decimal GB |
|---|---:|---:|---:|
| Current 100-municipality amenity catalogue, including lazy evidence | 8,009 | 2,312,755,579 | 2.313 |
| Vector candidate, national Atlas workspace, indexes/evidence and compatibility artifacts | 2,106 | 782,359,105 | 0.782 |
| Combined selected live data | 10,115 | 3,095,114,684 | **3.095** |
| Above plus previous platform pointer/release and original walking pilot, deduplicated | 10,167 | 3,114,672,479 | **3.115** |

The candidate is `platform-vector-3d6be5f9cd9402aba692`. Its 20 PMTiles archives use **115,581,103 bytes** combined; largest city **14,155,658 bytes**. Archives are a subset of the platform row, not an additional charge. The 0.6.0 platform transfer receipt independently matches the audit's candidate-plus-previous result: 2,108 files / 782,438,257 bytes.

The very small previous-release increment is due to shared immutable artifacts. Keeping an edition with changed data can require much more. HTTP gzip reduces transfers but does not reduce stored JSON unless separate compressed objects replace or accompany it. A compressed delivery tarball is not the runtime storage requirement. The map code, fonts and host page assets add relatively little; the serving totals above count data only and exclude the separate council-document website.

## User-directed hosting budget

Updated 21 November 2026 after the user ruled out retained street-photo thumbnails and requested hosting well below 10 GB on Cloudflare's free allowances. This supersedes the earlier 5–10 GB live / 20–40 GB online-retention allowances. Scope remains 100 amenity municipalities, nationwide postal Atlas, 20 livability cities and six enriched cities. Presentations share data; favorites and notes remain browser-local.

The versioned policy is [production-budget.v1.json](../config/production-budget.v1.json):

| Stored data | Enforced target | Current measurement |
|---|---:|---:|
| Active map release | **≤4 GB** | Named 0.7.0 candidate **3.104 GB**, 0.896 GB headroom |
| All retained hosted map data, including rollback/pilot | **≤5 GB** | Named 0.7.0 candidate **3.123 GB**, 1.877 GB headroom |
| All R2 account storage, including the wider site and private buckets | **≤8 GB** | Live account total unmeasured; candidate activation peak leaves 4.877 GB for other account storage |

These are constraints, not a prediction that all future outputs already fit. Production packaging must exclude raw sources, photo binaries, satellite rasters, build spools, obsolete editions and development copies. Reduce repeated evidence/legacy delivery before enlarging the dataset. Keep a previous release online only while the referenced union fits; preserve long-term archives outside hosted R2. Actual deployment inventory must also count unreferenced objects still present in buckets and temporary staging peaks. No cleanup or remote lifecycle changes have been performed.

Run `npm.cmd run audit:storage -- --check-budget --skip-workspace`. It fails with exit status 2 if active or retained map data exceeds policy. Supply `--other-cloudflare-bytes N` from a real account inventory to include other site/data/staging storage in the 8 GB check. Omitting it leaves account compliance explicitly **unverified**. The audit follows selected local files; it does not read the live Cloudflare account or enforce request quotas.

## Analysis-only street imagery

The user-directed sampling target is **four well-chosen photos per 100 m of road**, equivalent to **40 per kilometre**. This replaces the reference's 6–8 photos per H3 cell. Sample de-duplicated road/footway corridors before joining observations to H3: prefer distinct locations distributed approximately every 25 m, with suitable heading, sharpness, unobstructed street context, recent captures and leaf-on season. Multiple crops from one panorama are not independent sampling locations.

Process image binaries transiently. Do not publish thumbnails or keep a permanent photo archive. Retain derived measurements, source IDs/links and attribution, capture metadata, model/prompt version, actual sample counts, covered road length and confidence. If four eligible photos are unavailable, preserve the actual coverage and missing values rather than repeating photos or inventing observations. For example, 1,000 km of eligible corridors implies a target of 40,000 photo analyses, **not** 40,000 hosted image objects.

The final six-city plan measures **33,550.834 km / 1,342,034 targets**, using conservative geometric road/footway deduplication with explicit omitted-tail intervals. Parallel paths are not asserted to be one physical road. Its 12 selected public metadata files use **15,573,901 bytes** and are not included in the active production inventory. The selector and bounded resumable transient-analysis CLI are implemented; provider metadata/access and a supplied analysis backend remain necessary. **Zero real images have been selected or analyzed.** See [street-vision.md](workstreams/street-vision.md) and its source-matching receipt.

## Full-feature design forecast

The allowances below document the original delivery forecast. Use the [compact design forecasts](workstreams/compact-map-delivery.md#full-planned-scope-and-budget) when evaluating new candidates. They reserve future bytes from a measured hybrid allocation of 354.8 MB. The full feature set has not been built. At the current six-city target count, the stored representation of each derived photo result and its provenance is significant even without images:

| Average stored bytes per photo record | Total for 1,342,034 records |
|---|---:|
| 150 | 201,305,100 bytes / 0.201 GB |
| 300 | 402,610,200 bytes / 0.403 GB |
| 600 | 805,220,400 bytes / 0.805 GB |

A working design allocation of **300 stored bytes per photo**, **50 MB for aggregate coverage/metrics** and **200 MB for other remaining derived layers** would take active data from 3,103,902,062 to **3,756,512,262 bytes (3.76 GB)**. Keeping the currently retained previous union would total **3,776,070,057 bytes**, before additional rollback differences or account/site objects. These allocations are engineering assumptions, not claims about a model's current output size or remaining-source completeness. They require a compact publication format with shared/dictionary-encoded metadata rather than deploying the verbose per-image development cache; that exporter remains next work. Measure stored bytes including indexes, manifests and provenance, and fail the existing gates if the real result exceeds the budget. Larger city coverage or new versions must be re-estimated.

Daytime and nighttime source rasters also stay outside the hosted site. Their build-cache volume depends on selected scenes, bands, compression and vintages. The previous **100–200 GB** local/build working allowance is separate from hosted storage and excludes an unrestricted imagery archive.

## Cloudflare free-tier fit

Official limits rechecked 24 November 2026: [R2 Standard](https://developers.cloudflare.com/r2/pricing/) includes **10 GB-month** storage, **1 million Class A** and **10 million Class B operations per month**, with free egress. The allowance is shared with other account usage; storage fit alone does not establish a zero hosting bill. Standard storage is required for these free allowances.

[Pages Free](https://developers.cloudflare.com/pages/platform/limits/) permits **20,000 files** and **25 MiB per asset**; [Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) has corresponding free file/asset limits. The full committed-data Astro build previously produced **22,038 HTML pages before assets**, so the whole current Kotihiiri build cannot simply be uploaded as one Pages Free site. The configured 1,113-page build is a demo, not evidence that the full site fits.

The existing host plan already uses static R2 objects on the existing custom domain, with the map data served separately and cached. [R2 public custom domains](https://developers.cloudflare.com/r2/buckets/public-buckets/) support production access and caching; `r2.dev` is intended for development. This avoids the Pages file-count constraint. A Worker proxy fallback would instead have its own [Free request/CPU limits](https://developers.cloudflare.com/workers/platform/limits/) (100,000 requests/day and 10 ms CPU/request). Keep analysis offline, then publish static results. Domain registration and model-analysis costs are separate from static hosting allowances.

Before rollout, inventory all account buckets, verify custom-domain cache/CORS and exact PMTiles ranges, measure read operations and enforce the 8 GB account target during release staging. The older host plan's 6.5 GB council-site/data projection is not a live measurement and must not be added to the map while claiming comfortable free-tier headroom.

## Current development workspace

The initial scan found **39,453,022,881 bytes (39.45 GB)** excluding nested `.git` directories and symlinks. Approximate breakdown: source/build data **11.68 GB**, retained integration packages and reports **9.81 GB**, standalone preview build **8.40 GB**, public source outputs **8.40 GB**, and host/dependencies/tools about **1.17 GB**. The preview build duplicates the public tree, which also contains earlier editions. This is not a hosting requirement. No cleanup was performed; immutable releases and source evidence remain available.

Visitors load selected city/resolution data and lazy detail, not the entire serving dataset. The prior 1.30 MB maximum platform-data step is a Node/HTTP measurement that excludes full amenity startup and browser/GPU costs; it is not a full-page download or device-memory budget.
