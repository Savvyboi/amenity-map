# Final national-noise and source follow-on · 24 November 2026

The latest local review is **`public/data/platform-live/candidate-noise-20261124.json`**, selecting **`platform-vector-6aef9b80f37acf8bc868`**. Its manifest is **407,024 bytes**, SHA-256 **`113d2cfd07ca094ad3d9b73a97ce50e8a101095fa84e42dc30743aa4581ab915`**. It includes all [earlier data increments](data-increments-2026-11-24.md) plus the validated national road/rail day/night supplement. The earlier 511.4 MB review, original 0.7.0 package and all original pointers, sources, caches, immutable editions and isolated host integration remain intact. No public activation occurred.

Run `npm.cmd run dev -- --port 5181 --strictPort` and open `http://127.0.0.1:5181/?map.data=noise&map.domain=livability&map.municipality=091&map.metric=vayla_la_eq_day_road_contour_pct`. The explicit preview selection leaves current/default and earlier review views unchanged. The local preview reads identity source files; the production preflight separately exercises stored Brotli transport.

## Final measured allocation

Package: **`artifacts/production-data/production-885fd20d638c30975fc85f29`**. Only Brotli text bodies and native identity assets are future hosting inputs; the identity editions, upstream sources, build tools and caches remain local.

| Scope | Objects | Stored bytes |
| --- | ---: | ---: |
| Active graph | 10,413 | **514,923,759** |
| Active plus conservative activation version | 10,414 | **514,923,948** |
| Retained graph including complete original 0.7.0 rollback | 11,824 | **655,645,264** |
| Conservative retained activation peak | 11,825 versions | **655,645,453** |

The national-noise follow-on adds **3,480,330 active bytes** to the earlier review. Total measured active growth over the original **490,238,526-byte** Brotli baseline is **24,685,233 bytes**. The 500 MB aspiration is exceeded by **14,923,759 bytes**; the under-1 GB fallback holds for both active and retained data. The 4/5/8 GB enforcement policy remains unchanged. Whole-account inventory and monthly operations are still unmeasured. Neither the optional hybrid nor a lossy geometry representation was introduced.

## National noise and lossless archive fit

The [national supplement](noise-enrichment.md) covers all **383,020 exact H3 identities / 20 cities**, retaining separate LAeq day roads, night roads, day railways and night railways. Observed contour intersections total **22,003 / 20,519 / 2,566 / 2,661** respectively; point-band observations total **8,577 / 7,397 / 571 / 909**. A 75 dB value is explicitly the source's open-ended **above-75** class. Outside published model contours remains null, never a quiet observation. The source has modeled road intersections in all 20 cities and railway evidence in nine. Repairs to 4,056 queried road contour records remain explicit. This is modelled 2022 context, distinct from Lden, EU Lnight, Helsinki combined contours, actual street sound measurements and nighttime illumination.

The source-specific 87-object graph measures **178,788,682 decoded / 1,194,541 quality-5 Brotli bytes**, with 608,507,400 private upstream payload bytes. Its offline validator checks every H3 ID, range, source group, source/censor state and artifact pin. Seven dedicated regressions passed.

