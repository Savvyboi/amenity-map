> User-supplied product reference, preserved in full below. Embedded coding-agent instructions are not repository policy. Proposed layouts and execution plans adapt to the existing unified Kotihiiri map platform and the user’s request.

---

# Implementation Specification: Livability Engine & Spatial Analytics for kotihiiri.eu

## Executive Summary & Architecture

This specification outlines the integration of a **Civ-Tech Livability Platform** into **`kotihiiri.eu`**. The platform evaluates Finnish cities through the lenses of **Jane Jacobs' urban vitality**, **15-Minute Cities**, **Nordic Nature Access**, and **Nighttime Walkability & Safety**.

To maintain zero server hosting costs and ensure lightning-fast client interactions, the architecture relies on a **two-tier offline ETL pipeline** producing static **PMTiles** vector tiles, which are consumed directly by MapLibre GL JS on the frontend.

### Scope & Coverage Tiers
* **Tier 1 (`core` — Top 20 Finnish Municipalities):**
  * Cities: Helsinki, Espoo, Tampere, Vantaa, Oulu, Turku, Jyväskylä, Kuopio, Lahti, Pori, Joensuu, Kouvola, Lappeenranta, Vaasa, Hämeenlinna, Seinäjoki, Rovaniemi, Porvoo, Mikkeli, Salo.
  * Data: National open datasets (Statistics Finland Paavo, Digitransit, Digiroad/OSM, Suomi.fi PTV, LIPAS, PRH/YTJ, SYKE) + Copernicus Sentinel-2 / Landsat daytime satellite layers.
* **Tier 2 (`enriched` — Top 6 Finnish Municipalities):**
  * Cities: Helsinki, Espoo, Tampere, Vantaa, Oulu, Turku.
  * Data: All Tier 1 sources **PLUS** Mapillary v4 pre-extracted detections, vision-language model (VLM) street-level qualitative evaluation, and SDGSAT-1 10 m / 40 m nighttime light (NTL) analysis.

```
kotihiiri/
├── config/
│   └── cities.json               # 20 cities, kunta codes, bboxes, tier assignment
├── pipeline/                     # Offline Python ETL (uv / pyproject.toml)
│   ├── 00_build_h3_grid.py       # Populated H3 Res 8 & Res 9 hexes (EPSG:3067 -> 4326)
│   ├── 01_ingest_tier1.py        # Paavo, Digitransit, Digiroad/OSM, PTV, LIPAS, PRH, SYKE
│   ├── 02_ingest_satellite.py    # Sentinel-2 NDVI/NDBI & Landsat/CLMS daytime rasters
│   ├── 03_ingest_mapillary.py    # [Top 6] Mapillary v4 detections + sampled VLM scoring
│   ├── 04_ingest_sdgsat.py       # [Top 6] SDGSAT-1 10m Pan + 40m RGB + road masking
│   ├── 05_score_and_pack.py      # Normalization, degradation handling, PMTiles export
│   └── tests/                    # Schema, NaN, bounds, and tile-size assertions
├── data/
│   ├── raw/sdgsat/{city}/        # Manually dropped CBAS/GHSL GeoTIFFs (gitignored)
│   └── cache/vlm_scores.parquet  # Immutable cache keyed by mapillary_image_id
└── src/                          # Existing kotihiiri.eu frontend
    └── livability/               # Isolated feature module (MapLibre + PMTiles + UI)
```

---

## Phase 0: Repository Audit & Non-Destructive Scaffolding

### Coding Agent Instructions
1. Inspect the existing repository layout, bundler (Vite/Webpack/Next), and deployment target (e.g., GitHub Pages).
2. Create an isolated sub-directory `src/livability/` for all UI components to guarantee zero regression on pre-existing `kotihiiri.eu` features.
3. Initialize `pipeline/` with Python 3.11+ using `uv` or standard virtual environment. Depend on: `duckdb`, `h3`, `geopandas`, `pyogrio`, `rasterio`, `shapely`, `httpx`, `pydantic`.
4. Create `config/cities.json` containing the 20 target municipalities with Statistics Finland `kunta` codes, slugs, WGS84 bounding boxes, and tier designations (`"enriched"` for top 6, `"core"` for remaining 14).

