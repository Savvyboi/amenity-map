# Compact map delivery

24 November 2026. Data from the module 0.7.0 named review candidate **platform-vector-6e2e4619313b4ed8ce27**, the 100-municipality amenity catalogue and the existing previous platform/pilot graph. MB and GB are decimal. The totals cover map data, with the application, host and account measured separately.

## Recommendation

Ship a byte-preserving stored-Brotli format as the first review candidate. The current data encodes to **490.2 MB active / 494.1 MB retained**, a measured 84.2% reduction in active bytes. Serving it still requires a versioned packaging and origin metadata change. Keep PMTiles and downloadable CSV.gz in their original representations.

Use the **354.8 MB hybrid** as the next delivery format. Lossless visible WebP saves 93.8 MB, retiring duplicate Livability JSON from the new manifest saves another 20.0 MB after Brotli, and the compact amenity lookup/geometry/evidence package saves a further 21.6 MB. The hybrid also makes the overview usable before loading exact geometry. Preserve all existing analyses and full facility evidence. **396.4 MB** is a measured intermediate allocation if the team wants the raster saving while retaining the existing analytical representation and legacy artifacts.

| Current-scope option | Active / retained MB | Active reduction | User-facing result and interaction | Work and uncertainty |
| --- | ---: | ---: | --- | --- |
| Stored Brotli on eligible JSON/GeoJSON | **490.2 / 494.1** | **84.2%** | Same files, pins after decode, maps, exact cells, labels, six categories, evidence and fallback. Smaller responses still inflate to the same JSON. | Low. Real loaders and all 20 archive ranges passed over loopback. Validate production encoding, cache, CORS and older client expectations. |
| Baked WebP with existing lookup | **396.4 / 400.3** | **87.2%** | Identical visible heat pixels and existing analytical behavior. Same startup JSON allocation. | Low to medium. Pin the smaller WebP bodies, use correct MIME in the image loader and revise manifests. |
| Baked WebP plus compact lookup | **333.9 / 357.7** | **89.2%** | Same smoothed overview, text values, IDs, labels and full lazy evidence. Clicks pick a nearby cell center, which can pick a different fragment at coast or boundaries. Exact 250 m polygons, outlines and polygon hit testing are absent. | Medium. Closest-center clicks need an explicit approximation label. Only 21.0 MB below the exact hybrid. |
| **Hybrid**, baked overview plus exact geometry on demand | **354.8 / 378.7** | **88.6%** | Same visible overview, exact published fragments, values, six categories and full evidence. Keyboard search reads the compact index without geometry. First exact map click or zoom loads geometry. | Medium. Cohort round-trip passed. Integrate worker/index/cache, all UI routes, context and accessibility. Mobile/GPU and CDN performance need acceptance. |
| Hybrid with one listed facility per category | **353.1 / 377.0** | **88.6%** | Exact cells and scores retained. Drops every listed facility after the first, including its cell-specific time and evidence link. The original nearest time, within-15-minute lower bound, method and source population remain. | Medium plus product change. Removes **307,150 of 804,588** published facility observations for 1.7 MB saved. |

