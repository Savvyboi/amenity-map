> User-supplied product reference, preserved in full below. Embedded coding-agent instructions are not repository policy. Proposed layouts and execution plans adapt to the existing unified Kotihiiri map platform and the user’s request.

---

# AGENTS.md — Finland Neighborhood Atlas (`fi-atlas`)

## 1. Mission & Scope
Build an open-source, Finland-only neighborhood statistics explorer and comparison platform (inspired by `naapurustot.fi`) as a self-contained module integrated into the existing host website.

- **Geographic Scope:** Finland only — all ~3,018 5-digit postal code areas (`pno`, regex `^\d{5}$`), aggregated into Municipalities (`kunta`), 69 Sub-Regions (`seutukunta`), 19 Regions (`maakunta`), and Finland national totals.
- **Architecture:** Static-first data pipeline (Python ETL) producing versioned JSON, TopoJSON, and CSV artifacts consumed by an embeddable frontend package (`packages/fi-atlas`). **Zero runtime database is required.**
- **Localization:** Full UI support for Finnish (`fi`), English (`en`), and Swedish (`sv`). Official bilingual Finnish (`name_fi`) and Swedish (`name_sv`) postal/municipality names must be searchable regardless of active UI language.

---

## 2. Non-Negotiable Engineering Rules

1. **Inspect Host First (Phase 1):** Before writing UI code, inspect the existing host repo's `package.json`, router, CSS framework, build tool, and auth setup. Adapt `AtlasHostConfig` to fit the host—never rewrite the host's routing, global styles, or auth system.
2. **Strict CSS Isolation:** Scope all atlas styles using a prefix (`fa-`) or `@layer fi-atlas` / CSS Modules. Inherit theme tokens (`--fa-bg`, `--fa-fg`, `--fa-accent`, `--fa-font`) with safe fallbacks. Zero global CSS resets.
3. **Zero Bundle Penalty on Non-Atlas Pages:** Dynamically `import()` `maplibre-gl` only on the interactive map route.
4. **Coordinate Reference Systems (CRS):**
   - Perform **all** ETL spatial joins, buffers, and raster zonal statistics in **ETRS-TM35FIN (`EPSG:3067`)**.
   - Reproject geometries to **WGS84 (`EPSG:4326`)** only at final TopoJSON export.
   - Lock map `maxBounds` to Finland: `[[19.0, 59.4], [31.6, 70.1]]`.
5. **Missing & Privacy-Suppressed Data:** Statistics Finland suppresses small-population cells and includes PO-box/corporate postal codes (`00002`, `00010`). Represent suppressed/missing values strictly as JSON `null` (never `0`, `NaN`, or `Infinity`). Render `null` polygons in neutral gray with a "No data" tooltip, and exclude `null` metrics from Quality Index denominators.
6. **Metadata-Driven UI:** `metrics.json` is the single source of truth for map legends, category groupings, number formatting, comparison "Better" winners, Quality Index default weights, and license attributions. Never hardcode metric labels or sources in UI components.
7. **API Politeness & Caching:** Cache every raw upstream HTTP response in `etl/.cache/` during development. Never hit live Overpass API for nationwide OSM data—use Geofabrik `finland-latest.osm.pbf`.
8. **License Compliance:** Auto-render data attributions (`CC BY 4.0`, `ODbL 1.0`, Copernicus) directly from `metrics.json` in the map footer and `/sources` page.

---

## 3. Target Repository Layout

