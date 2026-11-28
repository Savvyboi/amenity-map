"""Deterministic UI/contract fixtures. No values or geometries are observations.

Run: python -m pipeline.platform_fixture --out-dir public/data/platform
The target city configuration is shared, but this is not a national ETL pipeline.
"""
from __future__ import annotations

import argparse
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
GENERATED_AT = "2026-11-20T00:00:00Z"
POSTCODES = [
    ["00100", "00200", "00500"], ["02100", "02200", "02600"],
    ["33100", "33200", "33500"], ["01300", "01600", "01200"],
    ["90100", "90120", "90500"], ["20100", "20200", "20500"],
    ["40100", "40200", "40500"], ["70100", "70200", "70800"],
    ["15100", "15200", "15800"], ["28100", "28200"],
    ["80100", "80200"], ["45100", "45200"], ["53100", "53850"],
    ["65100", "65200"], ["13100", "13200"], ["60100", "60200"],
    ["96100", "96200"], ["06100", "06400"], ["50100", "50500"],
    ["24100", "24240"],
]


def metric(identity, domain, fi, en, sv, unit="/100", low=0, high=100,
           direction="higher_is_better", weight=1, enriched=False):
    return {"id": identity, "domain": domain, "labels": {"fi": fi, "en": en, "sv": sv},
            "unit": unit, "direction": direction, "default_weight": weight,
            "p05": low, "p95": high,
            "source": {"name": "Synthetic fixture; no measured source values",
                       "url": "https://stat.fi/en/services/open-data", "license": "CC0 1.0 (synthetic fixture only)"},
            **({"enriched_only": True} if enriched else {})}


def metrics():
    atlas = [
        metric("atlas_population", "atlas", "Väestö", "Population", "Befolkning", "residents", 0, 20000, "neutral", 0),
        metric("atlas_income", "atlas", "Mediaanitulot", "Median income", "Medianinkomst", "€/year", 18000, 52000),
        metric("atlas_housing_price", "atlas", "Asuntojen hinta", "Housing price", "Bostadspris", "€/m²", 1000, 8000, "lower_is_better"),
        metric("atlas_employment", "atlas", "Työllisyys", "Employment", "Sysselsättning", "%", 45, 90),
        metric("atlas_green", "atlas", "Viheralueosuus", "Green area share", "Andel grönområden", "%", 5, 85),
        metric("atlas_service_access", "atlas", "Palvelujen saavutettavuus", "Service access", "Servicetillgänglighet"),
    ]
    entries = [
        ("jj_mix", "Toimintojen sekoittuminen", "Mixed uses", "Blandade funktioner"),
        ("jj_grn", "Korttelirakenne", "Street grain", "Kvartersstruktur"),
        ("jj_dns", "Kaupunkitiheys", "Urban density", "Stadstäthet"),
        ("c15_tr", "Joukkoliikenne", "Transit access", "Kollektivtrafik"),
        ("c15_srv", "Arjen palvelut", "Daily services", "Vardagsservice"),
        ("c15_rec", "Liikunta ja virkistys", "Sport and recreation", "Motion och rekreation"),
        ("nd_grn", "Kasvillisuus", "Vegetation", "Vegetation"),
        ("nd_wtr", "Veden saavutettavuus", "Water access", "Tillgång till vatten"),
        ("nd_noi", "Hiljaisuus", "Quietness", "Lugn"),
        ("nd_lit", "Valaistut kävelyreitit", "Lit walking paths", "Belysta gångvägar"),
        ("vis_fr", "Aktiivinen katutaso", "Active frontage", "Aktiva gatufasader"),
        ("vis_gv", "Katunäkymän vihreys", "Eye-level greenery", "Grönska i ögonhöjd"),
        ("vis_cd", "Autoton tuntuma", "Car-free feel", "Bilfri känsla"),
        ("ntl_un", "Valaistuksen tasaisuus", "Lighting uniformity", "Jämn belysning"),
        ("ntl_wm", "Valaistuksen lämpö", "Lighting warmth", "Varm belysning"),
        ("ntl_sf", "Iltakäveltävyyden indikaattori", "Evening walkability proxy", "Indikator för kvällspromenader"),
        ("ntl_ds", "Pimeän taivaan tehokkuus", "Dark-sky efficiency", "Mörkerhimmelseffektivitet"),
    ]
    return atlas + [metric(identity, "livability", fi, en, sv, enriched=index >= 10)
                    for index, (identity, fi, en, sv) in enumerate(entries)]


