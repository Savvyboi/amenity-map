# Production data packaging and preflight

**Final national-noise follow-on:** `production-885fd20d638c30975fc85f29` packages `candidate-noise-20261124.json` / `platform-vector-6aef9b80f37acf8bc868`, retaining the complete original 0.7.0 rollback. It measures **514,923,759 active / 655,645,264 retained / 655,645,453 conservative peak bytes**. Final preflight `preflight-481cb1f67e4c77a4.json` passes all pins/decompression and actual loaders over **89 requests / 5,967,953 response bytes**, with exact ranges from all **40 active/rollback archives**. The optional pinned Zopfli fallback changes only native gzip generation for the oversized Kuopio archive; MVT geometry and values remain exact, PMTiles remain identity-encoded and every archive stays below 15 MB. [Final allocation, source scope and commands](data-followons-2026-11-24.md). All prior packages and pointers remain intact; there was no upload, activation or account change.

## New data-review package · 24 November 2026

`production-5e57533068328badb800c3e4` packages the separate `candidate-data-20261124.json` / `platform-vector-70460e2f6446b12264db` review graph as Brotli text plus native identity formats. It measures **511,443,429 active / 652,164,934 retained bytes**, or **652,165,123** at conservative activation peak, including the complete 0.7.0 baseline rollback, original previous platform and walking pilot. Original package `production-1140121b723cc702f6b11293` remains intact. No upload or activation occurred.

The new optional supplemental-root `scope:'rollback'` counts a bounded graph only in retained accounting. Explicit nested `kind:'artifact'` pins remain opaque, so retained provenance cannot crawl into raw sources. Existing default package behavior and IDs are unchanged. The rollback descriptor and original pointer snapshot are immutable; no deletion, automatic pruning or rollback command was added. Encoded/stored and decoded pins stay distinct and PMTiles keep native ranges. Twelve focused package tests pass, including retained-only scope, opaque provenance, tampering, payload decode and HTTP encoding/ranges.

```powershell
node scripts/package-production-data.mjs --candidate data/platform-live/candidate-data-20261124.json --encoding br --supplements artifacts/data-work/retained-baseline.json
node --experimental-strip-types scripts/check-production-data.mjs --package artifacts/production-data/production-5e57533068328badb800c3e4 --http
```

`preflight-0b59cf87340562d2.json` passes all selected/retained pins, staged payloads and actual loaders over **88 requests / 5,931,921 response bytes**, including matched positive/zero/null transit, scoped service absence, school/vegetation/day-noise evidence, the new Atlas spatial catalogue, unchanged history/native rents and exact ranges from all **40 active/rollback archives**. Active bytes exceed the 500 MB aspiration by 11.4 MB and meet the under-1 GB fallback. The 4/5/8 GB enforcement policy remains unchanged; account totals, monthly operations and production HTTPS/CDN/client/device acceptance are still unverified. [Full source/coverage and measured allocations](data-increments-2026-11-24.md).

The following sections document the preserved original 0.7.0 package and its earlier baseline checks.

21 November 2026. Implemented a deterministic, verified **upload inventory**, not a deployment or another 3.1 GB copy. Existing public URLs, current/candidate pointers and immutable source files remain unchanged. No credentials, cloud inventory, remote settings, upload, push or deletion were used.

## Selected Brotli package

24 November 2026. The hosting plan uses only the stored Brotli package for the 0.7.0 graph, with its previous platform and walking-pilot rollback data. The complete uncompressed release stays local. The named `candidate-next.json` selection produces **`artifacts/production-data/production-1140121b723cc702f6b11293/`**. It preserves the exact selected keys, decoded lengths and SHA-256 hashes of the identity package, including both previous roots.

| Scope | Objects or versions | Stored bytes |
| --- | ---: | ---: |
| Active graph | 10,125 | **490,238,526** |
| Active graph and proposed activation version | 10,126 | 490,238,715 |
| Retained graph including the previous platform and original pilot | 10,177 | **494,110,709** |
| Conservative activation peak for the single hosted namespace | 10,178 | **494,110,898** |

The active graph is **84.2% smaller** than the identity selection. Across the retained graph, **9,292 keys** use quality-5 Brotli and **885 keys** keep their identity bodies. The package stages **9,287 distinct Brotli bodies** under `payloads/br/` totaling **207,013,813 bytes**. The inventory maps each staged body to its original public URL key. Identity bodies are read from their pinned sources or the pointer snapshots. PMTiles, raster images, downloadable CSV.gz, mutable pointers and immutable text that would grow stay in identity representation. The default identity package keeps revision 1 and its package ID. Opt-in Brotli uses revision 2 with separate stored and decoded pins.