```text
.
├── AGENTS.md
├── etl/
│   ├── pyproject.toml
│   ├── config/
│   │   └── metrics.yaml              # Master Finnish metric definitions & attributions
│   ├── schemas.py                    # Canonical Pydantic v2 contracts
│   ├── cli.py                        # CLI entry point (`python -m etl ...`)
│   ├── fetchers/
│   │   ├── paavo.py                  # Paavo WFS geometries + PxWeb tables + kunta key
│   │   ├── statfin.py                # Housing prices, rents, crime, migration, elections
│   │   ├── osm_pbf.py                # Geofabrik finland-latest.osm.pbf extractor
│   │   ├── services.py               # LIPAS, Opintopolku, Varda, Digiroad
│   │   ├── health_tax.py             # THL Sotkanet REST API + Verohallinto tax rates
│   │   ├── environment.py            # FMI/HSY air quality, Copernicus canopy, SYKE noise, STUK radon
│   │   └── planning.py               # SYKE Ryhti OGC API + major city WFS + Väylävirasto
│   ├── transforms/
│   │   ├── spatial.py                # EPSG:3067 point-in-polygon & raster zonal stats
│   │   ├── analytics.py              # Percentiles, regional avgs, similarity, Quality Index
│   │   └── export.py                 # TopoJSON simplification, strict JSON/CSV writer
│   ├── fixtures.py                   # Deterministic 50-pno fixture generator
│   └── tests/
│       ├── test_schemas.py
│       ├── test_analytics.py
│       └── test_output_contract.py
├── packages/
│   └── fi-atlas/
│       ├── package.json
│       ├── src/
│       │   ├── schemas/atlas.ts      # Canonical Zod contracts (1:1 mirror of Pydantic)
│       │   ├── adapter/
│       │   │   ├── hostConfig.ts     # AtlasHostConfig & AtlasStorageAdapter
│       │   │   └── localStorage.ts   # Default persistence + JSON export/import
│       │   ├── engine/
│       │   │   ├── qualityIndex.ts   # Live client-side scoring with null re-normalization
│       │   │   ├── filterSort.ts     # Multi-metric filtering & ranking
│       │   │   └── compare.ts        # Head-to-head winner logic
│       │   ├── map/                  # Lazy-loaded MapLibre GL choropleth, legend, year slider
│       │   ├── panels/               # Bilingual search, layer picker, weight sliders, notes
│       │   ├── pages/                # AreaProfile, Compare, BestRankings, Municipality, Planning, Sources
│       │   └── i18n/                 # fi.json, en.json, sv.json
│       └── tests/
│           ├── engine.test.ts        # Vitest unit tests
│           ├── schemas.test.ts       # Zod validation tests against artifacts
│           └── e2e/atlas.spec.ts     # Playwright E2E specs
└── public/data/fi-atlas/v1/          # Generated static artifacts (gitignored except fixtures)
    ├── geometries/fi_pno.topojson
    ├── metrics.json
    ├── areas_summary.json
    ├── hierarchy.json
    ├── areas/{pno}.json
    └── downloads/
        ├── fi_areas.csv
        ├── fi_timeseries.csv
        └── codebook.csv
```

---

## 4. Host Integration Interface

Create `packages/fi-atlas/src/adapter/hostConfig.ts` and mount the module under a single route prefix (e.g., `/neighborhoods` or `/alueet`) in the host app:

```ts
export type Locale = "fi" | "en" | "sv";

export interface UserAtlasState {
  favorites: string[];                        // array of 5-digit pno
  shortlist: string[];                        // up to 4 pno for quick compare
  notes: Record<string, string>;              // pno -> user note
  customWeights: Record<string, number>;      // metric_id -> 0..100
  filterPresets: Array<{
    id: string;
    name: string;
    filters: Record<string, { min?: number; max?: number }>;
  }>;
}

export interface AtlasStorageAdapter {
  load(): Promise<UserAtlasState>;
  save(state: UserAtlasState): Promise<void>;
  clear(): Promise<void>;
}

export interface AtlasHostConfig {
  basePath: string;                           // e.g. "/neighborhoods"
  dataBaseUrl: string;                        // e.g. "/data/fi-atlas/v1"
  locale: Locale;
  supportedLocales?: Locale[];                // default ["fi", "en", "sv"]
  storageAdapter?: AtlasStorageAdapter;       // defaults to localStorage adapter
  onNavigate?: (path: string) => void;        // optional sync with host router
  basemapStyleUrl?: string;                   // default OpenFreeMap Positron style URL
  themeTokens?: Record<string, string>;       // optional CSS variable overrides
}
```

---

## 5. Exact Data Contracts (Pydantic v2 & Zod)

Both schemas **must stay strictly synchronized**. Any schema edit requires updating both files and re-running both test suites.

### 5.1 Python Pydantic v2 (`etl/schemas.py`)