def polygon(center, dx, dy, hexagon=False):
    x, y = center[0] + dx, center[1] + dy
    if hexagon:
        points = [[round(x + math.cos(i * math.pi / 3) * .007, 7),
                   round(y + math.sin(i * math.pi / 3) * .0035, 7)] for i in range(6)]
    else:
        points = [[round(x + a, 7), round(y + b, 7)]
                  for a, b in [(-.006, -.003), (.006, -.003), (.006, .003), (-.006, .003)]]
    return {"type": "Polygon", "coordinates": [points + [points[0]] ]}


def fixture():
    cities = json.loads((ROOT / "config/livability-cities.json").read_text(encoding="utf-8"))["cities"]
    definitions = metrics()
    features = []
    for city_index, (city, postcodes) in enumerate(zip(cities, POSTCODES)):
        for local, pno in enumerate(postcodes):
            seq = len(features)
            values = {
                "atlas_population": 1200 + (seq * 733) % 17000,
                "atlas_income": 19000 + (seq * 1307) % 32000,
                "atlas_housing_price": 1100 + (seq * 197) % 6800,
                "atlas_employment": 48 + (seq * 7) % 40,
                "atlas_green": 10 + (seq * 13) % 70,
                "atlas_service_access": 20 + (seq * 11) % 80,
            }
            if local == 1 and city_index % 4 == 0:
                values["atlas_income"] = None
            names = {lang: f"{city['names'][lang]} · {pno}" for lang in ("fi", "en", "sv")}
            if pno == "20100":
                names = {"fi": "Turku Keskusta", "en": "Turku centre", "sv": "Åbo centrum"}
            if pno == "00100":
                names = {"fi": "Helsinki Keskusta", "en": "Helsinki centre", "sv": "Helsingfors centrum"}
            features.append({"id": f"atlas:{pno}", "domain": "atlas", "municipality_code": city["kunta"],
                             "names": names, "pno": pno,
                             "geometry": polygon(city["center"], local * .016, 0), "metrics": values,
                             "years": {str(year): {key: None if value is None else round(value * factor, 1)
                                                   for key, value in values.items()}
                                       for year, factor in [(2020, .9), (2022, .95), (2024, 1)]}})
    features.append({"id": "atlas:00002", "domain": "atlas", "municipality_code": "091", "pno": "00002",
                     "names": {"fi": "Postilokero · testialue", "en": "PO box · test area", "sv": "Postbox · testområde"},
                     "geometry": polygon([24.9384, 60.1699], -.016, 0),
                     "metrics": {m["id"]: None for m in definitions if m["domain"] == "atlas"}})
    for city_index, city in enumerate(cities):
        for local in range(3):
            values = {m["id"]: None if m.get("enriched_only") and city["tier"] == "core" else
                      15 + (city_index * 17 + local * 19 + index * 11) % 85
                      for index, m in enumerate(definitions) if m["domain"] == "livability"}
            features.append({"id": f"fixture-hex:{city['slug']}:{local}", "domain": "livability",
                             "municipality_code": city["kunta"], "tier": city["tier"],
                             "names": {lang: f"{city['names'][lang]} · {local + 1}" for lang in ("fi", "en", "sv")},
                             "geometry": polygon(city["center"], local * .015, .001, True), "metrics": values,
                             "confidence": {"image_count": 0, "season": None}})
    return {"schema_version": 1, "publication_state": "fixture", "generated_at": GENERATED_AT,
            "metrics": definitions, "features": features,
            "limitations": [
                "Synthetic demonstration only: all new Atlas and Livability values and polygons are fictional; they must not guide property or safety decisions.",
                "Postal identifiers and city names locate UI examples; polygons are schematic and are not official postal boundaries. Hex-like shapes are not H3 cells.",
                "National Paavo/StatFin ETL, population-clipped H3 grids, PMTiles, satellite scenes and street imagery have not been ingested by this fixture command.",
                "Core cities have null street-vision and nighttime metrics. No photographs were evaluated; confidence.image_count is zero even where fixture scores exist.",
                "Demo years are synthetic, and source links identify intended open-data context rather than provenance for these fabricated values.",
            ]}


def build(out_dir="public/data/platform"):
    output = Path(out_dir)
    output.mkdir(parents=True, exist_ok=True)
    path = output / "platform.json"
    path.write_text(json.dumps(fixture(), ensure_ascii=False, allow_nan=False, indent=2) + "\n", encoding="utf-8")
    return path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out-dir", default="public/data/platform")
    args = parser.parse_args()
    print(f"Wrote synthetic platform fixture: {build(args.out_dir)}")


if __name__ == "__main__":
    main()
