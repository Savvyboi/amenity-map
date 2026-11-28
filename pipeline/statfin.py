"""Discover annual municipality codes; decode JSON-stat by its declared dimensions."""
import argparse
import itertools
import math
import re
from pathlib import Path
from .common import request_json, snapshot, utc_now, write_json

URL = "https://pxdata.stat.fi/PxWeb/api/v1/en/StatFin/vaerak/11ra.px"


def discover_query(metadata):
    variables = metadata["variables"]
    areas = [v for v in variables if any(re.fullmatch(r"KU\d{3}", x) for x in v["values"])]
    years = [v for v in variables if v.get("time") is True]
    contents = [v for v in variables if "vaerak-vaesto" in v["values"]]
    if len(variables) != 3 or any(len(v) != 1 for v in (areas, years, contents)):
        raise ValueError("Unsupported StatFin dimensions; inspect the retained metadata")
    area, year, content = areas[0], years[0], contents[0]
    if not all(re.fullmatch(r"\d{4}", value) for value in year["values"]):
        raise ValueError("Expected annual years")
    latest = max(year["values"], key=int)
    municipalities = [v for v in area["values"] if re.fullmatch(r"KU\d{3}", v)]
    boundary = re.search(r"(20\d{2})(\d{2})(\d{2})$", area["code"])
    if boundary is None:
        raise ValueError("Boundary vintage needs a reviewed metadata mapping")
    selections = {area["code"]: municipalities, year["code"]: [latest], content["code"]: ["vaerak-vaesto"]}
    query = {"query": [{"code": v["code"], "selection": {"filter": "item", "values": selections[v["code"]]}} for v in variables],
             "response": {"format": "json-stat2"}}
    return query, area["code"], latest, "-".join(boundary.groups())


def decode_population(data, area_code, year, expected_codes, count=100):
    ids, sizes = data["id"], data["size"]
    if len(set(ids)) != len(ids) or len(ids) != len(sizes) or area_code not in ids:
        raise ValueError("Invalid JSON-stat dimensions")
    axes = []
    for dimension, size in zip(ids, sizes):
        index = data["dimension"][dimension]["category"]["index"]
        if isinstance(index, dict):
            if sorted(index.values()) != list(range(size)):
                raise ValueError("Invalid JSON-stat category positions")
            ordered = sorted(index, key=index.get)
        else:
            ordered = index
        if len(ordered) != size:
            raise ValueError("Dimension size mismatch")
        if dimension != area_code and size != 1:
            raise ValueError("Expected one annual population metric")
        axes.append(ordered)
    if set(axes[ids.index(area_code)]) != set(expected_codes):
        raise ValueError("Incomplete or unexpected municipality cohort")
    values = data["value"]
    if isinstance(values, list) and len(values) != math.prod(sizes):
        raise ValueError("Truncated JSON-stat values")
    labels = data["dimension"][area_code]["category"]["label"]
    records = []
    for offset, coordinates in enumerate(itertools.product(*axes)):
        value = values[offset] if isinstance(values, list) else values.get(str(offset))
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or value < 0 or value != int(value):
            raise ValueError("Missing or invalid population; refusing to rank incomplete data")
        code = coordinates[ids.index(area_code)]
        records.append({"code": code[2:], "name": labels[code], "population": int(value), "population_reference_date": f"{year}-12-31"})
    if len(records) < count:
        raise ValueError("Not enough municipalities")
    return [dict(row, rank=rank + 1) for rank, row in enumerate(sorted(records, key=lambda r: (-r["population"], r["code"]))[:count])]


def acquire(output):
    output = Path(output)
    if (output / "statfin-metadata.json").exists():
        raise ValueError("Use a fresh snapshot directory; retained source evidence is immutable")
    metadata = request_json(URL)
    write_json(output / "statfin-metadata.json", metadata)
    query, area_code, year, boundary = discover_query(metadata)
    write_json(output / "statfin-query.json", query)
    data = request_json(URL, query)
    write_json(output / "statfin-response.json", data)
    codes = next(q["selection"]["values"] for q in query["query"] if q["code"] == area_code)
    cohort = decode_population(data, area_code, year, codes)
    provenance = snapshot("statfin", URL, [output / "statfin-metadata.json", output / "statfin-query.json", output / "statfin-response.json"], len(codes), "all municipalities; latest annual population")
    write_json(output / "top-100.json", {"schema_version": 1, "boundary_reference_date": boundary, "source": provenance, "municipalities": cohort})
    return cohort


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", default="data/discovery")
    directory = Path(parser.parse_args().output) / "runs" / utc_now().replace(":", "-")
    rows = acquire(directory)
    print(f"Selected {len(rows)} municipalities; population date {rows[0]['population_reference_date']}")