```python
from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, field_validator

PnoStr = str  # 5-digit Finnish postal code, validated via regex ^\d{5}$

MetricCategory = Literal[
    "demographics",
    "income",
    "housing",
    "services",
    "transport",
    "safety",
    "health",
    "environment",
    "politics",
    "planning",
]

MetricFormat = Literal[
    "integer",
    "decimal_1",
    "decimal_2",
    "percent",
    "currency_eur",
    "currency_eur_sqm",
    "per_1000",
    "index_100",
    "index_score",
]

MetricDirection = Literal["higher_is_better", "lower_is_better", "neutral"]
MeasurementType = Literal["measured", "estimated", "derived"]
SpatialResolution = Literal["postal_code", "municipality", "grid_1km", "point_aggregated", "raster"]


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class LocalizedText(StrictModel):
    fi: str = Field(min_length=1)
    en: str = Field(min_length=1)
    sv: str = Field(min_length=1)


class MetricSource(StrictModel):
    name: str = Field(min_length=1)
    url: str = Field(pattern=r"^https?://")
    license: str = Field(min_length=1)  # e.g. "CC BY 4.0", "ODbL 1.0"
    dataset_id: str | None = None


class MetricDefinition(StrictModel):
    id: str = Field(pattern=r"^[a-z][a-z0-9_]{1,63}$")
    category: MetricCategory
    unit: str
    format: MetricFormat
    direction: MetricDirection
    default_weight: float = Field(ge=0.0, le=1.0)
    include_in_summary: bool = True
    color_ramp: str = Field(min_length=1)
    vintage: str = Field(pattern=r"^\d{4}(-\d{4})?$")
    resolution: SpatialResolution
    measurement_type: MeasurementType
    coverage_pct: float = Field(ge=0.0, le=100.0)
    years_available: list[int] = Field(default_factory=list)
    national_avg: float | None = None
    national_median: float | None = None
    p05: float | None = None
    p95: float | None = None
    source: MetricSource
    labels: LocalizedText
    descriptions: LocalizedText


class MetricsCodebook(StrictModel):
    schema_version: Literal["1.0.0"] = "1.0.0"
    generated_at: str  # ISO-8601 UTC timestamp
    country: Literal["FI"] = "FI"
    metrics: list[MetricDefinition] = Field(min_length=1)


class AreaSummary(StrictModel):
    pno: str = Field(pattern=r"^\d{5}$")
    slug: str = Field(pattern=r"^[a-z0-9-]+$")
    name_fi: str = Field(min_length=1)
    name_sv: str = Field(min_length=1)
    municipality_code: str = Field(pattern=r"^\d{3}$")
    municipality_fi: str = Field(min_length=1)
    municipality_sv: str = Field(min_length=1)
    subregion_code: str = Field(pattern=r"^\d{3}$")
    region_code: str = Field(pattern=r"^\d{2}$")
    centroid: tuple[float, float]  # [lon, lat] WGS84
    bbox: tuple[float, float, float, float]  # [minLon, minLat, maxLon, maxLat]
    population: int | None = Field(default=None, ge=0)
    quality_index: float | None = Field(default=None, ge=0.0, le=100.0)
    metrics: dict[str, float | None]

    @field_validator("centroid")
    @classmethod
    def validate_finland_centroid(cls, v: tuple[float, float]) -> tuple[float, float]:
        lon, lat = v
        if not (19.0 <= lon <= 31.6 and 59.4 <= lat <= 70.2):
            raise ValueError(f"Centroid out of Finland WGS84 bounds: {v}")
        return v


class AreasSummaryPayload(StrictModel):
    schema_version: Literal["1.0.0"] = "1.0.0"
    generated_at: str
    area_count: int = Field(ge=1)
    areas: list[AreaSummary] = Field(min_length=1)


class IndustryShare(StrictModel):
    tol_code: str = Field(min_length=1)
    label: LocalizedText
    jobs: int = Field(ge=0)
    share_pct: float = Field(ge=0.0, le=100.0)


class SimilarArea(StrictModel):
    pno: str = Field(pattern=r"^\d{5}$")
    slug: str
    name_fi: str
    name_sv: str
    municipality_fi: str
    quality_index: float | None = Field(default=None, ge=0.0, le=100.0)
    similarity_score: float = Field(ge=0.0, le=1.0)


class PlanningItem(StrictModel):
    id: str = Field(min_length=1)
    title: str = Field(min_length=1)
    kind: Literal["zoning_plan", "infrastructure_project"]
    status: str = Field(min_length=1)
    municipality_code: str | None = Field(default=None, pattern=r"^\d{3}$")
    source_name: str
    source_url: str | None = None
    updated_at: str | None = None


class MetricPercentile(StrictModel):
    national_pct: float | None = Field(default=None, ge=0.0, le=100.0)
    subregion_pct: float | None = Field(default=None, ge=0.0, le=100.0)
    national_rank: int | None = Field(default=None, ge=1)
    national_total: int | None = Field(default=None, ge=1)


class AreaDetail(StrictModel):
    schema_version: Literal["1.0.0"] = "1.0.0"
    pno: str = Field(pattern=r"^\d{5}$")
    slug: str = Field(pattern=r"^[a-z0-9-]+$")
    name_fi: str
    name_sv: str
    municipality_code: str = Field(pattern=r"^\d{3}$")
    municipality_fi: str
    municipality_sv: str
    subregion_code: str = Field(pattern=r"^\d{3}$")
    region_code: str = Field(pattern=r"^\d{2}$")
    centroid: tuple[float, float]
    bbox: tuple[float, float, float, float]
    quality_index: float | None = Field(default=None, ge=0.0, le=100.0)
    quality_tier: Literal["bad", "okay", "good", "excellent"] | None = None
    metrics: dict[str, float | None]
    percentiles: dict[str, MetricPercentile]
    timeseries: dict[str, dict[str, float | None]]  # metric_id -> {"2020": val, ...}
    industries: list[IndustryShare] = Field(default_factory=list)
    similar_areas: list[SimilarArea] = Field(default_factory=list, max_length=5)
    planning_items: list[PlanningItem] = Field(default_factory=list)


class RegionNode(StrictModel):
    code: str = Field(min_length=2)
    level: Literal["municipality", "subregion", "region"]
    parent_code: str | None = None
    name_fi: str
    name_sv: str
    slug: str
    bbox: tuple[float, float, float, float]
    area_count: int = Field(ge=1)
    population: int = Field(ge=0)
    averages: dict[str, float | None]


class HierarchyPayload(StrictModel):
    schema_version: Literal["1.0.0"] = "1.0.0"
    generated_at: str
    regions: list[RegionNode]
    subregions: list[RegionNode]
    municipalities: list[RegionNode]
```

