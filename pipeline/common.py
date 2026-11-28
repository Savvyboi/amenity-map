"""Small source-client primitives with bounded retries and retained evidence."""
import hashlib
import json
import random
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path


def utc_now():
    return datetime.now(timezone.utc).isoformat()


def write_json(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def sha256(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def request_bytes(url, payload=None, attempts=3):
    data = None if payload is None else json.dumps(payload).encode()
    for attempt in range(attempts):
        request = urllib.request.Request(url, data=data, headers={
            "User-Agent": "FinnishAmenityMap/0.1 (development source acquisition)",
            "Accept": "application/json", "Content-Type": "application/json",
        })
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                return response.read()
        except (urllib.error.URLError, TimeoutError) as error:
            if isinstance(error, urllib.error.HTTPError) and error.code not in (429, 500, 502, 503, 504):
                raise
            if attempt == attempts - 1:
                raise
            delay = 2 ** attempt + random.random()
            if isinstance(error, urllib.error.HTTPError) and error.headers.get("Retry-After"):
                retry = error.headers["Retry-After"]
                try:
                    delay = float(retry)
                except ValueError:
                    delay = max(0, (parsedate_to_datetime(retry) - datetime.now(timezone.utc)).total_seconds())
                if delay > 60:
                    raise RuntimeError("Provider requests a longer wait; resume acquisition later") from error
            time.sleep(max(0, delay))


def request_json(url, payload=None, attempts=3):
    result = json.loads(request_bytes(url, payload, attempts))
    if not isinstance(result, dict) or result.get("error") or result.get("errors"):
        raise ValueError("Provider returned an error or unsupported JSON root")
    return result


def snapshot(provider, url, paths, count, scope, licence="CC-BY-4.0"):
    hashes = {Path(p).name: sha256(p) for p in paths}
    digest = hashlib.sha256(json.dumps(hashes, sort_keys=True).encode()).hexdigest()
    return {"id": f"{provider}-{digest[:16]}", "provider": provider, "url": url,
            "fetched_at": utc_now(), "licence": licence, "state": "complete",
            "scope": scope, "record_count": count, "files": hashes}
