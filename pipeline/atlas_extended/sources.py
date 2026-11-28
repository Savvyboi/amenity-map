"""Retained upstream discovery; every successful request has a content receipt."""
from __future__ import annotations

import json
from pathlib import Path
import time

from pipeline.atlas_core import cached_request, read_retained, write_json

CACHE = "data/platform-cache/atlas-extended"
PX = "https://pxdata.stat.fi/PxWeb/api/v1/en/"
_last_request = 0.0


def request(url, cache=CACHE, *, payload=None, offline=False):
    global _last_request
    # At most one request every 2 seconds; well below the observed PxWeb limit.
    if not offline:
        time.sleep(max(0, 2 - (time.monotonic() - _last_request)))
    body, receipt = cached_request(url, cache, payload=payload, offline=offline)
    _last_request = time.monotonic()
    return body, receipt


def get_json(url, cache=CACHE, *, payload=None, offline=False):
    body, receipt = request(url, cache, payload=payload, offline=offline)
    return json.loads(body), receipt


def retained(receipt, cache=CACHE):
    return json.loads(read_retained(receipt, cache))


def discover(cache=CACHE, offline=False):
    receipts = {}
    urls = {
        "config": PX + "StatFin/?config",
        "statfin": PX + "StatFin/",
        "paavo": PX + "Postinumeroalueittainen_avoin_tieto/",
        "housing": PX + "StatFin/ashi/",
        "rents": PX + "StatFin/asvu/",
        "hierarchy_page": "https://stat.fi/en/luokitukset/tupa",
    }
    result = {}
    for key, url in urls.items():
        body, receipts[key] = request(url, cache, offline=offline)
        if key != "hierarchy_page":
            result[key] = json.loads(body)
    write_json(Path(cache) / "discovery.json", {"receipts": receipts})
    return result
