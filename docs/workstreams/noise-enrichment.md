# National modelled road and railway noise

**Final delivery:** all eight fields are integrated in `candidate-noise-20261124.json` / `platform-vector-6aef9b80f37acf8bc868`. The final package measures **514,923,759 active / 655,645,264 retained Brotli bytes**, with full original 0.7.0 rollback. A pinned lossless native-gzip fallback reduces the oversized Kuopio archive from 15,193,347 to **14,701,089 bytes** without changing decoded geometry or observations. All 20 archives/36,424 tiles and exact 383,020 identities pass; final HTTP preflight verifies all 40 active/rollback native range archives. [Final review, tests, receipts and reproduction](data-followons-2026-11-24.md).

The Finnish Transport Infrastructure Agency publishes separate 2022 noise contours for roads and railways. Its national equivalent level (LAeq) uses Nordic propagation models at 2 m, with distinct day (07:00–22:00) and night (22:00–07:00) periods. The source covers modelled highway, railway and municipal street corridors. The four layers are CC BY 4.0. [Agency open WFS terms](https://avoindata.suomi.fi/data/fi/apiset/vaylaviraston-avoin-wfs-rajapinta), [Road day](https://avoindata.suomi.fi/data/fi/dataset/melun-ekvivalenttitaso-paiva-maantiet-ja-kadut), [Rail day](https://avoindata.suomi.fi/data/fi/dataset/melun-ekvivalenttitaso-paiva-rautatiet), [Road night](https://avoindata.suomi.fi/data/fi/dataset/melun-ekvivalenttitaso-yo-maantiet-ja-kadut), [Rail night](https://avoindata.suomi.fi/data/fi/dataset/melun-ekvivalenttitaso-yo-rautatiet)

## Verified standalone edition · 24 November 2026

`public/data/noise-enrichment/releases/noise-enrichment-f8fe6ce302fc901b73b6/manifest.json` is **174,083 bytes**, SHA-256 `7394bc4d26a7c434aab99e8875b87d8b3e9fed8ee5019a2c2de4ea3a70b8c0d6`. The validator matched all **383,020** exact core identities across 20 cities (**52,853 r8** and **330,167 r9**). The 86 data shards use **178,614,599 identity bytes**. The largest decoded shard is **2,803,395 bytes**. The manifest and shards together measure **178,788,682 identity bytes** and **1,194,541 Brotli quality-5 bytes**. The standalone byte count covers the 87 pinned objects, before platform routing or PMTiles integration.

| Component | Unique retained source IDs | H3 contour overlap | H3 point band | H3 above 75 dB top class |
|---|---:|---:|---:|---:|
| Day roads and streets | 73,609 | 22,003 | 8,577 | 435 |
| Night roads and streets | 85,875 | 20,519 | 7,397 | 96 |
| Day railways | 9,012 | 2,566 | 571 | 1 |
| Night railways | 8,673 | 2,661 | 909 | 0 |

Day and night road contours intersect fragments in all 20 cities. The railway queries returned zero eligible contours in Joensuu, Kouvola, Lappeenranta, Mikkeli, Pori, Porvoo, Rovaniemi, Salo, Seinäjoki, Turku and Vaasa. Their railway observations remain null. The reported zero counts describe the selected source queries.

Geometry checks repaired **1,135** day-road and **2,921** night-road records across the 18 scopes using GEOS `make_valid`. All repairs retained polygonal components. No input geometry was missing and both railway sources passed validity without repair. Overlapping scope copies were checked for identical decoded geometry and band and are counted once in the unique source IDs above. The per-object storage receipt is `artifacts/noise-enrichment/acceptance-noise-enrichment-f8fe6ce302fc901b73b6.json`.

## Spatial scope and indicators

The acquisition is bounded to the exact Livability footprint envelopes with 50 m padding. Helsinki, Espoo and Vantaa share one scope, leaving 18 scopes for the 20 cities. Paged source responses have a stable sort by provider ID, exact WFS matched counts, EPSG:3067 coordinates and byte and SHA-256 receipts. The 147 geometry responses plus six catalogue and term snapshots total **608,507,400 source payload bytes**. Retrieval timestamps span **2026-11-24 19:17:36–19:18:41 UTC**. Source cache and receipt files stay local.

| Layer | 2022 WFS type | Threshold | Rows across query scopes | Pages |
|---|---|---:|---:|---:|
| Day roads and streets | `tiestotiedot:melu_paiva_maankad_22` | 55 dB | 73,624 | 51 |
| Day railways | `ratatiedot:melu_paiva_rautatiet_22` | 55 dB | 9,014 | 19 |
| Night roads and streets | `tiestotiedot:melu_yo_maankad_22` | 50 dB | 85,887 | 58 |
| Night railways | `ratatiedot:melu_yo_rautatiet_22` | 50 dB | 8,676 | 19 |

Each component exposes a contour overlap share and the highest published band lower bound covering the representative point inside the clipped fragment. Overlap is the area of the union of positive-area intersections within one component, divided by fragment area. In a published contour, 75 dB is the open-ended `yli 75 dB` class and has explicit top-censored evidence. A fragment can intersect a contour while its point band remains null. Published contour absence leaves both fields null. Direct corridor coverage is narrower than geographic query coverage.

The values preserve independent road and rail source semantics and are separate from the EU Lden and Lnight layers and Helsinki's combined transport contours. The H3 overlay keeps the existing fragment geometry and resolution. It cannot establish an absolute sound level at an address, unmodelled levels, legal threshold compliance, resident exposure or a score. The consistent source model height is 2 m, and no uniform calculation grid spacing was verified.

## Reproduction

```powershell
.venv/Scripts/python.exe -m pipeline.noise_enrichment.sources
.venv/Scripts/python.exe -m pipeline.noise_enrichment.sources --offline
.venv/Scripts/python.exe -m pipeline.noise_enrichment build
.venv/Scripts/python.exe -m pipeline.noise_enrichment validate --manifest public/data/noise-enrichment/releases/noise-enrichment-f8fe6ce302fc901b73b6/manifest.json
.venv/Scripts/python.exe -m unittest discover -s tests -p test_noise_enrichment.py -v
```

Only the first command performs HTTP. Offline build checks the receipt pins, overlapping-scope source identities and geometry quality, clips all values to the exact existing H3 fragments, and validates every output identity, range and null/censoring state. The seven regression tests pass.

An independent scan of retained WFS geometries reproduced the Helsinki day-road point bands of **75** for `091:881126c2b7fffff`, **55** for `091:8808996993fffff`, and **null** for `091:88089968b3fffff`. The first two sample hits include source polygons with ring self-intersections. The scan retained the polygon components of the repairs and excluded collapsed lines. An independent offline acquisition check also passed all receipt, page-count and stable-ID checks.