### 5.2 TypeScript Zod (`packages/fi-atlas/src/schemas/atlas.ts`)

```ts
import { z } from "zod";

export const PnoSchema = z.string().regex(/^\d{5}$/, "Expected 5-digit Finnish postal code");
export const FiniteNullableNumber = z.number().finite().nullable();

export const MetricCategorySchema = z.enum([
  "demographics",
  "income",
  "housing",
  "services",
  "transport",
  "safety",
  "health",
  "environment",
  "politics",
  "planning",
]);

export const MetricFormatSchema = z.enum([
  "integer",
  "decimal_1",
  "decimal_2",
  "percent",
  "currency_eur",
  "currency_eur_sqm",
  "per_1000",
  "index_100",
  "index_score",
]);

export const MetricDirectionSchema = z.enum(["higher_is_better", "lower_is_better", "neutral"]);
export const MeasurementTypeSchema = z.enum(["measured", "estimated", "derived"]);
export const SpatialResolutionSchema = z.enum([
  "postal_code",
  "municipality",
  "grid_1km",
  "point_aggregated",
  "raster",
]);

export const LocalizedTextSchema = z
  .object({
    fi: z.string().min(1),
    en: z.string().min(1),
    sv: z.string().min(1),
  })
  .strict();

export const MetricSourceSchema = z
  .object({
    name: z.string().min(1),
    url: z.string().url(),
    license: z.string().min(1),
    dataset_id: z.string().nullable().optional(),
  })
  .strict();

export const MetricDefinitionSchema = z
  .object({
    id: z.string().regex(/^[a-z][a-z0-9_]{1,63}$/),
    category: MetricCategorySchema,
    unit: z.string(),
    format: MetricFormatSchema,
    direction: MetricDirectionSchema,
    default_weight: z.number().finite().min(0).max(1),
    include_in_summary: z.boolean(),
    color_ramp: z.string().min(1),
    vintage: z.string().regex(/^\d{4}(-\d{4})?$/),
    resolution: SpatialResolutionSchema,
    measurement_type: MeasurementTypeSchema,
    coverage_pct: z.number().finite().min(0).max(100),
    years_available: z.array(z.number().int()),
    national_avg: FiniteNullableNumber,
    national_median: FiniteNullableNumber,
    p05: FiniteNullableNumber,
    p95: FiniteNullableNumber,
    source: MetricSourceSchema,
    labels: LocalizedTextSchema,
    descriptions: LocalizedTextSchema,
  })
  .strict();

export const MetricsCodebookSchema = z
  .object({
    schema_version: z.literal("1.0.0"),
    generated_at: z.string().min(1),
    country: z.literal("FI"),
    metrics: z.array(MetricDefinitionSchema).min(1),
  })
  .strict();

export const CentroidSchema = z.tuple([
  z.number().finite().min(19.0).max(31.6),
  z.number().finite().min(59.4).max(70.2),
]);

export const BBoxSchema = z.tuple([
  z.number().finite(),
  z.number().finite(),
  z.number().finite(),
  z.number().finite(),
]);

export const AreaSummarySchema = z
  .object({
    pno: PnoSchema,
    slug: z.string().regex(/^[a-z0-9-]+$/),
    name_fi: z.string().min(1),
    name_sv: z.string().min(1),
    municipality_code: z.string().regex(/^\d{3}$/),
    municipality_fi: z.string().min(1),
    municipality_sv: z.string().min(1),
    subregion_code: z.string().regex(/^\d{3}$/),
    region_code: z.string().regex(/^\d{2}$/),
    centroid: CentroidSchema,
    bbox: BBoxSchema,
    population: z.number().int().min(0).nullable(),
    quality_index: z.number().finite().min(0).max(100).nullable(),
    metrics: z.record(z.string(), FiniteNullableNumber),
  })
  .strict();

export const AreasSummaryPayloadSchema = z
  .object({
    schema_version: z.literal("1.0.0"),
    generated_at: z.string().min(1),
    area_count: z.number().int().min(1),
    areas: z.array(AreaSummarySchema).min(1),
  })
  .strict();

export const IndustryShareSchema = z
  .object({
    tol_code: z.string().min(1),
    label: LocalizedTextSchema,
    jobs: z.number().int().min(0),
    share_pct: z.number().finite().min(0).max(100),
  })
  .strict();

export const SimilarAreaSchema = z
  .object({
    pno: PnoSchema,
    slug: z.string().min(1),
    name_fi: z.string().min(1),
    name_sv: z.string().min(1),
    municipality_fi: z.string().min(1),
    quality_index: z.number().finite().min(0).max(100).nullable(),
    similarity_score: z.number().finite().min(0).max(1),
  })
  .strict();

export const PlanningItemSchema = z
  .object({
    id: z.string().min(1),
    title: z.string().min(1),
    kind: z.enum(["zoning_plan", "infrastructure_project"]),
    status: z.string().min(1),
    municipality_code: z.string().regex(/^\d{3}$/).nullable().optional(),
    source_name: z.string().min(1),
    source_url: z.string().url().nullable().optional(),
    updated_at: z.string().nullable().optional(),
  })
  .strict();

export const MetricPercentileSchema = z
  .object({
    national_pct: z.number().finite().min(0).max(100).nullable(),
    subregion_pct: z.number().finite().min(0).max(100).nullable(),
    national_rank: z.number().int().min(1).nullable(),
    national_total: z.number().int().min(1).nullable(),
  })
  .strict();

export const AreaDetailSchema = z
  .object({
    schema_version: z.literal("1.0.0"),
    pno: PnoSchema,
    slug: z.string().regex(/^[a-z0-9-]+$/),
    name_fi: z.string().min(1),
    name_sv: z.string().min(1),
    municipality_code: z.string().regex(/^\d{3}$/),
    municipality_fi: z.string().min(1),
    municipality_sv: z.string().min(1),
    subregion_code: z.string().regex(/^\d{3}$/),
    region_code: z.string().regex(/^\d{2}$/),
    centroid: CentroidSchema,
    bbox: BBoxSchema,
    quality_index: z.number().finite().min(0).max(100).nullable(),
    quality_tier: z.enum(["bad", "okay", "good", "excellent"]).nullable(),
    metrics: z.record(z.string(), FiniteNullableNumber),
    percentiles: z.record(z.string(), MetricPercentileSchema),
    timeseries: z.record(z.string(), z.record(z.string(), FiniteNullableNumber)),
    industries: z.array(IndustryShareSchema),
    similar_areas: z.array(SimilarAreaSchema).max(5),
    planning_items: z.array(PlanningItemSchema),
  })
  .strict();

export const RegionNodeSchema = z
  .object({
    code: z.string().min(2),
    level: z.enum(["municipality", "subregion", "region"]),
    parent_code: z.string().nullable(),
    name_fi: z.string().min(1),
    name_sv: z.string().min(1),
    slug: z.string().min(1),
    bbox: BBoxSchema,
    area_count: z.number().int().min(1),
    population: z.number().int().min(0),
    averages: z.record(z.string(), FiniteNullableNumber),
  })
  .strict();

export const HierarchyPayloadSchema = z
  .object({
    schema_version: z.literal("1.0.0"),
    generated_at: z.string().min(1),
    regions: z.array(RegionNodeSchema),
    subregions: z.array(RegionNodeSchema),
    municipalities: z.array(RegionNodeSchema),
  })
  .strict();

export type MetricDefinition = z.infer<typeof MetricDefinitionSchema>;
export type MetricsCodebook = z.infer<typeof MetricsCodebookSchema>;
export type AreaSummary = z.infer<typeof AreaSummarySchema>;
export type AreasSummaryPayload = z.infer<typeof AreasSummaryPayloadSchema>;
export type AreaDetail = z.infer<typeof AreaDetailSchema>;
export type HierarchyPayload = z.infer<typeof HierarchyPayloadSchema>;
```

