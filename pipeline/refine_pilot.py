"""Refresh display labels and raster styling without recalculating analytical scores."""
import json
from pathlib import Path
from shapely import Point
from shapely.geometry import shape
from shapely.ops import transform, unary_union
from .acquire_osm import acquire_labels
from .common import sha256
from .export import export_release
from .osm_geo import PROJECT, GEOGRAPHIC
from .surface import make_surfaces


def build():
    root = Path('public/data/walking-pilot')
    pointer = json.loads((root / 'current.json').read_text())
    manifest_path = root / pointer['manifest_url']; base = manifest_path.parent
    manifest = json.loads(manifest_path.read_text(encoding='utf-8'))
    def file(key):
        path = base / manifest['artifacts'][key]['url']
        if sha256(path) != manifest['artifacts'][key]['sha256']: raise ValueError('Cannot refine inconsistent artifacts')
        return path
    def read(key): return json.loads(file(key).read_text(encoding='utf-8'))
    cells = read('cells'); context = read('context'); details = {}
    for key in manifest['artifacts']:
        if key.startswith('detail_block_'): details.update(read(key))
    raw_labels, label_source = acquire_labels(json.loads(Path('config/pilot.json').read_text()))
    region = unary_union([shape(f['geometry']) for f in context['features'] if f['properties'].get('kind') == 'boundary'])
    display_land = unary_union([shape(f['geometry']) for f in context['features'] if f['properties'].get('kind') == 'land']).intersection(region)
    labels = [e for e in raw_labels['elements'] if e.get('tags', {}).get('name') and region.buffer(.01).covers(Point(e['lon'], e['lat']))]
    projected_labels = [(Point(PROJECT.transform(e['lon'], e['lat'])), e) for e in labels]
    values = {}
    for feature in cells['features']:
        p = feature['properties']; detail = details[p['cell_id']]
        point = Point(PROJECT.transform(*detail['sampling']['representative_coordinates']))
        nearest, label = min(projected_labels, key=lambda pair: pair[0].distance(point))
        name = label['tags']['name'] if nearest.distance(point) <= 1500 else None
        p['nearby_name'] = name; detail['nearby_name'] = name
        for result in detail['categories'].values(): result['count_is_lower_bound'] = True
        _, _, x, y, _ = p['cell_id'].split(':')
        values[(int(x)//250, int(y)//250)] = {'access':p['score'], **{g:s*100 for g,s in p['category_scores'].items()}}
    context['features'] = [f for f in context['features'] if f['properties'].get('kind') != 'label']
    for e in labels:
        context['features'].append({'type':'Feature','geometry':{'type':'Point','coordinates':[e['lon'],e['lat']]},'properties':{'kind':'label','names':{locale:e['tags'].get('name:'+locale) or e['tags']['name'] for locale in ('fi','sv','en')}}})
    print(f'Rendering display surfaces with {len(labels)} neighbourhood labels…', flush=True)
    coordinates, images = make_surfaces(values, transform(PROJECT.transform, display_land))
    extra = {key:(desc['url'], file(key).read_bytes() if key.startswith('surface_') else read(key)) for key, desc in manifest['artifacts'].items() if key not in ('municipalities','places','cells','details','context')}
    for key in extra:
        if key.startswith('detail_block_'): extra[key] = (extra[key][0], {identity:details[identity] for identity in extra[key][1]})
    for group, image in images.items(): extra['surface_'+group] = ('surface-'+group+'.png', image)
    oases = extra['oases'][1]
    for feature in oases['features']: feature['properties']['name'] = details[feature['properties']['cell_id']]['nearby_name'] or 'Candidate oasis'
    report = extra['quality_report'][1]; report['neighbourhood_label_count'] = len(labels); report['detail_count_semantics'] = 'within_15_min is a lower bound from retained top-K places; oasis physical-place count is evaluated separately'
    metadata = {key:manifest[key] for key in ('pilot_codes','source_date','grid_m','focus_bounds')}; metadata['surface_coordinates'] = coordinates
    sources = [s for s in manifest['sources'] if s['provider'] != label_source['provider']] + [label_source]
    release = export_release(root, 'turku-raisio-v4', 'walking_pilot', read('municipalities'), read('places'), cells, read('details'), context, sources, manifest['limitations'], extra_files=extra, metadata=metadata, attribution=manifest['attribution'], model_id=manifest['model_id'])
    print(f'Updated labels and surfaces: {release}')


if __name__ == '__main__': build()
