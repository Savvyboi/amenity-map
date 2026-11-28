"""Strict source decoders, retaining native dimensions and privacy nulls."""
from __future__ import annotations

import io
import itertools
import math
import re
import zipfile
import xml.etree.ElementTree as ET

from pipeline.atlas_core import exact_code
from .analytics import finite


def number(value, paavo=False):
    if value is None or value in ('..', '...', '.', '…') or (paavo and value in (-1, '-1')):
        return None
    if not finite(value):
        raise ValueError(f'Unexpected source number: {value!r}')
    return value


def cells(dataset, paavo=False):
    """JSON-stat2 row-major expansion, supporting dense/sparse values/statuses."""
    ids, sizes = dataset['id'], dataset['size']
    if len(ids) != len(sizes) or len(set(ids)) != len(ids):
        raise ValueError('Invalid JSON-stat dimensions')
    axes = []
    for key, size in zip(ids, sizes):
        index = dataset['dimension'][key]['category']['index']
        if isinstance(index, dict) and set(index.values()) != set(range(size)):
            raise ValueError('Invalid JSON-stat axis positions')
        axis = index if isinstance(index, list) else sorted(index, key=index.get)
        if len(axis) != size:
            raise ValueError('Truncated JSON-stat axis')
        axes.append(axis)
    count = math.prod(sizes)
    if count > 120000:
        raise ValueError('JSON-stat response exceeds reviewed cell budget')
    values = dataset['value']
    if isinstance(values, list) and len(values) != count:
        raise ValueError('Truncated JSON-stat values')
    if isinstance(values, dict) and any(not str(k).isdigit() or int(k) >= count for k in values):
        raise ValueError('Invalid sparse JSON-stat index')
    statuses = dataset.get('status', {})
    for i, coordinates in enumerate(itertools.product(*axes)):
        value = values[i] if isinstance(values, list) else values.get(str(i))
        status = statuses[i] if isinstance(statuses, list) else statuses.get(str(i))
        # Status is carried verbatim. A non-null value with an unknown flag is
        # not silently thrown away; official notes describe each source flag.
        yield dict(zip(ids, coordinates)), number(value, paavo), status


def hierarchy(content):
    with zipfile.ZipFile(io.BytesIO(content)) as archive:
        strings = [''.join(node.itertext()) for node in ET.fromstring(archive.read('xl/sharedStrings.xml'))]
        xml = ET.fromstring(archive.read('xl/worksheets/sheet1.xml'))
        rows = []
        for row in xml.find('{*}sheetData'):
            values = {}
            for cell in row:
                value = cell.find('{*}v')
                if value is not None:
                    values[re.sub('[0-9]', '', cell.attrib['r'])] = strings[int(value.text)] if cell.attrib.get('t') == 's' else value.text
            rows.append(values)
    if rows[1].get('B') != 'Number of municipality' or rows[1].get('Q') != 'Code of sub-regional unit' or '2026' not in rows[0].get('A', ''):
        raise ValueError('Official 2026 hierarchy workbook schema changed')
    municipalities, subregions, regions = {}, {}, {}
    for row in rows[2:]:
        if not re.fullmatch('[0-9]{3}', row.get('B', '')):
            continue
        code = exact_code(row['B'], 3, 'municipality')
        sub = exact_code(row['Q'], 3, 'subregion')
        region = exact_code(row['E'], 2, 'region')
        if code in municipalities:
            raise ValueError('Duplicate municipality in official hierarchy')
        municipalities[code] = {'code': code, 'parent_code': sub, 'region_code': region,
                                'names': dict(zip(('fi', 'sv', 'en'), (row['A'].strip(), row['C'].strip(), row['D'].strip())))}
        node = {'code': sub, 'parent_code': region, 'names': dict(zip(('fi', 'sv', 'en'), (row['R'].strip(), row['S'].strip(), row['T'].strip())))}
        if sub in subregions and subregions[sub] != node:
            raise ValueError('Inconsistent official subregion parent')
        subregions[sub] = node
        regions[region] = {'code': region, 'parent_code': 'FI', 'names': dict(zip(('fi', 'sv', 'en'), (row['F'].strip(), row['G'].strip(), row['H'].strip())))}
    if len(municipalities) != 308 or len(regions) != 19:
        raise ValueError('Unexpected national hierarchy count')
    return {'boundary_year': 2026, 'municipalities': list(municipalities.values()),
            'subregions': list(subregions.values()), 'regions': list(regions.values())}
