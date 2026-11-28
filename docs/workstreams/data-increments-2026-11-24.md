# Source-pinned data review · 24 November 2026

The new local review pointer is **`public/data/platform-live/candidate-data-20261124.json`**, selecting **`platform-vector-70460e2f6446b12264db`**. Its manifest is **389,080 bytes**, SHA-256 **`f1ad96f9d3c9917a3286f250ea915c565ca41d851d5bfae92aeeaa84e978ede9`**. The existing `current.json`, `candidate.json`, `candidate-next.json`, original 0.7.0 package, sources, caches and isolated Kotihiiri integration remain intact. Three explicitly authorized GPT-6.2 Sol subagents supplied independent increments; the primary agent completed shared contracts, independent verification, audit corrections, integration and packaging.

## Measured delivery

Only Brotli text bodies and identity native-format objects are intended for future hosting. The complete identity editions and original sources remain local. No upload, deployment, push, account change, public activation or deletion of existing data occurred.

| Scope | Exact stored bytes |
| --- | ---: |
| New active graph, 10,325 objects | **511,443,429** |
| Active graph plus conservative pointer activation version | **511,443,618** |
| Retained union, including complete 0.7.0 rollback, 11,736 objects | **652,164,934** |
| Conservative retained activation peak | **652,165,123** |
| Original 0.7.0 Brotli active graph, preserved locally | 490,238,526 |
| Measured active increment | **21,204,903** |

Package: **`artifacts/production-data/production-5e57533068328badb800c3e4`**. It distinguishes every encoded/stored pin from its decoded pin and preserves native PMTiles ranges. The aspirational 500 MB active goal is exceeded by **11,443,429 bytes**; the under-1 GB fallback holds. These measured landed allocations replace the transit/services/six-city vegetation/noise/housing/planning portions of the earlier broad 630–769 MB projection. Unavailable nighttime illumination and semantic street observations still need source-specific measurements before any full-scope forecast can be accepted. The optional hybrid remains a follow-on, with no format switch in this increment.

The rollback graph is explicit and bounded: `public/data/review-retention/releases/rollback-9e96342c2399faa41a85/manifest.json` pins all 10,173 immutable objects of the original Brotli package plus its 0.7.0 pointer snapshot. Existing object keys are shared. `scope:'rollback'` counts these objects in retained storage without counting rollback-only objects as active. `kind:'artifact'` keeps provenance manifests opaque, preventing source/cache traversal. The original previous platform and walking pilot are retained too. Whole-account storage and monthly operations remain unmeasured; the 4/5/8 GB enforcement policy remains unchanged.

## Acquired and integrated observations

| Increment | Actual coverage | Standalone decoded / Brotli bytes |
| --- | --- | ---: |
| Matched local-network transit | 20 cities, **383,020** exact H3 identities; Tuesday 24 November 2026 | 144,239,990 / **3,287,961** |
| Official services | Same 383,020 identities; national registered schools, four-city daycare and three-city core metro public services | 291,739,345 / **3,055,427** |
| Environmental H3 | Six cities, **49,850** identities; summer numeric 10 m NDVI, distinct night/day contours and narrow nature/beach route estimates | 36,692,188 / **682,556** |
| Atlas spatial review sidecar | **3,018** postals / 308 municipalities; compatible housing, LIPAS, Ryhti and Lnight evidence | 6,458,064 / **578,252** |

Standalone values include serving manifests, shards and referenced city/facility metadata, excluding upstream sources. They are subsets of final graph accounting; integrated indexes, evidence and native vector changes must not be added twice. All new source measurements use neutral direction and zero default score weight. Complete Livability scores remain unavailable.

Transit now uses reviewed edition-specific local-network prefixes from the current credential-free official Fintraffic national GTFS, with operator agency/route and authority-page receipts. All cities share one civil service date and window definition; scope is each selected local public network, not all coach/rail operators or observed reliability. **237,335** rows have a frozen walking origin and observed morning/evening counts; genuine zero is retained (**210,564** morning and **219,909** evening zeros). Stop distance is finite on **70,279** rows and otherwise null with origin/censor evidence. Original HSL Saturday and Föli Friday fields retain their separate dates. See [transit expansion](transit-expansion.md).

Official services retain observed/censored/no-origin/outside-domain statuses and nearest facility identity. School registry points are administrative locations; broader eligibility and entrances remain unverified. A separate **2,487-place** study-only Amenity candidate export prepares reviewed public service/recreation sources without changing the 100-municipality score edition. The HSY population comparison covers **5,813** eligible reported cells; storey-weighted MAE is **51.465** people/cell versus **120.498** for uniform allocation. Three independently checked walking cases and the ferry barrier have explicit source evidence; **171** of 716 reported main entrances lie more than 30 m from service points. These checks improve evidence and do not establish national or field acceptance. See [official services and audits](service-enrichment.md).

Environment keeps the four dated half-month maximum-NDVI composites distinct from CORINE and canopy/eye-level vegetation. **49,743** fragments pass the pixel-support gate. EU Lnight is distinct from Lden; Helsinki LAeq,7–22 is daytime-only and differs from its LAeq,22–7 layer. Outside published contours is unknown. Public-sector nature towers and public bathing beach points are narrow endpoint estimates; continuous public forest/shoreline access is not inferred. See [environmental sources and scope](environment-enrichment.md).

Atlas permits prices on **1,525** exactly compatible source postal geometries, with **671** reporting some 2025 price; source dimensions and suppression remain intact. It links **38,215** LIPAS point rows and **6,430** Ryhti items, preserves source repairs and missingness, and retains municipal price/rent observations at native geography. The current 104-field workspace and 11 histories remain pinned; enrichment is a separate reviewed sidecar. See [Atlas crosswalks](atlas-extended.md).