---

## 6. Deterministic Scoring & Analytics Formulas

Implement identically in `etl/transforms/analytics.py` and `packages/fi-atlas/src/engine/qualityIndex.ts`:

1. **Metric Normalization (`norm_m`):**
   - Use winsorized `[p05, p95]` bounds stored in `metrics.json` to prevent extreme outliers from crushing the scale:
     - `clamped = clamp(val, p05, p95)`
     - `raw = (clamped - p05) / (p95 - p05)` (if `p95 == p05`, `raw = 0.5`)
     - If `direction == "lower_is_better"`, `score = (1 - raw) * 100`; else `score = raw * 100`.
     - Skip metrics with `direction == "neutral"`.
2. **Quality Index (Null-Safe Weighted Mean):**
   - For area `a` and weight map `W`:
     - Collect active metrics `M_valid = { m | W[m] > 0 and a.metrics[m] is not null and m.direction != "neutral" }`.
     - Require coverage of at least 50% of total configured weight (`sum(W[m] for m in M_valid) / sum(W.values()) >= 0.5`). Otherwise return `null`.
     - `QI(a) = round(sum(W[m] * norm_m(a)) / sum(W[m] for m in M_valid), 1)`.
   - **Tiers:** `< 35` = `"bad"`, `35..54.9` = `"okay"`, `55..74.9` = `"good"`, `>= 75` = `"excellent"`.