```powershell
npm.cmd run production:package -- --candidate data/platform-live/candidate-next.json --encoding br
npm.cmd run production:check -- --package artifacts/production-data/production-1140121b723cc702f6b11293 --http
```

- **Local preflight.** `preflight-b278226c080897f2.json` records a complete source rebuild, installed payload hash checks and exact decompression. Existing loaders passed regional amenity and lazy detail, the original pilot, Helsinki and Turku Livability evidence, the previous platform, Atlas history and native rent data, and unencoded exact 206 ranges from all 20 PMTiles archives. The HTTP test recorded **63 requests and 4,823,358 response-body bytes**, including encoded HEAD metadata and rejection of a range request on a Brotli JSON object.
- **Isolated host browser.** `browser-production-1140121b723cc702f6b11293.json` records a 390 × 844 Chromium check on the existing 0.7.0 Astro build with a separate loopback data origin. Turku amenity detail, Helsinki HSL evidence and an observed zero, one canvas, four native range responses and the viewport width all passed. The same 45 map-data responses transferred **6.31 MB** with Brotli versus **31.94 MB** in the identity run. This measures the sampled interaction sequence, with software WebGL and loopback HTTP.
- **Future HTTPS staging.** Stage the Brotli package in one fresh R2 bucket or versioned URL prefix, preserving manifest-relative keys. Use the same namespace after acceptance so staging and rollout share the uploaded objects. Roll back via the previous pointer and its graph in this package. Set `Content-Encoding: br` on already encoded bodies and retain the JSON or GeoJSON MIME type. Keep `no-transform` and exact identity byte ranges for PMTiles. Test CDN cache, Content-Encoding/Length, decoded pins, client encoding support and cross-origin ranges before shifting traffic. The map allowance is **494.1 MB**, with other account objects counted separately. Cloudflare configuration, account totals and public activation remain pending. [Cloudflare compression rules](https://developers.cloudflare.com/rules/compression-rules/) · [R2 public buckets](https://developers.cloudflare.com/r2/buckets/public-buckets/)

## Final named candidate package

The final explicit `data/platform-live/candidate-next.json` selection points to `platform-vector-6e2e4619313b4ed8ce27`, with manifest SHA-256 `ce9266d744ab27a1685515ef6d40475d384ee533d68d6e72302a8d5fb10e9ec1`. Its verified package is **`artifacts/production-data/production-171c43dfe44d4f06908f134f/`**, and actual-loader HTTP receipt is **`artifacts/production-data/preflight-1922024e09e43f92.json`**. The default candidate and shared current remain unchanged. The earlier baseline package described below is retained separately.

| Final selection scope | Keys / versions | Stored bytes |
|---|---:|---:|
| Selected active graph | 10,125 keys | 3,103,902,062 |
| Active graph plus planned current-pointer bytes | 10,126 keys | 3,103,902,251 |
| Retained previous platform/pilot union | 10,177 keys | 3,123,459,857 |
| Conservative activation peak | 10,178 versions | 3,123,460,046 |

The final conservative active/retained checks pass with **896,097,749 / 1,876,539,954 bytes** of headroom under the 4/5 GB targets. The 8 GB account target permits at most **4,876,539,954 additional measured bytes** at that peak; actual account storage and operations remain unverified. The package itself occupies **8,967,634 local bytes** with zero payload copies. The runtime graph includes exactly the **10 referenced HSL transit-expansion objects**, not any unreferenced street-plan reports. Twenty PMTiles archives total **116,069,852 bytes**. No automatic supplemental scan was used.

Final HTTP verification passed **57 requests / 24,340,963 response bytes**, actual regional/pilot loads (4,721 / 4,615 cells), candidate detail (4,089 rows), prior current (673 rows), Atlas 11 history fields and candidate lazy evidence, plus exact ranges from all 20 archives. Responses preserve identity transport bytes with statuses 200/206, and HEAD/CORS OPTIONS checks pass. These are local Node checks with the production inventory, not production-origin/browser/device/account acceptance.

```powershell
node scripts/package-production-data.mjs --candidate data/platform-live/candidate-next.json
node --experimental-strip-types scripts/check-production-data.mjs --package artifacts/production-data/production-171c43dfe44d4f06908f134f --http
```

## Concrete output

Original default-candidate baseline package: `artifacts/production-data/production-c8e565a58f94200c6383df8f/`. The final named-candidate results above supersede its storage figures for that explicit selection.

- `inventory.json`: exact object keys, local source locations, groups, decoded SHA-256/byte pins, stored SHA-256/bytes, storage encoding and response headers. The ID hashes the canonical inventory, including selected manifest pins and the production policy hash.
- `snapshots/<sha256>.json`: three unique local snapshots of four mutable root pointers; identical amenity/pilot pointer bytes share a snapshot. These snapshots make the upload/rollback plan reviewable without modifying public pointers.
- `upload-plan.json`: ordering, CORS/header contract, expected current hash, atomic activation and rollback source snapshots, plus per-release PUT bound. It is a dry run with no uploader or account access.
- `receipt.json`: inventory hash, full source verification and storage gates. The selected package occupies **8,959,180 local bytes**, largely readable object metadata, with zero binary/analytical payload copies. It is not itself a tree to upload.

`scripts/package-production-data.mjs` follows the explicit amenity catalogue/municipal/pilot and platform runtime contracts, including vector indexes/evidence and Atlas workspace artifacts. Platform top-level evidence is opaque, matching the existing runtime: it does not recursively publish rich core/source outputs merely because provenance describes them. It never scans all of `public/`. Each reachable file is size- and SHA-256-verified, deduplicated by exact URL key, and checked for public-root escape, excluded path/type and conflicting pins. Legacy amenity top-level pointers do not contain manifest hash fields; the package records and freezes their measured manifest hashes, then verifies all referenced artifact pins. Platform root pins and regional child pins are checked before traversal.

`scripts/check-production-data.mjs` rebuilds that exact reachable inventory and rehashes every source, compares all inventory metadata and the policy, verifies pointer snapshots/plan/receipt and rejects stale or injected objects. It can then serve only those inventory keys over a local HTTP origin and run the actual application loaders and strict PMTiles range source. It revalidates source bytes when serving; this local origin is verification tooling, not a production server.

## Measured storage and objects

| Scope | Objects / versions | Stored bytes |
|---|---:|---:|
| Selected amenity + vector/Atlas candidate graph | 10,115 keys | 3,095,114,684 |
| Same active graph plus proposed current-pointer bytes | 10,116 keys | 3,095,114,873 |
| Full retained union: active, previous platform and original pilot | 10,167 keys | 3,114,672,479 |
| Conservative activation peak, retaining an extra 189-byte pointer version | 10,168 versions | 3,114,672,668 |

The first/third rows exactly reproduce `audit-storage.py`. The activation gate conservatively counts the candidate bytes at the current key as well as both original pointer representations; it does not assume a free staging copy. No duplicate hosted staging prefix is proposed. A real deployment retaining other staged objects must include them through the separate account input.

The 4 GB active and 5 GB retained gates pass with **904,885,127** and **1,885,327,332** bytes of conservative headroom. Account headroom is **4,885,327,332 bytes** before other bucket/site/unreferenced/staging data. That is capacity for measured other objects, not evidence that the account currently fits. The 8 GB whole-account check is explicitly **unverified** until the caller supplies a measured account inventory. R2 monthly operation usage/free-tier compliance is also unverified.

| Stored artifact type | Objects | Bytes |
|---|---:|---:|
| JSON | 9,145 | 2,538,035,905 |
| GeoJSON | 300 | 290,041,012 |
| PMTiles | 20 | 115,581,103 |
| Derived amenity surface PNG | 700 | 167,319,008 |
| Existing Atlas CSV.gz downloads | 2 | 3,695,451 |

Only named derived `surface-*.png` map surfaces are admitted as raster image assets. Street photos/thumbnails, arbitrary PNG/JPEG/WebP, raw satellite rasters, SQLite/spatial indexes, build/cache/spool paths, tarballs and other excluded types fail. The existing Atlas `.csv.gz` files are downloadable gzip-format artifacts: their pins hash the gzip file bytes. They use `application/gzip` and **no HTTP Content-Encoding**, so pins do not describe inflated CSV.

This original identity package uses `stored.encoding: identity` for every object. Stored and decoded pins are equal, and PMTiles uses native byte ranges. The selected Brotli package above uses separate pins and stores pre-encoded text bodies.

## Upload and atomic pointer order

The plan uploads/verifies immutable objects before exposing pointers, preserves exact URL keys, refuses conflicting immutable keys, and uses long immutable cache metadata with `no-transform`. Root pointers use `no-cache, no-transform`. PMTiles requires exact 206 ranges, total sizes, stable strong provider ETags and no Content-Encoding. Provider ETags are not assumed to equal SHA-256; the upload contract preserves the hash as metadata and verifies actual bytes. CORS permits GET/HEAD and Range/conditional request headers and exposes range/length/cache/ETag response headers.

After production-origin/browser/device/data acceptance, the planned final action is a single atomic object replacement of `data/platform-live/current.json`, from the candidate snapshot, conditional on the recorded previous SHA-256. Use a supported conditional operation or a single-writer lock with immediate comparison. Rollback similarly restores the saved previous snapshot after verifying its immutable graph. The plan records **10,168 maximum planned PUTs** if nothing exists and current is activated; this is one release plan, not a monthly operation forecast. Nothing activates or rolls back automatically.

## Verification

Eight focused regression tests pass: exact traversal/deduplication and reproducibility, alternate named candidate selection through the API/CLI, no binary copies, same-size tampering, stale/injected inventory, corrupted snapshots, excluded/encoded paths, conservative staging/account budgets, opt-in supplements with opaque provenance, and HTTP range/header/key enforcement. TypeScript passes.

The real selected-package HTTP receipt is `artifacts/production-data/preflight-b3af625855d5f881.json`: **57 requests / 24,339,126 response bytes**, actual regional Turku **4,721** cells, legacy pilot **4,615** cells, candidate detail **4,089** rows, previous platform **673** rows, Atlas **11** history fields, candidate lazy evidence and exact ranges from **all 20** PMTiles archives. Statuses are 200/206, with no HTTP Content-Encoding; HEAD and CORS OPTIONS checks also pass. This samples actual loaders against the complete rehashed inventory. It is not a traversal of every application state, production CDN acceptance, real-device memory measurement or live-account audit.

## Exact commands

```powershell
node scripts/package-production-data.mjs
node --experimental-strip-types scripts/check-production-data.mjs --package artifacts/production-data/production-c8e565a58f94200c6383df8f --http
node --experimental-strip-types --test tests/production-package.test.ts
npm.cmd run check
```

Re-running packaging verifies the data again and returns the same ID; it refuses different contents in an existing package file. Preflight results live adjacent to the immutable package, with a report name derived from package/account-input/check mode.

Account input is explicit and separate:

```powershell
node --experimental-strip-types scripts/check-production-data.mjs --package artifacts/production-data/production-c8e565a58f94200c6383df8f --account-inventory path/to/measured-account-inventory.json
```

Required JSON shape (replace the illustrative objects with the actual complete measurement):

```json
{
  "schema_version": 1,
  "measurement": { "as_of": "2026-11-21T00:00:00Z", "source": "Describe real account export and scope here" },
  "scope": "all-account-objects-excluding-proposed-map-keys",
  "other_account_objects": [{ "bucket": "site", "key": "index.html", "stored_bytes": 1000 }],
  "unreferenced_map_objects": [{ "bucket": "map", "key": "old-output.json", "stored_bytes": 2000 }],
  "temporary_staging_objects": [{ "bucket": "map", "key": "staging/output.json", "stored_bytes": 3000 }]
}
```

All three arrays are required, even when empty. Include all other public/private buckets and current staged/unreferenced objects, excluding the proposed map keys already counted here. Duplicate bucket/key entries, negative/unsafe sizes and missing measurement scope/date/source fail. Preflight adds every supplied byte and the conservative activation version, and exits 2 on excess. This is arithmetic against caller-supplied evidence; it never labels it a live cloud audit or proves monthly operation allowance compliance. No cleanup is performed to make a failing budget pass.

Future explicit supplements can be selected with `--supplements pinned-roots.json`; they are never added automatically. This file is an array of `{ "key": "data/.../manifest.json", "bytes": 123, "sha256": "...", "kind": "manifest" }` or `kind: "artifact"`. Manifest mode follows pinned local references and nested `manifest*.json` descriptors; ordinary JSON artifacts remain opaque. Use artifact mode for provenance that mentions non-runtime rich/raw data. Every supplement is included in active/retained accounting and gets a distinct content-addressed package ID. The default four roots are unchanged. At most 16 supplemental roots are accepted.

## Alternate named candidate

`--candidate` selects another pinned platform pointer without changing the previous/current selection or touching either public pointer. Both a public-relative key and a local pointer filename are accepted:

```powershell
node scripts/package-production-data.mjs --candidate data/platform-live/candidate-next.json
node scripts/package-production-data.mjs --candidate public/data/platform-live/candidate-next.json
```

The selected candidate must be a distinct JSON pointer under `public/`; `current.json`, duplicate selected keys and paths outside the public root are rejected. The default remains `data/platform-live/candidate.json`. Selection is recorded in `inventory.json`; `check-production-data.mjs --package <folder>` rebuilds from those recorded roots and does not need another `--candidate` argument. Its HTTP checks likewise use the recorded candidate. A regression test corrupts the default candidate after packaging an alternate and verifies that preflight still checks the intended alternate graph. Tests also exercise the actual CLI with a local absolute pointer path and reject selecting current as candidate.