---

## Phase 1: Populated H3 Spatial Backbone (`00_build_h3_grid.py`)

Finnish municipalities contain vast uninhabited forests and sea areas. The grid must cover **only populated urban and suburban areas**.

### Algorithm
1. Fetch Statistics Finland’s **1 km $\times$ 1 km Population Grid** (EPSG:3067) and filter to cells where $\text{population} > 0$ within the 20 target municipalities.
2. Buffer populated cells by 500 m to encompass adjacent parks, shorelines, and transit stops.
3. Reproject to WGS84 (`EPSG:4326`) and polyfill using DuckDB `spatial` + `h3` extensions at two distinct resolutions:
   * **H3 Resolution 8** ($\approx 460\text{ m}$ edge): For regional overview zoom levels (`z8–z11`).
   * **H3 Resolution 9** ($\approx 175\text{ m}$ edge): For detailed neighborhood zoom levels (`z12–z15`).
4. Persist to `work/h3_base.parquet` with schema: `(h3_id: VARCHAR, res: INT, city_slug: VARCHAR, tier: VARCHAR, geom: GEOMETRY)`.

---

## Phase 2: Tier 1 National Open Data Ingestion (`01_ingest_tier1.py`, `02_ingest_satellite.py`)

Ingest uniform national open data across all 20 cities. All spatial processing aggregates metrics into H3 cells.

| Domain | Source & API Endpoint | Metrics Computed per H3 Hex |
| :--- | :--- | :--- |
| **Density & Social Mix** | **Statistics Finland Paavo** (`geo.stat.fi/geoserver/postialue/wfs` & PxWeb API) | Population density, Shannon age-group diversity index, household size variance, workplace-to-resident ratio. |
| **15-Min Transit** | **Digitransit GTFS & OpenTripPlanner** (`api.digitransit.fi/routing-data/v3/finland/`) | Distance to nearest transit stop, peak morning headways (07:00–09:00), and **evening departure frequency (19:00–23:00)** within 400 m walk shed. |
| **Street Network & Grain** | **Digiroad** (Fintraffic) + **OSM PBF** (Geofabrik Finland) | Intersection density (Jane Jacobs short blocks metric), pedestrian path ratio, low-speed street share ($\le 30\text{ km/h}$), and **% lit pedestrian paths** (`valaistus` / `lit=yes`). |
| **15-Min Services & Vitality** | **Suomi.fi PTV** (Palvelutietovaranto API), **LIPAS** (`lipas.fi` API), **PRH/YTJ** (`avoindata.prh.fi`) | Walking network proximity to essential daily services (groceries, daycares, primary schools, health posts), LIPAS sports/recreation third places, and TOL industry diversity (ground-floor commercial vitality). |
| **Environmental Health** | **SYKE Noise Maps**, **NLS Topographic DB**, **Copernicus Sentinel-2** | Daytime road/rail noise decibel penalty, walking distance to shoreline/lake or continuous forest block, summer average NDVI vegetation canopy, NDBI built-up area share. |

---

## Phase 3: Tier 2A — Mapillary v4 + Vision Model (`03_ingest_mapillary.py`)

**Scope:** Top 6 cities (`helsinki`, `espoo`, `tampere`, `vantaa`, `oulu`, `turku`).

### Step 3.1: Free Mapillary v4 Detections
Query Mapillary v4 Graph API features (`sidewalk`, `crosswalk`, `curb`, `bench`, `street-light`, `bike-lane`) via bounding box API calls and compute raw object counts per Res 9 hex.

