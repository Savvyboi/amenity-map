"""Fetch only discovered tables, validating dimensions before submitting queries."""
from __future__ import annotations

import json
from pathlib import Path

from pipeline.atlas_core import METRIC_COLUMNS, utc_now, write_json
from .sources import CACHE, PX, discover, get_json, request, retained

PAAVO = "Postinumeroalueittainen_avoin_tieto/2026/12f7_ja2026.px"
TABLES = {"paavo": PAAVO, "prices_postal": "StatFin/ashi/13mu.px",
          "prices_municipal": "StatFin/ashi/13mx.px", "rents": "StatFin/asvu/15fa.px",
          "vital": "StatFin/muutl/11ae.px"}
HIERARCHY = "https://media.stat.fi/A7H6ohk0S8qafyCM4bfDaz/cmn7k0vimr9sh07w3qqzb10ow"


def query(meta, selections, max_cells=120000):
    variables = meta["variables"]
    if set(selections) != {v["code"] for v in variables}:
        raise ValueError("Query must specify every discovered dimension exactly once")
    count = 1
    rows = []
    for v in variables:
        values = selections[v["code"]]
        if not values or len(set(values)) != len(values) or not set(values) <= set(v["values"]):
            raise ValueError(f"Unknown/duplicate query values in {v['code']}")
        count *= len(values)
        rows.append({"code": v["code"], "selection": {"filter": "item", "values": values}})
    if count > max_cells:
        raise ValueError("Query exceeds official server maxCells")
    return {"query": rows, "response": {"format": "json-stat2"}}


def chunks(values, size):
    return [values[i:i + size] for i in range(0, len(values), size)]


def acquire(cache=CACHE, offline=False):
    discover(cache, offline)
    discovery = json.loads((Path(cache) / "discovery.json").read_bytes())
    config = retained(discovery["receipts"]["config"], cache)
    if config["maxCells"] < 120000 or config["maxCalls"] / config["timeWindow"] < 0.5:
        raise ValueError("Official limits changed; review chunking/rate policy")
    catalogues = {}
    for path in ["Postinumeroalueittainen_avoin_tieto/2026/", "StatFin/ashi/", "StatFin/asvu/", "StatFin/muutl/"]:
        catalogues[path], _ = get_json(PX + path, cache, offline=offline)
    result = {"schema_version": 1, "fetched_at": utc_now(), "discovery": discovery, "tables": {}}
    for name, path in TABLES.items():
        directory, table_id = path.rsplit("/", 1)
        if table_id not in {row["id"] for row in catalogues[directory + "/"]} or not table_id.endswith(".px"):
            raise ValueError("Reviewed .px table absent from official catalogue")
        meta, receipt = get_json(PX + path, cache, offline=offline)
        entry = {"path": path, "metadata": {"en": receipt}, "responses": []}
        for locale in ["fi", "sv"]:
            other, rec = get_json(PX.replace('/en/', f'/{locale}/') + path, cache, offline=offline)
            if [(v['code'], v['values']) for v in meta['variables']] != [(v['code'], v['values']) for v in other['variables']]:
                raise ValueError("Translated source metadata has different dimensions")
            entry["metadata"][locale] = rec
        dimensions = {v['code']: v['values'] for v in meta['variables']}
        selections = []
        if name == "paavo":
            if set(dimensions) != {"postinumeroalue_4_20260101", "timeperiod_y", "contentscode"}:
                raise ValueError("Paavo boundary vintage changed")
            codes = dimensions['postinumeroalue_4_20260101']
            fields = [v for v in dimensions['contentscode'] if v not in ('euref_x', 'euref_y', 'pinta_ala')]
            for field_chunk in chunks(fields, 30):
                selections.append({"postinumeroalue_4_20260101": codes, "timeperiod_y": ["2024"], "contentscode": field_chunk})
            # Current values above plus all 14 earlier years of the baseline metrics.
            for area_chunk in chunks(codes, 700):
                selections.append({"postinumeroalue_4_20260101": area_chunk,
                                   "timeperiod_y": [str(y) for y in range(2010, 2024)], "contentscode": METRIC_COLUMNS})
        elif name == "prices_postal":
            for years in chunks(dimensions['timeperiod_y'], 7):
                selections.append({**dimensions, "timeperiod_y": years})
        elif name == "prices_municipal":
            selections.append(dimensions)
        elif name == "rents":
            selections.append({**dimensions, "rahoitus_2_20260101": ["SSS"], "huoneluku_5_20260101": ["SSS"],
                               "contentscode": ["asvu_keskineliovuokra", "asvu_keskineliovuokra_lkm"]})
        elif name == "vital":
            selections.append({**dimensions, "timeperiod_y": [str(y) for y in range(2010, 2026)],
                               "contentscode": ["muutl-vm01", "muutl-vm11", "muutl-vm43_netto", "muutl-vm4142", "muutl-koknetmuutto", "muutl-kokmuutos", "muutl-vaesto"]})
        for selection in selections:
            data, rec = get_json(PX + path, cache, offline=offline, payload=query(meta, selection, config['maxCells']))
            if data.get("class") != "dataset" or set(data['id']) != set(dimensions):
                raise ValueError("Unexpected JSON-stat response dimensions")
            entry['responses'].append(rec)
            print(f"{name}: retained {rec['bytes']} bytes", flush=True)
        result['tables'][name] = entry
    page = retained_text(discovery['receipts']['hierarchy_page'], cache)
    if HIERARCHY not in page:
        raise ValueError("Official hierarchy workbook link changed")
    _, result['hierarchy'] = request(HIERARCHY, cache, offline=offline)
    # The build timestamp comes from retained receipts, so offline output is repeatable.
    result['fetched_at'] = max(rec['fetched_at'] for table in result['tables'].values() for rec in table['responses'])
    write_json(Path(cache) / 'acquisition.json', result)
    return result


def retained_text(receipt, cache):
    from pipeline.atlas_core import read_retained
    return read_retained(receipt, cache).decode('utf-8')


if __name__ == '__main__':
    acquire()
