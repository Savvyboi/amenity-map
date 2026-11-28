# Street vision: road-first analysis contract

Verified 24 November 2026. This isolated implementation follows the user's analysis-only override: four distinct well-chosen photographs per full 100 m of deduplicated road/footway corridor, approximately 25 m apart, before H3 aggregation. **No photo binaries, crops or thumbnails are retained or published. Zero real photographs have passed road selection or semantic analysis.** A later bounded source-discovery check below processed four real images transiently for technical QA only. Existing road plans, scoring and baseline pointers remain intact.

## Current source discovery and backend check · 24 November

The new `pipeline.street_vision_discovery` command queried the public [KartaView metadata API](https://kartaview.org/doc) once around each city centre, using its current working `https://api.kartaview.org/2.0/photo/` origin. The documented historical `api.openstreetcam.org` hostname failed certificate hostname verification; TLS verification was preserved. Its current official SPA bundle serves English [terms](https://kartaview.org/terms), declared modified 17 June 2025. The open-source-license section licenses imagery under CC BY-SA 4.0 and permits copying/adaptation with Grab/KartaView contributor attribution. The exact official bundle, API responses, retrieval timestamps and checksums remain in the private source cache. No account, token, paid API, upload or contact with a provider was used. Mapillary's terms/API pages still returned a login gate in the public check.

Selected receipt: [`discovery-d8c2d162d71431bb7558.json`](../../artifacts/street-vision/discovery/discovery-d8c2d162d71431bb7558.json). It pins a sanitized metadata artifact and the real technical batch, and records every query's scope and the missing backend. This discovery package is **development evidence, not an activated data layer**.

| City-centre query | Metadata records | Real processed images technically checked |
| --- | ---: | ---: |
| Helsinki | 12 | 1 |
| Espoo | 0 | 0 |
| Vantaa | 1 | 0 — processed object unavailable |
| Tampere | 3 | 1 |
| Oulu | 2 | 1 |
| Turku | 4 | 1 |
| **Total** | **22** | **4** |

These small 200 m queries do not establish citywide coverage or absence. The four already privacy-processed community images were decoded in memory with Pillow/NumPy. Retained technical observations contain input hashes/byte counts, dimensions, luminance, raw Laplacian variance, dark/bright fractions, source identities, attribution and method/library versions. There are no semantic observations or normalized eligibility scores. The provider's `BLURRED` flag means privacy processing, never poor optical sharpness. No image was written to disk or retained in output.

The four-result QA JSON measures **5,681 decoded bytes**, **1,376 gzip bytes** and **1,272 quality-5 Brotli bytes**, including per-result provenance and method metadata. All three discovery artifacts, including the index/report and 22 metadata records, measure **27,404 decoded / 4,822 Brotli bytes**. These are measured technical-QA representations; they **cannot replace the unmeasured semantic-result storage allowance** or be extrapolated as accepted Livability observations.

Capture timestamps in this source sample lack a verified timezone. Normalized sharpness and unobstructedness are absent. Installed libraries support technical QA, but the project has no supplied semantic adapter/model; Torch, Transformers, ONNX Runtime and llama.cpp bindings are unavailable. All **1,342,034 road targets still have zero accepted selected/semantically analyzed photographs**. The remaining decision is an explicit local/free semantic backend and model/prompt contract; current authorization does not authorize a paid call or third-party image-analysis upload. Road matching, eligibility calibration, representative semantic results and their real storage measurement remain gates.

```powershell
.venv/Scripts/python.exe -m pipeline.street_vision_discovery discover --technical-batch
.venv/Scripts/python.exe -m pipeline.street_vision_discovery validate artifacts/street-vision/discovery/discovery-d8c2d162d71431bb7558.json
.venv/Scripts/python.exe -m unittest discover -s tests -p test_street_vision_discovery.py -v
```

Four focused tests pass for time/quality missingness, privacy-processed origin restrictions, transient technical statistics without semantic claims, duplicate IDs and changed-term rejection. The existing street-vision planner/selector/analysis source files were not changed, preserving their baseline fingerprints.

## Implemented commands

Use the existing environment from the repository root:

```powershell
.venv/Scripts/python.exe -m pipeline.street_vision plan --cities all
.venv/Scripts/python.exe -m pipeline.street_vision validate --plan <plan-manifest.json>
.venv/Scripts/python.exe -m pipeline.street_vision select --plan <plan-manifest.json>
.venv/Scripts/python.exe -m pipeline.street_vision select --plan <plan-manifest.json> --metadata <metadata.jsonl> --receipt <receipt.json>
.venv/Scripts/python.exe -m pipeline.street_vision analyze --plan <plan-manifest.json> --selection <selection-manifest.json> --contract <analysis-contract.json> --adapter <local_module:factory> --max-images 100
.venv/Scripts/python.exe -m pipeline.street_vision report --plan <plan-manifest.json> --selection <selection-manifest.json> --contract <analysis-contract.json>
.venv/Scripts/python.exe -m pipeline.street_vision baseline
.venv/Scripts/python.exe -m unittest discover -s tests -p test_street_vision.py -v
```

`plan` and the baseline runner do not access the network. `select` without metadata explicitly reports imagery metadata unavailable; it does not infer that Mapillary has no coverage. `analyze` requires an explicitly supplied local adapter; there is no built-in downloader, model API or paid call. Omit `--contract` on `report` for the plan/selection-only report. A result is used only with an explicitly selected matching model/prompt contract.

The baseline runner creates a content-addressed receipt in `artifacts/street-vision/real-baseline-*.json`, with the exact current plan, selection and public summary paths and checksums. Earlier content-addressed drafts may remain in the development cache; use the receipt, not directory ordering. There is no current-pointer activation.

`analyze --max-images` validates and skips existing matching result records before counting up to that many **new** analyses, so repeated bounded calls advance through a large selection. It loads the supplied adapter only when an uncached image actually needs processing. `--results-dir` can select a separate derived cache. The actual source CLI has a subprocess regression for successive bounded runs (one new result, one new result, then two validated cached results and zero new work).

## Real retained network and sampling

`config/street-vision.v1.json` fixes the six enriched cities, 25 m spacing, 100 m sections, metadata eligibility bounds and binary policy. The retained national OSM v3 SQLite index is opened read-only after byte-count/SHA-256 verification against its receipt. Its raw-source hash must match the retained Finland acquisition receipt (2026-11-18 source timestamp). Every existing populated H3 r8 shard is verified against its metadata before assembling each city's municipal population footprint. These are the existing 2025 populated/NLS municipal footprints; the approximate city bounding boxes are not used as analysis boundaries.

Walking-way geometry is projected to EPSG:3067 and clipped to that footprint before sampling. The existing conservative year-round public walking policy applies, including conditional/private/seasonal/separate-sidewalk exclusions. `area=yes` pedestrian polygons are excluded as area outlines rather than genuine path centrelines. Exact coincident linework is dissolved independently within OSM layer/bridge/tunnel groups. Reverse directions do not count twice. Source OSM way IDs survive in corridor records.

This is **conservative geometric deduplication**: nearby parallel sidewalks, carriageways and paths are not conflated; incomplete grade tagging can still cause incorrect coincidences. Geometric crossings are noded for linework merging, not asserted to be routable junctions. Corridors end at junctions. Every full 25 m bin is preserved, giving exactly four targets per full 100 m section. Optional shorter final tails receive a fixed citywide quota so **total targets equal the nearest integer of total eligible road metres / 25** (half-up ties).

Tail selection is independent of imagery metadata and input order: each corridor's SHA-256 identity supplies a fixed pseudo-random number, and the lowest `-log(U) / tail_length` priorities win the quota (length-weighted sampling without replacement, with stable IDs breaking numerical ties). This prevents short junction fragments from inflating the budget to 50–60 targets/km. Longer tails are more likely to be included; a specific short road can have no target. `unsampled-tails.jsonl` retains every omitted interval and its full length/location. Plans and H3 coverage reports retain total eligible length including those tails, targeted support length and explicit unsampled-tail length. Sampling targets are not observed coverage.

`corridors.jsonl` retains metric coordinates, grade, length and source way IDs. `stations.jsonl` retains a deterministic station/corridor identity, 100 m section index, metric offset, bin start/end/support length, metric location, WGS84 location and road tangent heading. Plan manifests pin config, method, relevant walking-policy code, geometry-library versions, source receipts and output SHA-256/byte counts. `validate` reconstructs stations, the deterministic tail quota and omitted intervals, and checks identities, positions, lengths, bins and totals in addition to file checksums.

The planning method hash includes its actual `plan.py`/`io.py` code, config, walking-policy code and geometry-library versions. Selection identities separately hash selection/IO code and their pinned plan/metadata inputs; report identities include report/analysis/IO code; result identities include analysis/IO code plus the explicit model/prompt/view contract. Baseline receipts also pin every pipeline source file. A CLI-only edit therefore cannot masquerade as a new road algorithm, and changes to selection/report/analysis still invalidate the relevant outputs.

Full corridor/station files stay under `data/platform-cache/street-vision/`; **exclude that cache from deployment**. Only `public/data/street-vision/<city>/<fingerprint>/summary.json` and `coverage.json` are serving candidates. They are unactivated metadata/derived outputs, not a change to the current map.

## Verified six-city output

The final source/config-matching receipt is [real-baseline-f8a0c2691430d40fb622.json](../../artifacts/street-vision/real-baseline-f8a0c2691430d40fb622.json). It pins all eight pipeline Python source files, the complete config fingerprint, six checked source-plan manifests, six selections and six public summary paths. The source `baseline` subcommand completed the real offline build; finalization reused these valid outputs instead of rebuilding. Plan validation reconstructs the road stations and omitted-tail quota; the independent baseline verifier checks source/config hashes, retained OSM index integrity, every referenced plan/selection artifact, target counts, road-length denominators, explicit gaps and public null observations.

| City | Eligible road metres | Target photos | Unsampled tail metres | Pinned public bytes |
|---|---:|---:|---:|---:|
| Helsinki | 7,174,757.981 | 286,990 | 1,225,654.095 | 1,600,297 |
| Espoo | 6,046,314.505 | 241,853 | 783,853.834 | 2,086,433 |
| Tampere | 4,907,474.458 | 196,299 | 499,927.218 | 2,910,134 |
| Vantaa | 4,235,519.438 | 169,421 | 510,845.203 | 1,523,604 |
| Oulu | 7,632,571.680 | 305,303 | 590,678.496 | 5,774,031 |
| Turku | 3,554,196.280 | 142,168 | 399,762.719 | 1,679,402 |
| **Total** | **33,550,834.341** | **1,342,034** | **4,010,721.565** | **15,573,901** |

Lengths above are rounded to millimetres; the receipt retains the source computation's full numeric precision. Totals are computed from unrounded values. The six-city source slice contains **439,279 clipped input way parts** and **833,295 conservatively deduplicated/noded corridor pieces**; these are geometric planning units, not surveyed distinct streets. Target counts equal each city's nearest half-up `eligible_road_m / 25`; all full 25 m bins survive. Omitted tails remain in the road denominator and are never represented as sampled or analyzed.

The selected public graph is exactly **12 JSON files / 15,573,901 bytes** (six summaries plus six H3 r9 coverage files). The whole development `public/data/street-vision` tree, including unreferenced draft metadata, currently occupies **32,155,594 bytes**. Neither number includes image files: none exist in this workstream's cache/public outputs. The receipt identifies the selected outputs; earlier drafts were preserved and no active release/pointer was changed. Road/station/tail JSONL remains development-only and must not be copied to hosting.

**Every city has zero selected photos, zero analyzed photos, zero analyzed road-bin support, null vision observations and null confidence.** All targets are explicit metadata-availability gaps. The 1,342,034 count is a sampling plan, not a count of existing photographs or completed analyses. Actual visible road length remains null.

## Verification checks

On 24 November, all **24 focused tests passed**, including the actual CLI subprocess regression (`--max-images 1` yields one new analysis, then one new analysis, then zero new analyses with two validated cached records). Tests also cover short-tail quota/ties/input-order stability, full 100 m sections, same-grade overlap and reverse-direction deduplication, grade separation, metadata provenance/quality/season/heading eligibility, panorama/capture-location deduplication, cross-city reservations, checksum failures, missing/null observations, one-bin-only derived support and transient cleanup on success/failure/oversize input. Synthetic interface fixtures exist only inside temporary test directories and are not represented as real photo results.

```powershell
.venv/Scripts/python.exe -m artifacts.street-vision.verify_real_baseline artifacts/street-vision/real-baseline-f8a0c2691430d40fb622.json
```

The passing independent verification receipt is [verification-b2fb6be74a12a0f5ccaf.json](../../artifacts/street-vision/verification-b2fb6be74a12a0f5ccaf.json). It validates all six plans and **29,357 H3 r9 cells with road intervals**, confirms the final baseline receipt SHA-256 `3d79c77281949eaeeadc5ecee612b5df3e0ea03f883a841f4524639b89f1735b`, and measures **979,575,318 bytes** of selected private plan/selection metadata. Retaining unreferenced development drafts increases that private cache to **2,806,702,124 bytes**; none belongs in hosting. One preserved interrupted draft is a 97,297,258-byte `stations.jsonl.partial` containing 295,657 strictly parsed station-metadata rows; it is recorded explicitly as unreferenced, not classified as an image or selected source. No draft cleanup or source/release modification occurred.

The baseline receipt's source/config fingerprints match the final versioned implementation; no live imagery API or model calls were made for build, tests or verification. Vision acquisition remains blocked only by missing authorized source metadata/current provider API access and a supplied local/free analysis backend. Existing user authorization can be used by a verified adapter without a new per-run approval.

## Supplied metadata contract

The JSONL adapter accepts explicitly supplied cached metadata. Each row needs:

```json
{"provider":"mapillary","image_id":"SOURCE_ID","source_url":"https://www.mapillary.com/app/?pKey=SOURCE_ID","attribution":"photographer and Mapillary","license":"CC-BY-SA-4.0","captured_at":"2026-06-01T12:00:00Z","lon":22.26,"lat":60.45,"quality_score":0.9,"sharpness_score":0.9,"unobstructed_score":0.9,"on_foot":true,"is_pano":false,"heading_degrees":90,"panorama_id":null}
```

Query-free HTTPS source links are accepted. The stable Mapillary `/app/?pKey=<numeric ID>` viewer identity is explicitly allowlisted and its ID must match the row's `image_id`; arbitrary query parameters, including signed download/access tokens, are rejected. No arbitrary binary/download URL is preserved. Unknown fields, including thumbnail URLs, are dropped from retained candidate records. Missing quality/sharpness/unobstructed measurements are **unknown**, never inferred from an overall provider quality score; a preprocessing adapter or operator must supply genuine normalized measurements. Tests use clearly labeled synthetic metadata only.

An accompanying receipt must contain the JSONL `sha256` and `bytes`, `provider`, `license`, HTTPS `terms_url`, `reviewed_at`, `reviewed_by`, `analysis_permission_basis` and `authorized_for_analysis: true`. Provider/license must match every accepted row. The receipt records the supplying operator's authorization review; a boolean does not itself establish a legal permission. Missing/unreviewed receipts fail closed. Repeated identical image IDs are counted once; conflicting duplicates are excluded regardless of row order. Non-finite/out-of-bounds values, invalid/future/timezone-less dates, winter scenes, missing headings for perspective photos and unknown/low sharpness or obstruction scores cannot fill targets.

`reviewed_by` and the permission-basis evidence can be generated by a verified provider adapter under the user's existing analysis authorization. This is a source-provenance requirement, not a new human approval step or permission request for each run. Once an authorized adapter and current verified API access exist, metadata acquisition/selection can proceed without repeating approval.

Each station first admits locations within 12.5 m along the local road tangent and 20 m across it. Perspective headings must align within 60° of either road direction; panoramas retain the intended road heading for subsequent analysis. The nearest 64 eligible candidates form a bounded shortlist, then sort by leaf-on season, on-foot capture, minimum quality/sharpness/unobstructed score, recency, heading usefulness, distance and stable provider/image IDs. May–September is preferred; April/October is a flagged shoulder-season fallback; winter scenes are excluded. Missing on-foot flags receive no pedestrian preference. Sampling is a deterministic greedy assignment, not a global optimization.

Provider/image identity and panorama identity can be used only once per city selection; all accepted capture locations must be at least 15 m apart. Multiple panorama crops never count as distinct locations. Proximity/heading are metadata checks, not proof that a road or sidewalk is visible, current, publicly accessible or unobstructed. No image is duplicated to fill a target. The manifest records actual selected counts, explicit gaps, metadata rejection reasons and stations affected by the shortlist bound.

For imagery-bearing runs across multiple cities, pass every earlier city's manifest with repeated `--prior-selection <manifest>` arguments in a fixed city order. These checked prior selections reserve image IDs, panorama identities and capture locations globally across that batch; their fingerprints/checksums become selection inputs. Independent city runs without those arguments only guarantee deduplication within each run. The no-imagery baseline cannot reuse any photo.

## Transient analysis and result contract

`analysis.py::process_image` accepts `fetch_bytes(image) -> bytes` and `analyze(transient_path, context) -> derived JSON`. The local adapter factory used by the CLI returns an object with these methods. A temporary directory contains only the current input image and is removed on normal success, fetch/analysis failure, oversize input or invalid result. No image enters the result cache or public output. Uncatchable process/OS termination can leave an OS temporary file and requires ordinary temporary-directory cleanup; Python cannot guarantee a `finally` block after forced termination. Adapters must not write images elsewhere, log payloads or call paid services without separate user authorization.

An analysis contract has exactly `analysis_version`, `model_id`, `model_version`, `prompt_version`, `prompt_sha256`. Each result is keyed by provider/image ID, the complete contract and panorama analysis-view heading. The input byte SHA-256, full nonbinary provenance/capture metadata, contract and record checksum are retained. Existing matching records are validated and reused without fetching bytes. Changed provenance under an existing identity fails rather than silently overwriting. Changed prompt/model/view creates a new cache identity.

Derived JSON has exactly `observations` (six keys: `active_frontage`, `facade_grain_mix`, `human_scale_enclosure`, `eye_level_greenery`, `car_dominance`, `night_concealment_risk`; each null or finite 0–100) and finite 0–1 `confidence`. Unknown result fields and non-finite scores fail. No image payload or freeform model blob is retained. These are model observations requiring calibration, not accepted livability or safety scores.

## Coverage semantics and blockers

H3 r9 assignment occurs **after road sampling/selection/analysis**, using station midpoints. Each analyzed image can support only its assigned road bin (at most 25 m); a bin crossing an H3 boundary is assigned by midpoint rather than split. Reports retain planned road length, target/selected/analyzed counts, actual analyzed-bin support length, support fraction and explicit gaps. `observed_visual_length_m` stays null: one photograph does not establish a measured visible road length. Metric means use valid analyzed bin lengths only; unavailable dimensions remain null. Confidence is length-weighted self-reported model confidence, separated from coverage, not a calibrated probability. Cells with fewer than three analyzed images are flagged low sample count.

The pinned road baseline remains **zero selected/semantically analyzed photographs, zero analyzed support length, null vision observations and null confidence**. The later KartaView discovery at the top of this report supplies real public metadata, current source-term evidence and four transient technical checks. Its missing verified capture timezone, normalized quality/obstruction measurements and explicit local/free semantic backend prevent acceptance as road-selected semantic observations. Mapillary-specific authenticated access remains unavailable; it is not required for the credential-free KartaView discovery. Existing core/enriched scores remain untouched.

Official provider pages checked on 21 November 2026: [Mapillary CC-BY-SA guidance](https://help.mapillary.com/hc/en-us/articles/115001770409-CC-BY-SA-license-for-open-data) confirms imagery licensing/attribution guidance; [API entry point](https://help.mapillary.com/hc/en-us/articles/360010234680-Accessing-imagery-and-data-through-the-Mapillary-API) directs developers to current documentation. Both [current terms](https://www.mapillary.com/terms) and [API documentation](https://www.mapillary.com/developer/api-documentation/) returned “Not Logged In” through the available read-only browser, so live API acquisition is disabled rather than claiming an unverified current permission. No public demo token or third-party credentials were used. This workstream does not infer that free static hosting makes external model analysis free.
