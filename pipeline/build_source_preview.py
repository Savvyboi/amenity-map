"""Acquire a real cohort and pilot libraries; withhold all accessibility claims."""
import json
from pathlib import Path
from .common import request_json, sha256, snapshot, utc_now, write_json
from .boundaries import acquire as acquire_boundaries
from .export import export_release
from .libraries import acquire as acquire_libraries
from .statfin import URL, acquire as acquire_population, discover_query


def build():
    directory = Path("data/discovery/runs") / utc_now().replace(":", "-")
    cohort = acquire_population(directory)
    population_snapshot = json.loads((directory / "top-100.json").read_text(encoding="utf-8"))
    names = {row["code"]: {"en": row["name"]} for row in cohort}
    for locale in ("fi", "sv"):
        metadata = request_json(URL.replace("/en/", f"/{locale}/"))
        write_json(directory / f"statfin-metadata-{locale}.json", metadata)
        _, area_code, year, boundary = discover_query(metadata)
        if f"{year}-12-31" != cohort[0]["population_reference_date"] or boundary != population_snapshot["boundary_reference_date"]:
            raise ValueError("Locale metadata vintages disagree")
        area = next(v for v in metadata["variables"] if v["code"] == area_code)
        labels = dict(zip(area["values"], area["valueTexts"]))
        for row in cohort:
            names[row["code"]][locale] = labels["KU" + row["code"]]
    population_snapshot["source"] = snapshot("statfin", URL, [directory / filename for filename in ("statfin-metadata.json", "statfin-query.json", "statfin-response.json", "statfin-metadata-fi.json", "statfin-metadata-sv.json")], population_snapshot["source"]["record_count"], "all municipalities; latest annual population; FI/SV/EN metadata")
    places, library_snapshot = acquire_libraries(directory / "libraries")
    context, bounds, boundary_snapshot = acquire_boundaries(directory / "boundaries", population_snapshot["boundary_reference_date"][:4], {r["code"] for r in cohort})
    for row in cohort:
        row["names"] = names[row["code"]]
        row["boundary_reference_date"] = population_snapshot["boundary_reference_date"]
        listed = [p["coordinates"] for p in places if p["municipality_code"] == row["code"]]
        row["bounds"] = bounds[row["code"]]
        row["coverage"] = "source_preview" if listed else "not_loaded"
        del row["name"]
    population_snapshot["municipalities"] = cohort
    write_json(directory / "top-100.json", population_snapshot)
    sources = [population_snapshot["source"], library_snapshot, boundary_snapshot]
    release_id = "sources-" + sha256(directory / "top-100.json")[:12]
    empty = {"type": "FeatureCollection", "features": []}
    release = export_release("public/data/source-preview", release_id, "source_preview", cohort, places, empty, {}, context, sources,
        ["Access scores withheld: walking network and complete amenity inputs are not yet available.", "Only source-listed library locations in five pilot municipalities are displayed. These are not all community amenities.", "Listed location is not confirmation of current operation, public access, opening hours or service capacity.", "Official 1:1,000,000 boundaries are for display only; analysis geometry and population grids are not loaded."])
    write_json("data/discovery/current.json", {"snapshot_directory": directory.as_posix(), "preview_manifest": (release / "manifest.json").as_posix()})
    print(f"Built real source preview: {len(cohort)} municipalities, {len(places)} pilot libraries, {release}")


if __name__ == "__main__":
    build()
