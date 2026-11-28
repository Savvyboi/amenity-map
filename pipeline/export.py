"""Development artifact writer. No production pointer or remote writes."""
from pathlib import Path
import hashlib
import json
from .common import sha256, write_json


def export_release(root, release_id, kind, municipalities, places, cells, details, context, sources, limitations, *, extra_files=None, metadata=None, attribution=None, model_id=None):
    extra_files = extra_files or {}
    metadata = metadata or {}
    payload = [kind, municipalities, places, cells, details, context, sources, limitations, metadata, {k: hashlib.sha256(v).hexdigest() if isinstance(v, bytes) else v for k, (_, v) in extra_files.items()}, attribution, model_id]
    digest = hashlib.sha256(json.dumps(payload, sort_keys=True, ensure_ascii=False).encode()).hexdigest()
    release_id = release_id + "-" + digest[:12]
    release = Path(root) / "releases" / release_id
    def immutable_json(path, value):
        if path.exists():
            if json.loads(path.read_text(encoding="utf-8")) != value:
                raise ValueError("Refusing to overwrite an immutable release")
        else:
            if kind == "walking_pilot":
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
            else: write_json(path, value)
    files = {"municipalities": ("municipalities.json", municipalities), "places": ("places.json", places),
             "cells": ("cells.geojson", cells), "details": ("details.json", details), "context": ("context.geojson", context)}
    if kind == 'walking_pilot':
        shards = {}
        for key in ('places', 'cells', 'context'):
            filename, value = files[key]
            if len(json.dumps(value, ensure_ascii=False, separators=(',', ':')).encode()) < 4_500_000: continue
            rows = value if key == 'places' else value['features']
            chunks, chunk, size = [], [], 0
            for row in rows:
                row_size = len(json.dumps(row, ensure_ascii=False, separators=(',', ':')).encode()) + 1
                if row_size > 4_400_000: raise ValueError(f'{key} has an unsharded feature exceeding budget')
                if chunk and size + row_size > 4_400_000:
                    chunks.append(chunk); chunk, size = [], 0
                chunk.append(row); size += row_size
            if chunk: chunks.append(chunk)
            shards[key] = []
            for index, chunk in enumerate(chunks):
                name = f'{key}_shard_{index}'
                shards[key].append(name)
                files[name] = (f'{key}/{index}.json', chunk if key == 'places' else {'type':'FeatureCollection','features':chunk})
            files[key] = (filename, [] if key == 'places' else {'type':'FeatureCollection','features':[]})
        if shards: metadata = {**metadata, 'collection_shards': shards}
    artifacts = {}
    for name, (filename, data) in files.items():
        path = release / filename
        immutable_json(path, data)
        artifacts[name] = {"url": filename, "sha256": sha256(path), "bytes": path.stat().st_size}
        if artifacts[name]['bytes'] > 5_000_000: raise ValueError(f"{name} exceeds the development artifact budget; shard before changing the pointer")
    for name, (filename, value) in extra_files.items():
        path = release / filename
        if isinstance(value, bytes):
            path.parent.mkdir(parents=True, exist_ok=True)
            if path.exists() and path.read_bytes() != value: raise ValueError("Immutable binary artifact changed")
            if not path.exists(): path.write_bytes(value)
        else: immutable_json(path, value)
        artifacts[name] = {"url": filename, "sha256": sha256(path), "bytes": path.stat().st_size}
        if artifacts[name]['bytes'] > 5_000_000: raise ValueError(f"{name} exceeds the development artifact budget; shard before changing the pointer")
    immutable_json(release / "manifest.json", {"schema_version": 1, "release_id": release_id, "kind": kind,
        "publication_state": "development", "model_id": model_id or ("fi-amenity-access-v0.1" if kind == "fixture" else None),
        "artifacts": artifacts, "sources": sources, "limitations": limitations,
        **metadata,
        "attribution": attribution if attribution is not None else [{"label": "Synthetic test data", "url": None, "licence": "CC0-1.0"}] if kind == "fixture" else [
            {"label": "Statistics Finland", "url": "https://stat.fi/en/about-us/get-to-know-statistics-finland/legislation/terms-of-use", "licence": "CC-BY-4.0"},
            {"label": "Kirjastot.fi", "url": "https://api.kirjastot.fi/v3-doc.html", "licence": "CC-BY-4.0"}]})
    # These are development preview pointers only; production promotion is a separate future command.
    temporary = Path(root) / "current.json.tmp"
    write_json(temporary, {"schema_version": 1, "manifest_url": f"releases/{release_id}/manifest.json"})
    temporary.replace(Path(root) / "current.json")
    return release
