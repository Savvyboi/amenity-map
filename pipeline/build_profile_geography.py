"""Build profile geography indicators offline from retained source snapshots.

Run with `python -m pipeline.build_profile_geography`.
"""
from __future__ import annotations

from collections import Counter
import json

from shapely import STRtree, Point

from .atlas_core import read_retained
from .environment_enrichment.atlas import RAW_PAAVO, boundary_rows, point_counts
from .environment_enrichment.sources import CACHE, retained
from .environment_enrichment.spatial import european_night
from .livability_core.sources import ROOT, read
from .service_enrichment.release import CONFIG
from .service_enrichment.sources import load_sources, school_records


def school_counts(boundaries, schools):
    codes = sorted(boundaries)
    tree = STRtree([boundaries[code] for code in codes])
    counts = Counter()
    for school in schools:
        hits = tree.query(Point(school['xy']), predicate='within')
        if len(hits) == 1:
            counts[codes[hits[0]]] += 1
    return {code: counts[code] for code in codes}


def main():
    acquisition = read(CACHE / 'atlas.json')
    municipal_pin = acquisition['geometry']['municipal_2026']['geometry']
    postal_pin = read(RAW_PAAVO / 'acquisition.json')['receipts']['geometries']
    municipal = boundary_rows(json.loads(retained(municipal_pin, CACHE)), 'kunta', 2026)
    postal = boundary_rows(json.loads(read_retained(postal_pin, RAW_PAAVO)), 'posti_alue', 2026)
    if len(municipal) != 308 or len(postal) != 3018:
        raise ValueError('Unexpected 2026 Statistics Finland boundary coverage')

    config = read(CONFIG)
    school_path, school_pin = load_sources(config, names=['schools'])['schools']
    schools, school_audit = school_records(school_path, config)
    # The complete national registry is used here. The routing catalog only keeps used destinations.
    municipal_schools = school_counts(municipal, schools)
    postal_schools = school_counts(postal, schools)

    municipal_codes = sorted(municipal)
    service_pins = acquisition['services']['points']
    service_pages = (json.loads(retained(pin, CACHE)) for pin in service_pins)
    municipal_sites, site_audit = point_counts(service_pages, [municipal[code] for code in municipal_codes], municipal_codes)
    # The retained Paavo response has geometry but no surface-area attribute.
    postal_area = {code: round(geometry.area / 1_000_000, 6) for code, geometry in postal.items()}
    if any(area <= 0 for area in postal_area.values()):
        raise ValueError('Unexpected zero Paavo postal boundary area')

    night, night_pin, _ = european_night()
    municipal_noise = {}
    for code, geometry in municipal.items():
        overlap, _, _ = night.observation(geometry, geometry.representative_point())
        if overlap is not None:
            municipal_noise[code] = overlap

    data = {
        'geometry_year': 2026,
        'school_register_year': config['schools_year'],
        'input_sha256': {
            'municipality_boundaries': municipal_pin['sha256'],
            'postal_boundaries': postal_pin['sha256'],
            'lipas_point_pages': [pin['sha256'] for pin in service_pins],
            'school_register': school_pin['sha256'],
            'eu_night_noise_2022': night_pin['sha256'],
        },
        'municipal_night_noise_pct': municipal_noise,
        'municipal_lipas_point_sites_reported': {code: municipal_sites[code] for code in municipal_codes},
        'municipal_registry_school_count': municipal_schools,
        'postal_boundary_area_km2': postal_area,
        'postal_registry_school_count': postal_schools,
    }
    out = ROOT / 'src/platform/profile-geography.json'
    out.write_bytes((json.dumps(data, sort_keys=True, separators=(',', ':')) + '\n').encode())
    print(f'{len(municipal_noise)} municipalities with modeled noise overlap; '
          f'{school_audit["eligible_located"]} located school records, '
          f'{sum(municipal_schools.values())} joined to municipalities, '
          f'{sum(postal_schools.values())} joined to postal areas; '
          f'{site_audit["joined_rows"]} LIPAS point rows joined to municipalities')


if __name__ == '__main__':
    main()
