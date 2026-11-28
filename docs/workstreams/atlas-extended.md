# Atlas history, statistics and workspace handoff

## Current compatible spatial sidecar · 24 November 2026

The new `atlas-spatial-enrichment-v1` review sidecar is `public/data/environment-enrichment/atlas/releases/atlas-spatial-enrichment-e492beda92ea11115c78/manifest.json` (**74,978 bytes**, SHA-256 `65f185ceaa5e15780fd50ee1a2423bd07b1fb38d13550178e0bf29f336b5af6f`). It binds the same **3,018 postal areas / 308 municipalities** and original Paavo geometry edition. Its postal and planning artifacts add **6,383,086 decoded bytes**; all three serving objects total **6,458,064 decoded / 578,252 quality-5 Brotli bytes**.

Exact topological comparison of official raw 2022 and 2026 postal geometry finds 2,747 unchanged polygons in the full 2026 cohort. Restricting further to the retained housing source's own postal IDs permits **1,525** price geographies, without area interpolation, population allocation or merely trusting identical codes. **671** have some reported 2025 price. The four native building-type groups, EUR/m² values, transaction counts and source suppression statuses are preserved; **4,544 of 6,100 price cells** are suppressed/missing. No price is allocated to changed boundaries. None of the available 2015/2026 municipal geometry pairs is exactly equal, so municipal housing prices remain native. The rent market categories remain native as well, including Espoo–Kauniainen.

The same sidecar links **38,215** reported LIPAS point rows to postal interiors (2,631 postal areas), keeping **620** boundary/outside points unassigned. It attaches **6,430** distinct Ryhti inventory items to **613** postal areas through **8,635** positive-area intersections above 1 m²; 19 repaired source geometries remain recorded. Null planning lists do not establish no plans, legal status, future construction or source completeness. **868** postal areas intersect modelled EU Lnight contours, with no population exposure allocation or assumed quiet observations outside contours. The source methods, acquisition and remaining environmental gates are documented in [environment-enrichment.md](environment-enrichment.md).

The accepted 104-field workspace and 11 histories below remain pinned. New data are attached as a separately validated review catalogue/evidence sidecar, not silently added to the workspace's strict native-data schema or converted to quality scores. The new local platform review candidate includes all three sidecar objects explicitly. Run:

```powershell
.venv/Scripts/python.exe -m pipeline.environment_enrichment.atlas validate --manifest public/data/environment-enrichment/atlas/releases/atlas-spatial-enrichment-e492beda92ea11115c78/manifest.json
```

The following 20 November handoff describes the retained workspace baseline; later spatial joins above supersede its earlier statement that no compatible postal price crosswalk was verified.

Implemented and verified on 20 November 2026. This workstream adds an independent Atlas sidecar to the existing national Paavo release. It does not change the shared renderer, platform pointers, baseline `atlas_core.py`, package/build configuration or Kotihiiri checkout. The integration owner decides when to include this sidecar in the shared release.

The accepted candidate is **`atlas-extended-ffbe7ca2afd3ab528d0d`**, under `public/data/atlas-extended/releases/atlas-extended-ffbe7ca2afd3ab528d0d/`. Its `manifest.json` is **50,825 bytes**, SHA-256 **`e23dfae3e7455ebcc7aeaf1595e8cb94a466946970c490793c6dc907a3a0f9f0`**. There is deliberately no mutable `current.json` in this workstream. The earlier `atlas-extended-1446234cf82dfca8624e` directory is an intermediate development artifact, not this handoff's selected candidate; do not package both editions as the accepted sidecar.

## Implemented data and analytical slice