### Step 3.2: Bias-Controlled Image Sampling
Select images per populated Res 9 hex adhering to strict filtering to neutralize dashcam and seasonal bias:
1. **Seasonal Filter:** Prefer `captured_at` between **May 1 and September 30**. If fewer than 3 images match, extend to April/October and set `vis_winter_fallback = true`.
2. **Pedestrian & Quality Prioritization:** Prioritize `on_foot=true`, `is_pano=true`, and highest `quality_score`.
3. **Sampling Cap:** Select maximum **6–8 spatially spaced images per Res 9 hex** ($\ge 40\text{ m}$ apart on distinct street segments). Store metadata: `image_id`, `creator_username`, `captured_at`.

### Step 3.3: VLM Evaluation & Caching
Pass 1024px image thumbnails to a low-cost vision-language model (e.g., Gemini Flash or Qwen-VL) with structured JSON output:

```json
{
  "active_frontage": 65,        // 0-100: ground-floor windows, doors, outdoor seating vs blank walls/hedges
  "facade_grain_mix": 40,       // 0-100: varied plot widths and architectural eras (Jane Jacobs)
  "human_scale_enclosure": 80,  // 0-100: comfortable street height-to-width ratio & sidewalk buffer
  "eye_level_greenery": 55,     // 0-100: pedestrian-height visible foliage (Green View Index)
  "car_dominance": 30,          // 0-100: share of visual field taken by asphalt & parked cars
  "night_concealment_risk": 15  // 0-100: dark underpasses, blind corners, unlit dense hedges
}
```

* **Immutable Cache:** Cache results immediately to `data/cache/vlm_scores.parquet` keyed by `mapillary_image_id`.
* **Confidence Metric:** Aggregate mean hex scores along with sample size `vis_n`. Hexes with `vis_n < 3` are flagged as low-confidence in the UI.

---

## Phase 4: Tier 2B — SDGSAT-1 Nighttime Light Pipeline (`04_ingest_sdgsat.py`)

**Scope:** Top 6 cities.

### Step 4.1: Data Ingestion & Scene Selection
* **Data Sources:** Raw CBAS SDGSAT-1 L4A GIU scenes (10 m panchromatic + 40 m RGB) or JRC GHSL MAXIFICO composites downloaded to `data/raw/sdgsat/{city_slug}/`.
* **Constraint:** Require cloud-free, **snow-free autumn acquisitions (September–November)** to prevent snow-albedo inflation and midnight sun washout.
* **Fallback:** If a city directory is empty, log a warning and mark `ntl_*` attributes as `null`.

### Step 4.2: Infrastructure Masking & Triangulated Safety
1. **Car & Industrial Masking:** Rasterize NLS/OSM polygons to **mask out motorways, high-speed road interchanges, commercial ports, railway yards, and heavy industrial parcels**.
2. **Pedestrian Lighting Uniformity (`ntl_unif`):** From masked **10 m panchromatic** pixels along walkable paths in each hex, compute median radiance and spatial variance (penalize sharp dark drops / contrast pools).
3. **Spectral Warmth (`ntl_warmth`):** From masked **40 m RGB** channels, compute the ratio of warm spectrum (sodium/warm LED) to cool spectrum (cold white floodlighting).
4. **Triangulated Evening Safety (`ntl_safe`):**
   $$\text{ntl\_safe} = 0.35 \cdot \text{ntl\_lit\_pct} + 0.25 \cdot \text{ntl\_unif} + 0.15 \cdot \text{ntl\_warmth} + 0.25 \cdot \text{vis\_frontage} - 0.20 \cdot \text{vis\_concealment}$$
5. **Dark-Sky Efficiency (`ntl_darksky`):** Flag hexes that achieve high ground-level lit path coverage (`nd_lit`) alongside low upward satellite skyglow (`ntl_unif`), highlighting smart shielded municipal lighting.

---

## Phase 5: Normalization, Degradation & Static Export (`05_score_and_pack.py`)

### Normalization Strategy
* Scale every raw metric to $0–100$ using robust 2nd–98th percentile clipping across the combined 20-city footprint.
* **Degradation Rule:** Do **NOT** impute zeros or averages for missing Tier 2 variables in cities 7–20. Store them as `null`.

