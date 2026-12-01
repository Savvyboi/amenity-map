"""Build the profile snapshot from municipal PxWeb observations and pinned Atlas inputs."""
from __future__ import annotations

import argparse
from hashlib import sha256
from itertools import product
import json
from pathlib import Path

from pipeline.atlas_extended.parse import cells
from pipeline.atlas_extended.sources import PX, get_json

ATLAS = Path("public/data/atlas-extended/releases/atlas-extended-ffbe7ca2afd3ab528d0d")
ATLAS_SHA256 = "e23dfae3e7455ebcc7aeaf1595e8cb94a466946970c490793c6dc907a3a0f9f0"
CACHE = "data/platform-cache/municipal-profiles"
OUTPUT = Path("src/platform/municipal-profile-data.json")
PAAVO = "Postinumeroalueittainen_avoin_tieto/2026/12f8_ja2026.px"
CRIME = "StatFin/rpk/13ex.px"
KEY_FIGURES = "Kuntien_avainluvut/2026/142h_al2026.px"
PAAVO_GEOGRAPHY = "alue_36_20260101"
CRIME_GEOGRAPHY = "alue_23_20230101"
HISTORY_FIELDS = ("he_vakiy", "hr_mtu", "pt_tyoll", "pt_tyott")
HISTORY_YEARS = tuple(range(2010, 2025))
CRIME_YEARS = tuple(range(2015, 2026))
PRICE_YEARS = tuple(range(2015, 2026))
# Statistics Finland's documented full and partial municipal changes.
CHANGED_SINCE_2023 = {"046", "507", "740"}
CHANGED_SINCE_2015 = CHANGED_SINCE_2023 | {
    "010", "049", "051", "071", "092", "098", "139", "214", "297", "301",
    "398", "481", "535", "538", "541", "560", "564", "687", "753", "783",
    "927", "989",
}


def query(table, selection, offline):
    payload = {
        "query": [
            {"code": dimension, "selection": {"filter": "item", "values": list(values)}}
            for dimension, values in selection.items()
        ],
        "response": {"format": "json-stat2"},
    }
    data, _ = get_json(PX + table, CACHE, payload=payload, offline=offline)
    if set(data["id"]) != set(selection):
        raise ValueError(f"{table} returned unexpected dimensions")
    observation = {}
    for coordinates, value, _ in cells(data, paavo=table == PAAVO):
        key = tuple(coordinates[dimension] for dimension in selection)
        observation[key] = value
    expected = set(product(*selection.values()))
    if set(observation) != expected:
        raise ValueError(f"{table} returned unexpected coordinates")
    return observation


def verified_atlas():
    manifest = (ATLAS / "manifest.json").read_bytes()
    if sha256(manifest).hexdigest() != ATLAS_SHA256:
        raise ValueError("Unexpected Atlas manifest digest")
    artifacts = {entry["url"]: entry for entry in json.loads(manifest)["artifacts"]}

    def load(relative_path):
        content = (ATLAS / relative_path).read_bytes()
        pin = artifacts[relative_path]
        if len(content) != pin["bytes"] or sha256(content).hexdigest() != pin["sha256"]:
            raise ValueError(f"Unexpected digest for {relative_path}")
        return json.loads(content)

    return load


def observations(data):
    return {
        tuple(coordinates[key] for key in data["id"]): value
        for coordinates, value, _ in cells(data)
    }


