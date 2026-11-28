"""Resumable, validated bulk acquisition. Never substitutes a failed fetch with empty data."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import time
import uuid
import urllib.request
from .common import utc_now, write_json

SOURCES = {
    "finland": "https://download.geofabrik.de/europe/finland-261118.osm.pbf",
    "land": "https://osmdata.openstreetmap.de/download/land-polygons-split-4326.zip",
}


def file_hash(path, algorithm="sha256"):
    digest = hashlib.new(algorithm)
    with Path(path).open("rb") as stream:
        for block in iter(lambda: stream.read(4 * 1024 * 1024), b""): digest.update(block)
    return digest.hexdigest()


def atomic_json(path, value):
    path = Path(path)
    temporary = path.with_suffix(path.suffix + ".tmp-" + uuid.uuid4().hex)
    write_json(temporary, value)
    temporary.replace(path)


def immutable_json(path, value):
    """Publish a complete new file atomically; never open a published file for writing."""
    path = Path(path)
    def check_existing():
        if json.loads(path.read_text(encoding="utf-8")) != value:
            raise ValueError("Immutable catalog changed")
    if path.exists():
        check_existing()
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".tmp-" + uuid.uuid4().hex)
    try:
        with temporary.open("w", encoding="utf-8", newline="\n") as stream:
            json.dump(value, stream, ensure_ascii=False, separators=(",", ":"))
            stream.write("\n")
            stream.flush()
            os.fsync(stream.fileno())
        try:
            os.link(temporary, path)
        except FileExistsError:
            check_existing()
    finally:
        temporary.unlink(missing_ok=True)


def acquire(name, url=None):
    url = url or SOURCES[name]
    root = Path("data/raw/bulk") / name
    root.mkdir(parents=True, exist_ok=True)
    checkpoint = root / "acquisition.json"
    previous = json.loads(checkpoint.read_text()) if checkpoint.exists() else {}
    if previous.get("state") == "complete" and previous.get("url") == url:
        path = root / previous["file"]
        if path.stat().st_size != previous["bytes"] or file_hash(path) != previous["sha256"]:
            raise ValueError("Retained bulk source failed integrity validation")
        return path, previous
    started = time.monotonic()
    headers = {"User-Agent": "FinnishAmenityMap/0.3 (reproducible local bulk build)"}
    with urllib.request.urlopen(urllib.request.Request(url, headers=headers, method="HEAD"), timeout=60) as response:
        metadata = dict(response.headers)
    size = int(metadata["Content-Length"])
    validator = metadata.get("ETag") or metadata.get("Last-Modified")
    if not validator or size <= 0: raise ValueError("Bulk source needs a stable validator and length")
    partial = root / "download.part"
    offset = partial.stat().st_size if partial.exists() else 0
    if previous.get("validator") != validator or previous.get("url") != url or offset > size:
        offset = 0
    if shutil.disk_usage(root).free < size - offset + 2_000_000_000:
        raise RuntimeError("Insufficient free disk for bulk source plus processing reserve")
    state = {"url": url, "state": "downloading", "bytes_expected": size, "validator": validator,
             "last_modified": metadata.get("Last-Modified"), "started_at": previous.get("started_at", utc_now()), "downloaded_bytes": offset}
    atomic_json(checkpoint, state)
    if offset: headers.update({"Range": f"bytes={offset}-", "If-Range": validator})
    try:
        # A crash after the last byte must resume validation, not request bytes=size- (416).
        if offset < size:
            with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=60) as response:
                if offset and (response.status != 206 or not response.headers.get("Content-Range", "").startswith(f"bytes {offset}-")):
                    raise ValueError("Server did not honour validated resume range; partial retained")
                actual_validator = response.headers.get("ETag") or response.headers.get("Last-Modified")
                if actual_validator != validator: raise ValueError("Bulk source changed between HEAD and GET")
                with partial.open("ab" if offset else "wb") as stream:
                    last_report = time.monotonic()
                    for block in iter(lambda: response.read(4 * 1024 * 1024), b""):
                        stream.write(block)
                        offset += len(block)
                        if offset > size: raise ValueError("Bulk source exceeds declared size")
                        if time.monotonic() - last_report > 10:
                            state["downloaded_bytes"] = offset; atomic_json(checkpoint, state)
                            print(f"{name}: {offset / 1e6:.0f}/{size / 1e6:.0f} MB", flush=True)
                            last_report = time.monotonic()
        if offset != size: raise ValueError("Truncated bulk source; resume retained partial")
        md5 = None
        if url.endswith(".osm.pbf"):
            with urllib.request.urlopen(url + ".md5", timeout=60) as response: md5 = response.read().decode().split()[0]
            if file_hash(partial, "md5") != md5: raise ValueError("Provider MD5 mismatch")
        digest = file_hash(partial)
        filename = digest[:20] + (".osm.pbf" if url.endswith(".osm.pbf") else ".zip")
        path = root / filename
        partial.replace(path)
        state.update({"state": "complete", "file": filename, "sha256": digest, "md5": md5, "bytes": size,
                      "downloaded_bytes": size, "fetched_at": utc_now(), "wall_time_s": round(time.monotonic() - started, 2)})
        if filename.endswith(".osm.pbf"):
            import osmium
            with osmium.io.Reader(str(path)) as reader:
                header = reader.header()
                state["source_updated_at"] = header.get("osmosis_replication_timestamp")
                state["generator"] = header.get("generator")
            if not state["source_updated_at"]: raise ValueError("PBF lacks a replication date")
        atomic_json(checkpoint, state)
        print(f"{name}: complete {size:,} bytes, sha256={digest}", flush=True)
        return path, state
    except Exception as error:
        state.update({"state": "incomplete", "downloaded_bytes": offset, "error": str(error), "failed_at": utc_now()})
        atomic_json(checkpoint, state)
        raise


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("source", choices=SOURCES)
    args = parser.parse_args()
    acquire(args.source)