| Output | Verified result |
|---|---|
| Postal identities | 3,018, exactly matching existing 2026 display geometry |
| Official hierarchy | 308 municipalities, 69 subregions, 19 regions; FI/SV/EN official names |
| Current Paavo statistical fields | 104, measured in 2024, including all 11 existing indicators |
| Baseline preservation | 33,198 current baseline values compared; zero differences |
| History | All 11 existing indicators, 2010–2024, consistently on 2026 postal classification |
| Privacy | 15,320 current null cells and 11,379 null historical cells preserved |
| Percentiles and ranks | National and subregional, all 104 current metrics; valid-value denominators |
| Similarity | Five neighbors for 2,956 areas; remaining areas fail the shared-observation rule |
| Quality indices | All null: neutral demographic/context data have zero normative weight |
| Transfer | 324 pinned artifacts, 72,078,699 bytes before HTTP compression, excluding manifest |
| Summary budget | 159,019 bytes gzip, below 500,000 |
| Largest municipal detail | 275,526 bytes gzip, below 500,000 |

The existing generalized geometry is bound to **`paavo2026-2024-daac887a6909398f`**, with its manifest checksum recorded in `geometry_binding`. Geometry is reused, not regenerated or relabelled as analytical geometry. The validator rechecks postal membership and all display geometries' validity/Finland bounds. No spatial overlay/join was performed: geographic membership comes directly from official Paavo and the official municipal hierarchy.

`codebook.json` contains labels in all three languages, source fields/URLs/licenses, official source units/decimal precision, semantic baseline units, category, direction, measurement type, source year, boundary year, coverage, available years and current p05/p95 bounds. Counts of people, household types, education groups and workplace industries remain contextual. Having more than 50 Paavo fields does **not** complete the reference's environmental/services/planning enrichment gate.

`summary.json` carries the 11 baseline metrics nationally. All 104 current values, 11 histories, percentiles and neighbors are loaded through 308 municipal detail shards. `downloads/current.csv.gz` and `downloads/timeseries.csv.gz` retain postal strings and use empty values for null; consumers must import `pno` as text. `hierarchy.json` includes postal distributions and the source's official national `SSS` values separately.

## Retained official sources and geographic limits

All sources were discovered through official catalogues before table selection. The cache retains 40 successful raw responses (9,005,688 bytes) with URL, method, POST payload, retrieval time, status, bytes and SHA-256 receipts. New files stay under `data/platform-cache/atlas-extended/`; existing Paavo geometry/statistics/manual receipts are read from `data/platform-cache/atlas/` without modification.