Street discovery checked **22** public KartaView metadata records and transiently decoded **four real privacy-processed images** for technical QA. It retained zero image binaries and made zero third-party analysis uploads. There are still **zero accepted road-selected photos and zero semantic analyses** of the 1,342,034 targets. A measured four-record technical representation is not a semantic-result storage forecast. Verified capture timezone, quality calibration and an explicit local/free model/adapter contract remain necessary. See [street source/backend evidence](street-vision.md#current-source-discovery-and-backend-check--24-november).

## Verification and reproduction

For the standalone preview run `npm.cmd run dev -- --port 5181 --strictPort` and open `http://127.0.0.1:5181/?map.data=review&map.domain=livability&map.municipality=091&map.metric=scheduled_morning_departures_h`. The explicit `map.data=review` selection leaves default/current and earlier candidate views intact. This review uses the local identity source tree; the production package preflight below separately verifies stored Brotli transport.

- All four source-specific validators passed with socket connections forbidden: `artifacts/data-work/validation-7387c5986c36e55c5450.json`. Original baseline pins were unchanged.
- **164 Python tests**, **103 JavaScript tests**, TypeScript and an isolated library build passed. Two added source-audit regressions cover the real entrance API's `Y`/`N` flags and absent LIPAS free-use properties.
- All **36,424** tiles in **20** archives decode exactly to the retained spool and all **383,020** original H3 IDs. No source fragment is missing; archives total **124,976,607 bytes**, largest **14,793,379**. Receipt: `artifacts/data-work/offline-tiles.json`.
- The actual platform loaders verified 308 municipalities, 3,018 postals, 52,853 r8 and 330,167 r9 identities over **393 offline requests**: `artifacts/data-work/platform-data-verification-70460e2f6446b12264db.json`.
- Brotli preflight **`artifacts/production-data/preflight-0b59cf87340562d2.json`** rehashes all selected/retained sources, verifies encoded payloads and decompression, and passes real loaders over **88 HTTP requests / 5,931,921 response bytes**. Checks include new positive/zero/null scheduled rows, unsupported daycare geography, official-school evidence, NDVI/day noise, Atlas spatial evidence, all 11 histories and native rents. All **40 active/rollback PMTiles archives** pass native exact ranges; encoded text rejects ranges. This is loopback Node acceptance, not production CDN, browser/GPU, physical device or live-account acceptance.

```powershell
.venv/Scripts/python.exe scripts/validate-data-increments.py
.venv/Scripts/python.exe scripts/verify-street-discovery.py artifacts/street-vision/discovery/discovery-d8c2d162d71431bb7558.json
node --max-old-space-size=6144 pipeline/platform_tiles/build.mjs --core-manifest public/data/livability-core/bundles/core-environment-80e912dd1f7a02d23cca.json --transit-manifest public/data/transit-expansion/releases/transit-25bf6d72b523e95bde68/manifest.json --data-supplement public/data/transit-expansion/releases/scheduled-transit-0dcb1eff47d09d5ed2b8/manifest.json --data-supplement public/data/service-enrichment/releases/services-30d2e5b848bf487ded86/manifest.json --data-supplement public/data/environment-enrichment/releases/environment-enrichment-6d86410c2d37a9f09136/manifest.json
node scripts/prepare-data-review.mjs
node --experimental-strip-types scripts/stage-platform-tiles.mjs public/data/platform-tiles/manifest-50ab972136533097eb86.json --base-pointer public/data/platform-live/candidate-next.json --livability-bundle public/data/livability-core/bundles/core-environment-80e912dd1f7a02d23cca.json --data-supplement public/data/transit-expansion/releases/scheduled-transit-0dcb1eff47d09d5ed2b8/manifest.json --data-supplement public/data/service-enrichment/releases/services-30d2e5b848bf487ded86/manifest.json --data-supplement public/data/environment-enrichment/releases/environment-enrichment-6d86410c2d37a9f09136/manifest.json --review-evidence artifacts/data-work/review-evidence.json --candidate-path public/data/platform-live/candidate-data-20261124.json
node scripts/package-production-data.mjs --candidate data/platform-live/candidate-data-20261124.json --encoding br --supplements artifacts/data-work/retained-baseline.json
node --experimental-strip-types scripts/check-production-data.mjs --package artifacts/production-data/production-5e57533068328badb800c3e4 --http
```

## Remaining gates

Follow-up discovery is complete for [national daycare](service-catalog-discovery.md) and [public nature/shoreline candidates](nature-access-discovery.md). It found a precise licensed-coordinate gate for national daycare and 31 study-only nature/shore points with no accepted route distances. These receipts stay local and add no hosted bytes. A separately validated [national road/rail day and night supplement](noise-enrichment.md) is now available for all 383,020 H3 identities; its follow-on delivery review is separate from the unchanged 511.4 MB candidate documented here.

Broader official daycare/public-service domains and audited Amenity place consolidation; national population/building-register and field route/entrance acceptance; daytime noise beyond Helsinki; continuous public forest/shoreline access; other Atlas air-quality/health/tax/election/crime inputs with justified geography; genuine fine nighttime illumination scenes; and a local/free semantic street backend remain open. The official national road/rail daytime/nighttime catalogue was discovered but not substituted for a fully acquired and validated source. SDGSAT-1 Finnish scenes require an accessible permitted archive; a coarse VIIRS product cannot stand in for pedestrian-scale autumn illumination or safety. Keep unvalidated metrics and complete scores null. Production HTTPS/client/CDN/CORS/range/account acceptance and public rollout belong to a later authorized step.