3. **Similar Areas (ETL):**
   - Standardize up to 12 core indicators (`z = (x - mean) / std`, median-imputing `null`s), compute Euclidean distance `d`, convert to `similarity_score = round(1 / (1 + d / sqrt(k)), 3)`, and store top 5 nearest neighbors (excluding self).
4. **Comparison Winner (`compare.ts`):**
   - If either value is `null`, or `direction == "neutral"`, or values are equal within 0.5% relative tolerance -> `"tie"`.
   - Otherwise award `"a"` or `"b"` according to `direction`.

---

## 7. ETL CLI Specification & Finnish Data Sources

Implement `etl/cli.py` using `typer` or `argparse` invoked as `python -m etl <command>`.

### CLI Commands

```bash
# 1. Generate deterministic 50-pno fixture dataset (no network required)
python -m etl fixtures --out-dir public/data/fi-atlas/v1

# 2. Fetch raw upstream data into local cache (respecting rate limits)
python -m etl fetch --stage core --cache-dir etl/.cache
python -m etl fetch --stage full --cache-dir etl/.cache

# 3. Transform & export static v1 artifacts (works fully offline once cached)
python -m etl build --stage core --cache-dir etl/.cache --out-dir public/data/fi-atlas/v1 --offline
python -m etl build --stage full --cache-dir etl/.cache --out-dir public/data/fi-atlas/v1 --offline

# 4. Validate all generated JSON/TopoJSON/CSV artifacts against Pydantic contracts & size budgets
python -m etl validate --data-dir public/data/fi-atlas/v1
```

### Required Upstream Sources & Finland Quirks

