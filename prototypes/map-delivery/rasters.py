"""Measure baked raster bytes and verify every visible pixel across the cohort."""
import hashlib
import io
import json
from pathlib import Path
from PIL import Image, __version__, features

ROOT = Path("artifacts/map-delivery-prototypes")
INVENTORY = Path("artifacts/production-data/production-171c43dfe44d4f06908f134f/inventory.json")


def digest(data):
    return hashlib.sha256(data).hexdigest()


def optimize(source):
    with Image.open(io.BytesIO(source)) as raw:
        rgba = raw.convert("RGBA")
    alpha = rgba.getchannel("A")
    mask = alpha.point(lambda value: 255 if value == 0 else 0)
    visible = rgba.copy()
    visible.paste((0, 0, 0, 0), mask=mask)
    file = io.BytesIO()
    visible.save(file, format="WEBP", lossless=True, method=3, exact=True)
    webp = file.getvalue()
    with Image.open(io.BytesIO(webp)) as decoded:
        if decoded.convert("RGBA").tobytes() != visible.tobytes():
            raise ValueError("WebP changed a visible pixel")
    return rgba.size, webp


def main():
    objects = json.loads(INVENTORY.read_bytes())["objects"]
    rasters = [
        row for row in objects
        if "amenity" in row["groups"] and Path(row["key"]).name.startswith("surface-")
    ]
    samples = {"091": "helsinki", "853-680": "turku-raisio", "599": "pedersore"}
    results = {}
    ROOT.mkdir(parents=True, exist_ok=True)
    for row in rasters:
        key = row["key"]
        png = (Path("public") / key).read_bytes()
        if len(png) != row["stored"]["bytes"] or digest(png) != row["stored"]["sha256"]:
            raise ValueError(key)
        size, webp = optimize(png)
        chosen = webp if len(webp) < len(png) else png
        extension = "webp" if chosen is webp else "png"
        results[key] = {
            "source": len(png), "stored": len(chosen), "webp_bytes": len(webp),
            "sha256": digest(chosen), "extension": extension, "dimensions": size,
        }
        region = key.split("/")[3]
        if region in samples:
            path = ROOT / "samples" / samples[region] / (Path(key).stem + "." + extension)
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(chosen)
    totals = {
        "pillow": __version__, "webp_version": features.version("webp"),
        "validated_visible_rasters": len(results),
        "png_bytes": sum(row["source"] for row in results.values()),
        "smallest_bytes": sum(row["stored"] for row in results.values()),
        "webp_selected": sum(row["extension"] == "webp" for row in results.values()),
        "objects": results,
    }
    (ROOT / "raster-benchmark.json").write_text(json.dumps(totals, indent=2) + "\n", encoding="utf-8")
    print({key: value for key, value in totals.items() if key != "objects"})


if __name__ == "__main__":
    main()