The official [PxWeb configuration](https://pxdata.stat.fi/PxWeb/api/v1/en/StatFin/?config) reports `maxCells=120000`, `maxValues=120000`, `maxCalls=40`, `timeWindow=60`. Fetches are sequential and spaced by at least two seconds. Queries enumerate every discovered dimension, validate values against its metadata and stay within the cell limit. All selected table URLs retain `.px`. Once cached, fetch verification, build and validation operate offline.

| Source | Actual period and resolution | Treatment |
|---|---|---|
| [Paavo `12f7_ja2026.px`](https://pxdata.stat.fi/PxWeb/api/v1/en/Postinumeroalueittainen_avoin_tieto/2026/12f7_ja2026.px) | 104 fields in 2024; 11 fields in 2010–2024; 2026 postal classification | Joined by exact five-character postal ID only after full identity/value comparison to baseline |
| [Housing `13mu.px`](https://pxdata.stat.fi/PxWeb/api/v1/en/StatFin/ashi/13mu.px) | 2009–2025, 1,724 source postal areas, four building/room types, **2022 postal classification** | Native JSON-stat only; no identity join to 2026 polygons. Prices and transaction counts remain separate; suppression is null |
| [Housing `13mx.px`](https://pxdata.stat.fi/PxWeb/api/v1/en/StatFin/ashi/13mx.px) | 2006–2025, 301 source municipality categories, three building types, **2015 classification identifier** | Native JSON-stat only; no unverified 2015→2026 municipality join |
| [Rents `15fa.px`](https://pxdata.stat.fi/PxWeb/api/v1/en/StatFin/asvu/15fa.px) | 2025Q1–2026Q3, 85 overlapping source market categories; total funding/room group, average rent and observation count | Estimated rent aggregates at source market resolution. `049` is explicitly **Espoo–Kauniainen**, not Espoo alone. No postal estimates or inferred municipal coverage |
| [Vital statistics `11ae.px`](https://pxdata.stat.fi/PxWeb/api/v1/en/StatFin/muutl/11ae.px) | 2010–2025, all 308 municipalities plus country; seven counts including births, deaths, migration and population | Registered municipality context. Source notes explicitly apply 1 January 2026 division to the entire series. No allocation to postal polygons |
| [Official hierarchy workbook](https://stat.fi/en/luokitukset/tupa) | 2026 municipal/subregional/regional crosswalk, official FI/SV/EN names | Reviewed workbook URL discovered from this page and retained with receipt; parsed offline using standard ZIP/XML |

The native catalogue records geographic dimension, classification year, measurement type, periods, source/license, FI/EN/SV metadata and per-field non-null coverage for each query shard. Housing transaction averages are labelled derived, rents estimated and registered vital counts measured. Coverage denominators include the actual selected source dimensions; the rental market count is not a municipality count. Units are taken from JSON-stat metadata, including EUR/m² and source decimal precision. Native source observations, including legitimate net migration **`-1`**, are preserved; Paavo's documented suppression sentinel is converted only in the Paavo decoder.

No compatible price boundary crosswalk was verified. The retained price data are available, but a map join remains unavailable pending that evidence. Rents are available at the listed markets, not nationwide postal resolution. Crime, elections, tax, health, services, environmental and planning ingestion are **not implemented by this slice**; this is not a claim that their public sources are inaccessible. The discovery/cache and native data contracts are suitable for subsequent reviewed source adapters.

## Statistical interpretation

History uses one source edition, `postinumeroalue_4_20260101`, throughout. Statistical years are observation years, not publication years. Other Paavo editions' postal codes must not be concatenated by apparent ID equality. Monetary history is nominal euros of each statistical year; it is not inflation-adjusted.

Paavo assigns a postal area to the municipality containing its largest **surface area**, per the source notes. A postal area can cross municipal borders. Hierarchy means/medians therefore describe unweighted distributions of published postal-area statistics associated with each official parent; they are **not** municipal population totals, resident-weighted averages or reconstructed municipal medians. Official national Paavo `SSS` measurements are kept separate. Missing/suppressed categories are never reconstructed through subtraction.

Percentiles use raw-value midranks: `(number lower + half the number equal) / number valid × 100`. Ranks use descending raw values with competition ties (`1,2,2,4`). Neutral-metric ranks describe magnitude, not quality. All-null groups have null statistics and zero valid denominator. These current distributions do not claim historical percentile calibration.

Similarity uses the 11 baseline contextual fields, population-standard-deviation z scaling, median imputation for distance only, and `round(1 / (1 + distance / sqrt(k)), 3)`. Constant/all-null fields are omitted. At least half the retained fields must be **observed in both areas**, preventing areas with no observations from receiving artificial median neighbors. Distances are ordered before rounding, with postal-string ties; self is excluded. Published values and exports remain null where suppressed. This is descriptive similarity, not a livability or quality assessment.

Python and TypeScript implement direction-aware p05/p95 winsorization, constant-range score 50, neutral exclusion, fractional weights, and a minimum 50% active configured-weight coverage. Only finite eligible values enter the available denominator. Comparisons use a symmetric 0.5% relative tie tolerance and return a tie for neutral/missing values. Since the source codebook is entirely neutral with zero default weights, it produces no quality scores. The implementation is ready for separately justified normative metrics without assigning desirability to demographics.

## Callable integration contract

Source entry: `src/atlas-workspace/index.ts`. This workstream does not add package exports, edit the shared renderer or modify the host. The integration owner can bundle/export this entry through its own packaging work. The optional DOM panel is scoped to `.fa-workspace` and creates no map. The headless controller and provider can also drive existing host components.

```ts
import { createAtlasDataProvider, mountAtlasWorkspace } from './atlas-workspace/index.ts';

const provider = await createAtlasDataProvider({
  manifest: {
    url: new URL(
      'data/atlas-extended/releases/atlas-extended-ffbe7ca2afd3ab528d0d/manifest.json',
      configuredStaticDataBase,
    ).href,
    sha256: 'e23dfae3e7455ebcc7aeaf1595e8cb94a466946970c490793c6dc907a3a0f9f0',
    bytes: 50825,
  },
  expectedGeometryRelease: 'paavo2026-2024-daac887a6909398f',
});

const workspacePanel = await mountAtlasWorkspace({
  container: existingPlatformSidePanel,
  provider,
  locale: hostLocale,
  initialPno: selectedPostalCode,
  // Optional storageAdapter: hostStorage; default is localStorage.
  onSelect({ featureId, municipalityCode }) {
    existingPlatform.setState({ domain: 'atlas', featureId, municipalityCode });
  },
});

workspacePanel.setLocale(nextHostLocale);
await workspacePanel.setSelection(nextPostalCode); // No callback loop.

// On route cleanup, including navigation during async creation:
workspacePanel.destroy();
provider.destroy(); // Host owns the provider lifetime.
```

The host must handle navigation occurring while `createAtlasDataProvider`/`mountAtlasWorkspace` is pending, as it does for the shared platform. Destroy late-created instances. Do not mount another map or introduce a parallel product route. Host URL state, theme, routing and presentation remain authoritative.

Provider methods: `getSummary`, `getCodebook`, `getHierarchy`, `getDetail(pno)`, `getSimilarityModel`, `getPolicy`, `getNativeCatalogue`, `getNative(sourceId)`, `destroy`. Manifest/artifact SHA-256 and bytes are mandatory, relative artifact paths must remain within the pinned release, geometry identity must match, and the fulfilled artifact cache is bounded to 16 entries. Requests coalesce, failed requests are retryable, teardown aborts requests and stale responses cannot publish data. Strict TypeScript schemas validate all exported current/detail metric fields and historical identities against the summary/codebook.

Headless `createAtlasWorkspace` exposes bilingual `search`, metadata-driven `rank`, `getProfile`, `getYearValues`, `compare`, `select`, favorites/shortlist/notes/presets/weights, import/export/clear, locale and teardown. `getProfile` includes source major-industry sections and shares only when both the published job count and positive total are available. `getYearValues`/`valuesAtYear` return null for unsupported years/metrics; they never fill historical absence from current observations. Historical national rankings are not inferred from current distributions. The map integration can use these values in the existing Atlas layer adapter.

`nativeObservation(dataset, coordinates)` requires **every** source dimension, including building type/room/funding selections. It returns the source value, status, unit, update time and notes. It does not perform a postal or municipality crosswalk. Consumers must label source classification/resolution and must not pass a 2026 postal selection as presumed 2022 membership.

Storage uses `AtlasStorageAdapter.load/save/clear` promises; local and memory implementations are supplied. State contains five-character postal favorites, a maximum four-area shortlist, plain-text notes, fractional `0..1` metric weights and validated filter presets. Saves are serialized; failed persistence leaves prior state available. Import/export use an explicit format/version, strict fields, finite numbers, size/length limits, duplicate checks and reserved-key rejection. JSON import replaces state only after all validation and persistence succeed. Unknown current-release postal/metric identities fail in the workspace; saved data are not silently discarded. A host can recover stored data directly through the storage adapter and export function if a future geography edition invalidates old identities. No auth backend, analytics or external storage service is assumed.

The DOM panel provides search, raw ranks, numeric filters/presets, favorites, four-area comparison, notes, historical tables, similarity, sources and JSON transfer in FI/EN/SV. It visibly labels neutral rankings, 2026 history boundaries and nominal monetary values. Weight sliders are omitted when no source metric is quality-eligible. Browser QA remains open as described below.

## Commands and acceptance evidence

Run from the repository root using its geospatial environment:

```powershell
.venv/Scripts/python.exe -m pipeline.atlas_extended discover
.venv/Scripts/python.exe -m pipeline.atlas_extended fetch
.venv/Scripts/python.exe -m pipeline.atlas_extended fetch --offline
.venv/Scripts/python.exe -m pipeline.atlas_extended build --offline
.venv/Scripts/python.exe -m pipeline.atlas_extended validate --manifest public/data/atlas-extended/releases/atlas-extended-ffbe7ca2afd3ab528d0d/manifest.json
.venv/Scripts/python.exe -m unittest discover -s tests -p test_atlas_extended*.py -v
node --experimental-strip-types --test tests/atlas-workspace*.test.ts
npm.cmd run check
```

`build` is always offline and invokes validation. It does not call `fetch` or publish a pointer. `--cache-dir`, `--out-dir`, `--baseline-dir` and `--config` provide explicit inputs. The reviewed source adapter is fixed to 2026 boundaries/2024 latest Paavo measurements; a future edition needs metadata review and a new cache/adapter/config, not a silent refresh of existing immutable data. Existing cached responses are verified/reused rather than refetched under the same key.

Executed results:

- **12 Atlas Python tests pass**, including all release source cells/nulls, official hierarchy, exact baseline values, source units/geographic limitations, strict contracts, query limits, sparse JSON-stat and cache tampering.
- **14 Atlas JavaScript tests pass**, including live Python/TypeScript numerical parity, all 3,018 actual detail schemas, real source loading, native dimensions, source suppression/negative migration, storage serialization/quota failures/import checks, bilingual Åbo/20100/Mariehamn search and existing-map selection identity.
- **Full shared test snapshots: 79 JavaScript tests and 103 Python tests pass.** Counts include concurrent workstreams; they do not imply this workstream implemented those peers' capabilities. Existing Shapely deprecation warnings occur in other pipeline files.
- **TypeScript `npm.cmd run check` passes.** Python source validation audits **778,644** Paavo observations against raw receipts, independently recomputes current coverage/quantiles/ranks and stored similarity scores, and checks baseline geometry membership/Finland bounds, native coverage and transfer pins.
- Repeating the offline build produced the same release ID and preserved all **325** immutable files' modification times, with **zero files rewritten**.
- An isolated Vite library build writes only `public/data/atlas-extended/workspace-preview/`; the reviewed bundle is **38,612 bytes** before gzip / **12,251 bytes** gzip with Zod external. Declarations emit successfully, and the built entry imports in plain Node with the expected provider/controller/panel functions and no MapLibre runtime. This is an integration review artifact, not a shared npm package change or deployed code.
- `src/atlas-workspace/review.html` and `review.ts` provide a local DOM/browser acceptance harness, including 390 px overflow, storage remount, text safety, locale and comparison checks. **It has not been verified in a browser.** Computer Use ended because it could not determine the current Windows browser URL confidently enough to enforce policy; no further UI input was attempted. Do not count the harness's planned assertions as passed browser evidence.

The final integration owner still needs to mount/bundle this entry, carry its immutable manifest pin in the shared release, connect the 11-field historical values to the existing map's year control, and run actual-host/browser/keyboard/mobile/CSP acceptance. The richer codebook/details are a separate strict sidecar schema, not a drop-in replacement for the generic `PlatformDataset`. No shared schemas or release pointers were changed here, and no push, deployment, external messaging or automation was performed.

Machine-readable acceptance evidence is in `public/data/atlas-extended/acceptance-ffbe7ca2afd3ab528d0d.json`, outside the immutable source release. It records the selected manifest pin, test snapshots, immutable-build result, isolated code-bundle digest and unverified browser gate.