| Stage | Module | Primary Endpoint / Access | Mandatory Implementation Notes |
| :--- | :--- | :--- | :--- |
| `core` | `paavo.py` | Statistics Finland Paavo WFS (`https://geo.stat.fi/geoserver/postialue/`) & PxWeb (`https://pxdata.stat.fi/PXWeb/api/v1/`) | Pull postal polygons in `EPSG:3067`, tabular indicators, and postal-code-to-municipality key. Flag boundary-vintage caveats for multi-year series. |
| `core` | `statfin.py` | StatFin PxWeb (`https://pxdata.stat.fi/PXWeb/api/v1/fi/StatFin/...`) | Always retain `.px` suffix on table paths. Check rate limits via `?config`. Pull housing prices (`ashi`), rents (`asvu`), net migration, crime, and parliamentary elections. |
| `full` | `osm_pbf.py` | Geofabrik `https://download.geofabrik.de/europe/finland-latest.osm.pbf` | Parse locally with `pyosmium`/`osmium` for groceries, restaurants, healthcare, waterbodies, and walking network. Never hammer Overpass. |
| `full` | `services.py` | **LIPAS** (GeoServer/API), **Digiroad** WFS (`avoinapi.vaylapilvi.fi/vaylatiedot/digiroad/ows`), **Opintopolku** & **Varda** | Use LIPAS post-Jan-2025 sport facility taxonomy. Point-in-polygon joins in `EPSG:3067`. |
| `full` | `health_tax.py` | **THL Sotkanet** (`https://sotkanet.fi/rest/1.1/json`) & **Verohallinto** municipal tax rates | Join municipality indicators carefully (Sotkanet updates municipal mergers in spring, not Jan 1). |
| `full` | `environment.py` | **FMI/HSY** air quality, **Copernicus** land cover/tree canopy (2018–2024), **SYKE** noise, **STUK** radon | Weight raster zonal stats by Statistics Finland 1 km population grid where available. |
| `full` | `planning.py` | **SYKE Ryhti** OGC API Features (`&limit=3000` pagination), **Väylävirasto** project WFS, major city WFS (Helsinki, Espoo, Tampere, Turku, Oulu) | Geometric intersection in `EPSG:3067`; tag each item with `source_name` and `source_url`. |

---

## 8. Phased Execution & Acceptance Tests

**Rule:** Do not start Phase `N+1` until **every acceptance check** in Phase `N` passes with exit code `0`.

### Phase 1: Host Integration Shell, Schemas & Fixtures
**Deliverables:**
- Host repo inspection notes (framework, router, CSS setup, auth).
- `etl/schemas.py` and `packages/fi-atlas/src/schemas/atlas.ts`.
- `etl/fixtures.py` producing 50 realistic Finnish postal codes (including Turku `20100`, Helsinki `00100`, bilingual Swedish-majority areas like Vaasa/Åland, one uninhabited PO-box code with `null` metrics, and multi-year sample data) + valid simplified fixture `fi_pno.topojson`.
- Mount `packages/fi-atlas` at host route prefix with CSS isolation.

**Acceptance Checks:**
```bash
python -m etl fixtures --out-dir public/data/fi-atlas/v1
python -m etl validate --data-dir public/data/fi-atlas/v1
pytest etl/tests/test_schemas.py etl/tests/test_output_contract.py
pnpm --filter fi-atlas typecheck
pnpm --filter fi-atlas test -- src/schemas
# Host app build succeeds with zero errors and no visual regression on existing host routes
```

### Phase 2: Core Finnish ETL (Paavo + StatFin)
**Deliverables:**
- `etl/fetchers/paavo.py`, `etl/fetchers/statfin.py`, `etl/transforms/analytics.py`, `etl/transforms/export.py`.
- Topology-preserving TopoJSON simplification targeting `<= 1.2 MB` gzipped for `fi_pno.topojson`, and `<= 500 KB` gzipped for `areas_summary.json`.
- Strict `json.dumps(..., allow_nan=False)`.

**Acceptance Checks:**
```bash
python -m etl fetch --stage core --cache-dir etl/.cache
python -m etl build --stage core --cache-dir etl/.cache --out-dir public/data/fi-atlas/v1 --offline
python -m etl validate --data-dir public/data/fi-atlas/v1
pytest etl/tests/
```
**Contract Assertions (`test_output_contract.py` MUST verify):**
- `area_count` is between `2900` and `3150`.
- Every `pno` in `areas_summary.json` has a matching `areas/{pno}.json` file and matching TopoJSON feature ID.
- All centroids fall inside Finland WGS84 bounds (`lon 19.0..31.6`, `lat 59.4..70.2`).
- Zero `NaN` or `Infinity` tokens anywhere in JSON files.
- `gzip -c fi_pno.topojson | wc -c <= 1258291` (1.2 MB) and `gzip -c areas_summary.json | wc -c <= 524288` (500 KB).
- Every metric in `metrics.json` has a non-empty `source.license` and valid `source.url`.