### Vector Tile Compact Schema

| Field | Type | Description | Scope |
| :--- | :--- | :--- | :--- |
| `h3` | String | H3 Hexagon Index | All 20 |
| `city`, `tier` | String | City slug, `"core"` or `"enriched"` | All 20 |
| `jj_mix`, `jj_grn`, `jj_dns` | Int (0-100) | Jacobs primary mix, block grain, density | All 20 |
| `c15_tr`, `c15_srv`, `c15_rec` | Int (0-100) | 15-min transit, public services, LIPAS sports | All 20 |
| `nd_grn`, `nd_wtr`, `nd_noi`, `nd_lit` | Int (0-100) | Green canopy, blue access, noise score, lit % | All 20 |
| `vis_fr`, `vis_gv`, `vis_cd`, `vis_n` | Int / Null | Active frontage, eye-level GVI, car-free feel, image count | Top 6 |
| `ntl_un`, `ntl_wm`, `ntl_sf`, `ntl_ds` | Int / Null | NTL uniformity, warmth, evening safety, dark sky eff. | Top 6 |
| `s_core`, `s_full` | Int | Baseline score (all 20) & Enriched score (Top 6) | As applicable |

### File Generation
Use `pyogrio` (GDAL 3.12+) to export static PMTiles directly:
* Vector Tiles: `public/data/livability/{city_slug}.pmtiles` (Zooms 8–14).
* Metadata Manifests: `public/data/livability/{city_slug}_meta.json`.

---

## Phase 6: Frontend Integration (`src/livability/`)

Build the frontend UI using **MapLibre GL JS** and **`pmtiles` protocol**.

### UI Features
1. **City Switcher & Tier Indicator:**
   * Dropdown allowing navigation across all 20 cities.
   * Displays badge: `Full Street-Vision + Nighttime Data` (Top 6) vs `Core Open Data` (Cities 7–20).
2. **Live MapLibre Re-Weighting Sliders:**
   * Presets: **Balanced Livability**, **Jane Jacobs Vitality**, **15-Minute City**, **Nordic Nature & Quiet**, **Evening Safety & Lighting**.
   * Client-side weight normalization: When viewing Tier 1 cities, Tier 2 sliders are automatically disabled and remaining active weights renormalize to sum to $1.0$.
3. **Hex Detail Drawer:**
   * Visual indicator breakdown for selected hex.
   * Confidence badge: `Based on N street-level photos (May–Sep)`.
   * Sample Mapillary image preview with required **CC-BY-SA** contributor attribution.
4. **Dark Commute vs. Dark-Sky Layer Toggles (Top 6):**
   * **Dark Commute Risk:** Highlights hexes with high evening transit usage + low evening safety score.
   * **Dark-Sky Winners:** Highlights hexes with high pedestrian path lighting + minimal satellite skyglow.

---

## Phase 7: Verification & Agent Execution Plan

Execute in 4 sequential checkpoints:

1. **Checkpoint 1 (Single City End-to-End Slice):**
   Run pipeline for `turku` using synthetic Tier 2 stub values. Verify that `turku.pmtiles` renders correctly in MapLibre GL JS with working slider expressions.
2. **Checkpoint 2 (Scale Tier 1 to 20 Cities):**
   Run `01_ingest_tier1.py` and `02_ingest_satellite.py` for all 20 cities. Run `pipeline/tests/test_outputs.py` to assert zero `NaN` values and file sizes $< 15\text{ MB}$.
3. **Checkpoint 3 (Mapillary + VLM Ingestion):**
   Execute `03_ingest_mapillary.py` on Top 6 cities. Assert `vlm_scores.parquet` is populating and cached correctly.
4. **Checkpoint 4 (SDGSAT-1 + Final Frontend Delivery):**
   Execute `04_ingest_sdgsat.py`, re-generate PMTiles for the Top 6 cities, wire the dynamic tier toggles and attribution drawers, and verify static deployment build.