“Retained” adds the existing previous platform and original walking pilot, sharing identical objects. It includes the older platform artifacts still needed by that pointer. If the hybrid is considered later, a full Brotli 0.7.0 rollback alongside it would take **626.8 MB / 17,657 objects**. For the selected first rollout, host the single Brotli package with the rollback data already included. Keep the uncompressed release and source caches local. Tables exclude an extra mutable pointer version and the small revision to top-level manifests/catalogs. See [the selected Brotli package and rollout budget](production-packaging.md#selected-brotli-package).

## Verified inventory and what changes

The production checker rebuilt the reachable inventory and verified the exact source pins and pointer snapshots. The compression pass independently read and hashed **10,177** objects, including pointer snapshots, and verified **9,455 text codec round trips**. The active graph contains **10,125 objects / 3,103,902,062 bytes**. The retained graph is **3,123,459,857 bytes**.

| Major active family | Original MB | Stored Brotli MB |
| --- | ---: | ---: |
| Amenity detail evidence, 6,278 blocks | 1,317.85 | 35.14 |
| Amenity cell geometries and values | 525.60 | 45.43 |
| Amenity detail index | 45.43 | 1.80 |
| Amenity roads, land and other context | 230.76 | 67.09 |
| Amenity baked PNG, seven per regional release | 165.71 | 165.71 |
| Legacy Livability analytical JSON reachable through the candidate manifest | 279.48 | 19.99 |
| Livability text indexes and lazy evidence | 307.69 | 20.22 |
| Livability PMTiles, 20 archives | 116.07 | 116.07 |

Brotli quality 5 bytes are the payloads that would be **stored**, replacing identity representations. Dynamic CDN compression by itself offers no storage saving. SHA-256 and size pins for the existing loaders still apply to decoded bytes. Packaging would separately pin stored bytes and set `Content-Encoding: br` with the encoded length. PMTiles need identity encoding, exact 206 ranges, a pinned full archive size and consistent validators. The CSV.gz files remain file downloads. For the sampled Brotli origin, the actual amenity, Livability, Atlas history and previous-edition loaders passed, including positive/zero/null amenity cases where present, HSL and Föli zero and null, original source context, and strict ranges from all 20 archives. Every original metric, geometry and source-evidence body retains its exact bytes after decode.

- **Amenity overview.** The current release already has interpolated heatmaps baked by category. The prototype replaces the 693 PNGs with 693 WebPs totaling **71,866,804 bytes**. It verifies each RGBA value wherever alpha is nonzero, and the full original alpha mask. RGB under fully transparent pixels is normalized to zero. The same source interpolation, smoothing across connected land, palette and data mask remain. Two presentations still share the same seven category bodies. The thermal image covers the reported region bounds and can be fetched without the analytical geometries. No per-zoom raster pyramid or per-presentation asset duplication was added.
- **Amenity lookup and exact detail.** A position-based index reconstructs published EPSG:3067 grid IDs from integers and retains strings, exact scores, labels and categories. Result masks distinguish absent fields, null and numeric zero. A dictionary shares each distinct facility ID/display-name pair within a region. Exact content includes the original times, counts and population/method evidence. The published ID deterministically yields the same 5 km evidence block as the original index. Integer coordinate deltas reconstruct every published vertex exactly, including clipped fragments and holes. Reconstructing an unclipped 250 m square from the ID would change boundary and coastal geometry. The navigation index uses an approximate focus point rounded to six decimals.
- **Livability and Atlas.** The existing 20 real PMTiles already bake multi-metric vector layers for r8/r9, with a text index and 64 lazily loaded evidence partitions per city. They stay in the projection with all **383,020 identities**, source-specific transit/context and the 3,018 postal/308 municipal Atlas data, 104-field sidecar, 11 histories, comparison and CSV downloads. The 87 duplicate candidates belong to vector-covered municipality/resolution pairs. The 0.7.0 selected-candidate branch uses vector indexes for all 20 cities. The current schema requires at least one legacy artifact for available domains and must accept vector-only domains explicitly before those references can be retired. Historical manifests and the previous platform graph retain their original semantics. Preserve clipped H3 boundaries, native ranges and the text evidence fallback. Replacing a clipped fragment with a canonical H3 hex would move edges, and deleting r9 would remove the 330,167 high-resolution fragments and associated per-cell readings.
- **Context, search and accessible navigation.** The estimate retains the original municipal/place catalogs, place source refs, nearby names, roads, land, candidate oasis markers, search data and attribution. The review canvas implements region/category controls, a visible legend, ID/name lookup, keyboard selection, source links and lazy evidence. Its compact overview defers the town-scale context and facility search bodies that production must integrate. The existing production experience also needs equivalent area/facility/postal search, FI/SV/EN, accessible status and focus, exact boundary selection, view/locale state, local notes/favorites and two presentations. The review is an English Canvas 2D data prototype, with no production host or MapLibre integration. The lossless WebP path reduces bytes across formats, while browser decoding still produces RGBA textures. For constrained devices, materialize geometry in a worker or shard it further when actual viewport timings justify the additional objects and lookups.

All **852,350** amenity fragment IDs, detail-block mappings, published coordinates and detail payloads round-tripped across 99 release packages covering 100 municipalities. Tests counted **664,696 overall zeros**, **6,938 overall nulls**, **4,562,368 category zeros** and **41,628 absent category records**. Every facility citation resolved to a place in the original region catalogue and stayed within the source cutoff. The nearest-only variant was verified against the exact truncation of each category evidence list.

## Browser checks

A cold loopback Chromium trial for each mode at a **390 × 844** emulated viewport verified keyboard activation, details compared with original pinned evidence, and layout without overflow. The hybrid loads exact geometry when zooming in. Clicks on interior points derived from the original published polygons selected the matching cells in all three regions. Payloads are HTTP body bytes for the review flow with theme/harness and app omitted. The original identity/Brotli trials fetched the context and facility bodies the original loader eagerly requests. The hybrid initially fetches two compact lookup objects and one image. Production catalog/pointer overhead, WebGL/GPU, actual context/facility activation, decompressed memory and real network latency need separate checks.

| Region | Identity startup MB | Brotli startup MB | Hybrid startup MB | First evidence KB, Brotli → hybrid | Exact geometry KB, hybrid |
| --- | ---: | ---: | ---: | ---: | ---: |
| Helsinki, dense | 16.675 | 3.622 | 0.256 | 67.1 → 94.4 | 179.5 |
| Turku–Raisio, medium | 9.213 | 1.927 | 0.270 | 1.0 → 23.5 | 146.8 |
| Pedersöre, rural | 5.354 | 0.930 | 0.229 | 0.8 → 1.5 | 139.4 |

The first hybrid evidence request also loads the region dictionary, which explains why the first detail can transfer more even though the whole hybrid graph is smaller. Retain that immutable dictionary for later clicks, cap the block cache and compare smaller dictionary shards on midrange hardware. Local desktop Chrome startup was on the order of tens of milliseconds and the compact exact geometry step was on the order of single-digit milliseconds. See raw timings in the receipt. They include varying local scheduling. JSON timing measures digest and parsing after native content decoding. Raster timing includes fetch and bitmap decode, and none of these timings establish mobile CPU or GPU memory.

## Full planned scope and budget

**Final measured follow-on:** national road/rail day/night data are now integrated too. The Brotli-only final review measures **514,923,759 active / 655,645,264 retained bytes**, with the full original rollback graph and a lossless gzip archive fit. This is **24,685,233 active bytes** above the original Brotli baseline. The optional hybrid remains unactivated. Use [the final measured allocations](data-followons-2026-11-24.md) for landed scope; semantic street and fine nighttime outputs remain unmeasured.

**Measured data increment, 24 November:** the new Brotli review graph adds the accepted transit/services/six-city environmental/Atlas data for **21,204,903 active bytes**, reaching **511,443,429 active / 652,164,934 retained bytes** with complete 0.7.0 rollback. This is the actual landed allocation; do not reserve those completed layers a second time in the older broad forecasts. Still-unavailable semantic street and fine nighttime outputs require real measurements. Four real images have technical QA only; accepted semantic analyses remain zero. See [the current measured budget](data-increments-2026-11-24.md). The hybrid remains optional and has not replaced the Brotli format.

The hybrid has **145.2 MB** of active headroom under 500 MB. The current feature scope stays intact in that calculation. Future enrichment allocations are assumptions:

| Street-result and layer scenario | Per target record | Aggregate + other layers | Projected active with hybrid |
| --- | ---: | ---: | ---: |
| Compact design target | 48 stored bytes | 25 + 50 MB | **494.3 MB** |
| Roomier fallback | 96 stored bytes | 50 + 100 MB | **633.7 MB** |
| Previous design allowances | 300 stored bytes | 50 + 200 MB | **1,007.4 MB** |

These calculations assume all **1,342,034 target records** from **33,550.834 km** of eligible roads at four suitable photos per 100 m. **Zero real photos have been selected or analyzed.** Results from a representative real batch must establish whether dictionaries, packed measurements, road/cell IDs and capture/source/method provenance can fit the 48-byte average inclusive of indexes. With 75 MB for other outputs, about 52 stored bytes per planned result remain under 500 MB. With 250 MB for the other outputs, staying below 1 GB leaves about 294 stored bytes per result. Image and thumbnail bytes are excluded by design. Report actual coverage, gaps and confidence. If individual source-linked records exceed budget, retain them offline and publish source-linked aggregates only with a product decision. Public point-by-point evidence would be lost in that alternative. No complete livability score is asserted.

## Cloudflare and release acceptance

Pages Free allows **20,000 files** and **25 MiB per asset**. The full Kotihiiri host previously emitted **22,038 HTML pages alone**. Map compression cannot make that complete host fit Pages Free. R2 Standard includes **10 GB-month, 1 million Class A and 10 million Class B operations per month** with free egress. Static R2 behind the planned custom domain still works as the architecture, with explicit cache rules for JSON/binary assets, CORS for pins/ranges and separate cache behavior for mutable pointers. [Pages limits](https://developers.cloudflare.com/pages/platform/limits/) · [R2 pricing](https://developers.cloudflare.com/r2/pricing/) · [R2 public buckets](https://developers.cloudflare.com/r2/buckets/public-buckets/) · [Cloudflare cache behavior](https://developers.cloudflare.com/cache/concepts/default-cache-behavior/)

The hybrid models **10,236 active objects** and **10,375** with previous platform/pilot. A cold publication at one PUT per active object would be about 10,236 Class A operations, plus listing, retries and any multipart/staging activity. The review hybrid overview uses three map-data GETs, the first evidence uses two and exact geometry uses one on these three regions. Full production visits also include pointer/catalog requests, optional context, changing categories, Atlas or Livability, and native tile range reads. Estimate Class B as cold origin reads after browser/CDN cache hits plus revalidations, HEAD/verification requests and all other bucket traffic. For example, 100,000 visits × 20 origin reads is 2 million Class B operations before the rest of the account. Measure actual requests, cache hits, immutable version counts and whole-account peak bytes. No account usage, origin configuration or live quota fit was verified.

A full switch needs fresh encoded/decoded integrity pins, the version-aware manifest contract, real web readers and exact original/new loader parity. Keep a bounded decode path, no-transform/range handling, staged verification and rollback. Verify pre-encoded Brotli through the real custom domain and a supported browser matrix. If that origin strips or double-encodes it, serve an explicit immutable compressed format with client-side decompression and an assessed browser support path or retain the identity release during transition. A server-side database, a per-view paid API and a production Worker are unnecessary for the measured design.

## Reproduce and review

From the repository root:

```powershell
node prototypes/map-delivery/inventory.mjs
.venv/Scripts/python.exe prototypes/map-delivery/rasters.py
node prototypes/map-delivery/build.mjs
node prototypes/map-delivery/summarize.mjs
node --experimental-strip-types prototypes/map-delivery/check-runtime.mjs
node prototypes/map-delivery/check-browser.mjs
node prototypes/map-delivery/serve.mjs
```

The server prints a loopback URL. It only serves the three sample regions and the review assets. Choose **Baked overview and exact cells**, use the cell list or search, and zoom in or click the map to trigger exact geometry. Select the other delivery modes to compare. Use `AMENITY_CHROME` for a different Chrome binary. The Windows benchmark ran Chrome's software-canvas test inside the existing workspace sandbox with `AMENITY_ISOLATED_BROWSER=1` because the default Chrome GPU process could not start there. The browser script defaults to normal Chrome isolation and uses a dedicated profile for the local fixture.

In `artifacts/map-delivery-prototypes/`, `inventory-benchmark.json` and `inventory-objects.json` give verification and per-object bytes and hashes. `raster-benchmark.json` records pixel checks and per-raster hashes. `compact-benchmark.json` gives cohort counts and region packages. `comparison.json` gives exact totals and projections. The loopback checks are in `original-runtime-brotli.json` and `browser-benchmark.json`. `helsinki-hybrid-mobile.png` shows the mobile review. All work used an isolated local prototype and preserved the host worktree, current/candidate pointers, immutable source files and raw caches.
