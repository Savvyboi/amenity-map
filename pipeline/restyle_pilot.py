"""Restyle existing analytical results. No downloads, routing or score changes."""
import json
from pathlib import Path
from shapely.geometry import shape
from shapely.ops import transform, unary_union
from .common import sha256, write_json
from .export import export_release
from .osm_geo import PROJECT
from .surface import make_surfaces, THEME


def build():
    root = Path('public/data/walking-pilot')
    pointer = json.loads((root / 'current.json').read_text())
    manifest_path = root / pointer['manifest_url']; base = manifest_path.parent
    manifest = json.loads(manifest_path.read_text(encoding='utf-8'))
    def file(key):
        path = base / manifest['artifacts'][key]['url']
        if sha256(path) != manifest['artifacts'][key]['sha256']: raise ValueError('Cannot restyle inconsistent artifacts')
        return path
    def read(key): return json.loads(file(key).read_text(encoding='utf-8'))
    cells, context = read('cells'), read('context')
    region = unary_union([shape(f['geometry']) for f in context['features'] if f['properties'].get('kind') == 'boundary'])
    land = unary_union([shape(f['geometry']) for f in context['features'] if f['properties'].get('kind') == 'land']).intersection(region)
    values = {}
    for feature in cells['features']:
        p = feature['properties']; _, _, x, y, _ = p['cell_id'].split(':')
        values[(int(x)//250, int(y)//250)] = {'access':p['score'], **{g:s*100 for g,s in p['category_scores'].items()}}
    coordinates, images = make_surfaces(values, transform(PROJECT.transform, land))
    extra = {key:(desc['url'], file(key).read_bytes()) for key, desc in manifest['artifacts'].items() if key not in ('municipalities','places','cells','details','context')}
    for group, image in images.items(): extra['surface_'+group] = ('surface-'+group+'.png', image)
    report = read('quality_report'); report['surface_id'] = THEME['id']; report['presentation_parent_release'] = manifest['release_id']
    extra['quality_report'] = ('quality-report.json', report)
    metadata = {key:manifest[key] for key in ('pilot_codes','source_date','grid_m','focus_bounds','taxonomy_id','routing_profile_id')}
    metadata.update(surface_coordinates=coordinates, surface_id=THEME['id'])
    release = export_release(root, 'turku-raisio-terrain', 'walking_pilot', read('municipalities'), read('places'), cells, read('details'), context, manifest['sources'], manifest['limitations'], extra_files=extra, metadata=metadata, attribution=manifest['attribution'], model_id=manifest['model_id'])
    final = json.loads((release / 'manifest.json').read_text(encoding='utf-8'))
    protected = [key for key in manifest['artifacts'] if not key.startswith('surface_') and key != 'quality_report']
    for key in protected:
        if final['artifacts'][key]['sha256'] != manifest['artifacts'][key]['sha256']: raise ValueError(f'Analytical artifact changed: {key}')
    write_json('artifacts/visual-change-verification.json', {'before':manifest['release_id'], 'after':final['release_id'], 'unchanged_analytical_artifacts':protected, 'model_id':final['model_id'], 'score_changes':0, 'theme_id':THEME['id']})
    print(f'Restyled {len(cells["features"])} areas; all {len(protected)} analytical artifacts unchanged. {release}')


if __name__ == '__main__': build()