Adding the eight fields made the initial Kuopio archive **15,193,347 bytes**, failing the existing strict 15 MB archive gate. The opt-in [pinned Zopfli 0.4.3](https://pypi.org/project/zopfli/0.4.3/) fallback produces ordinary [gzip-compatible output](https://github.com/google/zopfli), with one iteration and four bounded build workers. It selects the smaller of gzip-9 and Zopfli for each unique tile body, preserves content deduplication and verifies the decompressed MVT bytes. Only an archive failing the existing gate invokes the fallback. The accepted Kuopio archive is **14,701,089 bytes**, a **492,258-byte** reduction, with exact original decoded geometry and observations. All other cities retain the normal gzip path. No archive or geometry budget was relaxed, no metric was dropped, and no client codec/format change was required.

`config/pmtiles-zopfli.v1.json` pins the build-only package version, Apache-2.0 licence and all 16 installed source/binary/metadata files. It lives under the private tool cache and is excluded from hosting. Explicit compression receipt and implementation hashes participate in the new tile identities; default packaging of older editions is unchanged. Four focused tests cover exact decoded bytes, content deduplication, corrupt output rejection, bounded workers, version/path gates, deterministic native packing and duplicate-frame rejection.

The final 20 archives total **126,818,847 bytes**, largest **14,701,089**. All **36,424 tiles** decode byte-for-byte to the retained encoder spool and contain all **52,853 r8 / 330,167 r9** identities. Receipt: `artifacts/data-work/offline-tiles-national-noise.json`. The actual platform loader traversed all 308 municipalities, 3,018 postal identities and 383,020 H3 IDs through **394 offline requests / 163,922,555 decoded bytes**. Complete scores remain unavailable and new source fields remain neutral with zero default scoring weight.

Final Brotli HTTP receipt **`artifacts/production-data/preflight-481cb1f67e4c77a4.json`** passes **89 requests / 5,967,953 response bytes**, including new national road/rail observations and an unknown point-band null, all earlier positive/zero/null service/transit checks, Atlas spatial evidence, all 11 histories and native rent data. All **40 active/rollback native archives** pass exact range checks with no HTTP content encoding; encoded text pins/decompression and range rejection pass. All selected and retained source bodies were rehashed. This is local Node acceptance; production-origin/CDN/browser/GPU/device/account checks remain open.

## Completed source-discovery gates

- [National daycare](service-catalog-discovery.md): nine metadata responses / 1,433,816 bytes, four tests and deterministic offline replay. Varda distinguishes centres from family-care types. The public organization schema has visiting addresses and operating status, but no documented coordinates or data reuse licence. No establishment/person records were requested. National geocoded coverage and missingness remain null; the existing verified source scope is four of 20 cities and five of the 100-municipality cohort.
- [Nature and shoreline](nature-access-discovery.md): 29 source responses / 2,738,921 bytes and a **34,471-byte** study catalogue with 31 points in five core cities (three enriched). Six Espoo visitor-route start areas match official published addresses; four mismatches are withheld, and separate structured entrances are absent. The other 25 shoreline points have unconfirmed public/pedestrian access. Pentala retains seasonal boat context. All route distances remain null. Six tests and offline validation pass. Native Metsähallitus data remain request/transfer-term gated. These studies add zero hosted bytes and do not replace the narrow accepted nature/beach endpoint estimates.

Fine nighttime illumination still needs permitted Finnish scenes and source/quality metadata. Semantic street analysis still needs an explicit local/free model/adapter contract and verified capture/quality selection inputs; the four real-image technical QA checks remain separate from **zero accepted semantic analyses**. National population allocation, broad entrance/public-access and field route acceptance, full Amenity consolidation and complete Livability score calibration remain open. No unavailable metric was filled from an unrelated proxy.

## Reproduction

```powershell
.venv/Scripts/python.exe -m pip install --no-deps --only-binary=:all: --target data/platform-cache/tools/zopfli-0.4.3 zopfli==0.4.3
.venv/Scripts/python.exe -m pipeline.noise_enrichment.sources --offline
.venv/Scripts/python.exe -m pipeline.noise_enrichment validate --manifest public/data/noise-enrichment/releases/noise-enrichment-f8fe6ce302fc901b73b6/manifest.json
node --max-old-space-size=6144 pipeline/platform_tiles/build.mjs --core-manifest public/data/livability-core/bundles/core-environment-80e912dd1f7a02d23cca.json --transit-manifest public/data/transit-expansion/releases/transit-25bf6d72b523e95bde68/manifest.json --data-supplement public/data/transit-expansion/releases/scheduled-transit-0dcb1eff47d09d5ed2b8/manifest.json --data-supplement public/data/service-enrichment/releases/services-30d2e5b848bf487ded86/manifest.json --data-supplement public/data/environment-enrichment/releases/environment-enrichment-6d86410c2d37a9f09136/manifest.json --data-supplement public/data/noise-enrichment/releases/noise-enrichment-f8fe6ce302fc901b73b6/manifest.json --zopfli-receipt config/pmtiles-zopfli.v1.json
node --experimental-strip-types scripts/stage-platform-tiles.mjs public/data/platform-tiles/manifest-4f11b11d1f66472cdcc5.json --base-pointer public/data/platform-live/candidate-data-20261124.json --livability-bundle public/data/livability-core/bundles/core-environment-80e912dd1f7a02d23cca.json --data-supplement public/data/transit-expansion/releases/scheduled-transit-0dcb1eff47d09d5ed2b8/manifest.json --data-supplement public/data/service-enrichment/releases/services-30d2e5b848bf487ded86/manifest.json --data-supplement public/data/environment-enrichment/releases/environment-enrichment-6d86410c2d37a9f09136/manifest.json --data-supplement public/data/noise-enrichment/releases/noise-enrichment-f8fe6ce302fc901b73b6/manifest.json --candidate-path public/data/platform-live/candidate-noise-20261124.json
node scripts/package-production-data.mjs --candidate data/platform-live/candidate-noise-20261124.json --encoding br --supplements artifacts/data-work/retained-baseline.json
node --experimental-strip-types scripts/check-production-data.mjs --package artifacts/production-data/production-885fd20d638c30975fc85f29 --http
```

The actual run built Kuopio once with the fallback, then reused its immutable pin through `--merge-tiles` while building the other 19 cities. A full rebuild follows the same source/method identities and native outputs. Dependency installation is local build setup; no paid service, credential, image upload, account modification or remote publication is part of these commands. **185 Python tests, 103 JavaScript tests, TypeScript and source/native artifact checks pass.** Production HTTPS/CDN/browser/GPU/device/account acceptance remains separate.