### Phase 3: Interactive Map, Live Quality Index & Local Persistence
**Deliverables:**
- Lazy-loaded `<FinlandAtlasMap />` using MapLibre GL JS + OpenFreeMap/Protomaps tiles.
- Category-grouped layer picker, dynamic quantile/linear legend, hover tooltip, URL query sync (`?pno=`, `?layer=`, `?lang=`).
- Bilingual search (`pno`, `name_fi`, `name_sv`, `municipality_fi`, `municipality_sv`) and keyboard-navigable ranking drawer.
- Client-side Quality Index weight sliders (`qualityIndex.ts`) and multi-metric range filters.
- `localStorage` `AtlasStorageAdapter` for favorites, shortlist, notes, filter presets, plus JSON export/import.

**Acceptance Checks:**
```bash
pnpm --filter fi-atlas typecheck
pnpm --filter fi-atlas test
npx playwright test packages/fi-atlas/tests/e2e/atlas.spec.ts
```
**Required Playwright Assertions (`atlas.spec.ts`):**
- Navigating to `${basePath}` renders map canvas with zero `console.error` or uncaught page errors.
- Searching `"Åbo"` or `"20100"` surfaces Turku Keskusta (`20100`) and zooms/selects it.
- Switching active metric layer updates legend title, unit, and polygon paint expression.
- Changing a Quality Index weight slider updates displayed area scores identically to `qualityIndex.ts` unit test fixtures.
- Adding a favorite and personal note persists across `page.reload()`.
- Non-atlas host route bundle does **not** load `maplibre-gl`.

### Phase 4: Enrichment ETL (Services, Transit, Environment, Health & Planning)
**Deliverables:**
- `osm_pbf.py`, `services.py`, `health_tax.py`, `environment.py`, `planning.py`, and `spatial.py` (`EPSG:3067`).
- Map **Historical Year Slider** wired to metrics with `years_available.length > 1`.
- Optional CSV exports under `downloads/`.

**Acceptance Checks:**
```bash
python -m etl fetch --stage full --cache-dir etl/.cache
python -m etl build --stage full --cache-dir etl/.cache --out-dir public/data/fi-atlas/v1 --offline
python -m etl validate --data-dir public/data/fi-atlas/v1
pytest etl/tests/
npx playwright test packages/fi-atlas/tests/e2e/atlas.spec.ts -g "year slider"
```
**Assertions:**
- At least 50 validated metrics in `metrics.json`, each with accurate `coverage_pct`, `vintage`, and `measurement_type`.
- Year slider updates map data when scrubbing across available years without error.

### Phase 5: Content Pages, Comparisons, Leaderboards & Localization
**Deliverables:**
- Area Profile (`/area/:pno-:slug`): categorized metric cards with national/sub-regional deltas, standout percentile callouts, TOL industry breakdown, top 5 similar areas, programmatic FAQ block, BibTeX citation.
- Head-to-Head Compare (`/compare/:pnoA-vs-:pnoB`) driven by `metrics.json` `direction`.
- National, Sub-Region & Municipality Leaderboards (`/best/:metric`) and Planning view (`/planning/:municipality`).
- Auto-generated Data Sources & Licenses page (`/sources`) + Open Data download links.
- 100% key parity across `i18n/fi.json`, `i18n/en.json`, `i18n/sv.json`.

**Acceptance Checks:**
```bash
pnpm --filter fi-atlas test -- i18n
npx playwright test packages/fi-atlas/tests/e2e/
# Verify HTTP 200 and non-empty h1/meta description on:
#   ${basePath}
#   ${basePath}/area/20100-turku-keskusta
#   ${basePath}/compare/00100-vs-20100
#   ${basePath}/best/quality_index
#   ${basePath}/sources
```

---

## 9. Final Definition of Done
- [ ] All 5 phase gates pass cleanly (`pytest`, `vitest`, `tsc --noEmit`, `playwright`).
- [ ] Host site builds and passes its own existing test suite with zero regressions.
- [ ] `docs/INTEGRATION.md` documents exact host mount snippet, env vars, and quarterly ETL refresh workflow (GitHub Actions schedule targeting late January after Paavo release + quarterly runs).
- [ ] No API keys or proprietary data dependencies are required to run locally or in production.