def build(offline):
    atlas = verified_atlas()
    fields = [
        {key: field[key] for key in ("source_field", "category", "labels", "unit", "statistical_year")}
        for field in atlas("codebook.json")["metrics"]
    ]
    paavo_fields = [field["source_field"] for field in fields]
    if len(set(paavo_fields)) != 104 or any(field["statistical_year"] != 2024 for field in fields):
        raise ValueError("Unexpected Paavo codebook edition")
    municipalities = {row["code"]: row["names"] for row in atlas("hierarchy.json")["municipalities"]}
    municipal_codes = [f"KU{code}" for code in sorted(municipalities)]
    current = query(PAAVO, {PAAVO_GEOGRAPHY: municipal_codes, "timeperiod_y": ["2024"],
                            "contentscode": paavo_fields}, offline)
    history = query(PAAVO, {PAAVO_GEOGRAPHY: municipal_codes, "timeperiod_y": list(map(str, HISTORY_YEARS)),
                            "contentscode": HISTORY_FIELDS}, offline)
    crime_metadata, _ = get_json(PX + CRIME, CACHE, offline=offline)
    crime_axis = next(variable for variable in crime_metadata["variables"] if variable["code"] == CRIME_GEOGRAPHY)
    crime_names = dict(zip(crime_axis["values"], crime_axis["valueTexts"]))

    def same_name(code, names):
        return names.get(code) in municipalities[code.removeprefix("KU")].values()

    crime_codes = [code for code in municipal_codes if same_name(code, crime_names)
                   and code[2:] not in CHANGED_SINCE_2023]
    crime = query(CRIME, {CRIME_GEOGRAPHY: crime_codes, "timeperiod_y": list(map(str, CRIME_YEARS)),
                         "rikokset_74_20211209": ["101T504X406"], "contentscode": ["rikokset_lkm"]}, offline)
    land = query(KEY_FIGURES, {"alue_23_20260101": municipal_codes, "timeperiod_y": ["2025"],
                              "contentscode": ["M489"]}, offline)
    price_data = atlas("native/prices_municipal-0.json")
    rent_data = atlas("native/rents-0.json")
    vital = observations(atlas("native/vital-0.json"))
    price_names = price_data["dimension"]["kunta_1_20150101"]["category"]["label"]
    rent_names = rent_data["dimension"]["alue_44_20260101"]["category"]["label"]
    prices = observations(price_data)
    rents = observations(rent_data)

    profiles = {}
    for code in sorted(municipalities):
        municipal_code = "KU" + code
        profile = {
            "statistics": [current[municipal_code, "2024", field] for field in paavo_fields],
            "history": [[history[municipal_code, str(year), field] for field in HISTORY_FIELDS]
                        for year in HISTORY_YEARS],
            "vital": [vital["2025", municipal_code, field]
                      for field in ("muutl-vaesto", "muutl-koknetmuutto")],
            "landAreaKm2": land[municipal_code, "2025", "M489"],
        }
        if municipal_code in crime_codes:
            profile["crime"] = [crime[municipal_code, str(year), "101T504X406", "rikokset_lkm"]
                                for year in CRIME_YEARS]
        if code not in CHANGED_SINCE_2015 and same_name(code, price_names):
            profile["housingPrices"] = [
                [prices[str(year), code, "0", "keskihinta_aritm_nw"],
                 prices[str(year), code, "0", "lkm_julk20" if year >= 2020 else "lkm_julk19"]]
                for year in PRICE_YEARS
            ]
        if same_name(code, rent_names):
            profile["rent"] = [rents[code, "SSS", "SSS", "2026Q3", field]
                               for field in ("asvu_keskineliovuokra", "asvu_keskineliovuokra_lkm")]
        profiles[code] = profile

    metadata = {
        "year": 2024, "vitalYear": 2025, "landAreaYear": 2025, "rentPeriod": "2026Q3",
        "fields": fields, "historyFields": HISTORY_FIELDS,
        "historyYears": HISTORY_YEARS, "crimeYears": CRIME_YEARS, "housingPriceYears": PRICE_YEARS,
    }
    separators = (",", ":")
    head = json.dumps(metadata, ensure_ascii=False, separators=separators)[:-1]
    rows = ",\n".join(f"{json.dumps(code)}:{json.dumps(profile, separators=separators)}"
                      for code, profile in profiles.items())
    return head + ',"profiles":{\n' + rows + "\n}}\n"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--offline", action="store_true", help="Read verified retained PxWeb responses.")
    parser.add_argument("--check", action="store_true", help="Check the committed snapshot without writing.")
    args = parser.parse_args()
    result = build(args.offline or args.check)
    if args.check:
        if OUTPUT.read_text(encoding="utf-8") != result:
            raise SystemExit("Municipal profile snapshot differs from verified inputs")
    else:
        OUTPUT.write_text(result, encoding="utf-8", newline="\n")
