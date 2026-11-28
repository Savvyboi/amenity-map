"""Validate H3 join identity and write an immutable core/environment bundle."""
import argparse
import hashlib
from pathlib import Path

from pipeline.livability_core.sources import ROOT, read, write, sha, checked
from pipeline.livability_core.__main__ import validate as validate_core
from pipeline.livability_core.environment.__main__ import validate as validate_environment

BASE = ROOT / 'public/data/livability-core'


def identities(path):
    manifest = read(path)
    result = {}
    for item in manifest['artifacts']:
        payload = read(checked(path.parent / item['url'], item))
        key = item['city'], item['spatial_resolution']
        result.setdefault(key, set()).update(row['id'] for row in payload['features'])
    return result


def bundle(core, environment):
    core, environment = Path(core).resolve(), Path(environment).resolve()
    validate_core(core)
    validate_environment(environment)
    core_ids, environment_ids = identities(core), identities(environment)
    if core_ids != environment_ids:
        raise ValueError('Core/environment city, resolution or H3 join identities differ')
    refs = []
    for path in (core, environment):
        relative = path.relative_to(BASE.resolve()).as_posix()
        refs.append({'url': '../' + relative, 'bytes': path.stat().st_size, 'sha256': sha(path), 'contract': read(path)['contract']})
    method_sha256 = sha(Path(__file__))
    release_id = 'core-environment-' + hashlib.sha256((str(refs) + method_sha256).encode()).hexdigest()[:20]
    value = {'schema_version': 1, 'contract': 'livability-core-bundle-v1', 'release_id': release_id, 'publication_state': 'development',
             'method_sha256': method_sha256, 'components': refs, 'join': {'key': ['id', 'municipality_code', 'spatial_resolution'], 'method': 'one-to-one; exact checked H3 identities; geometry from core component',
                                       'features': sum(map(len,core_ids.values())), 'city_resolutions': len(core_ids)},
             'environment_metric_metadata': {
                 'corine_forest_pct': {'unit':'%','measurement_type':'derived','source_vintage':'2024','source_resolution':'25 ha minimum mapping unit; 100 m minimum width','direction':'neutral','description':'CORINE classes 311/312/313, area fraction of fully classified H3 fragment'},
                 'corine_artificial_pct': {'unit':'%','measurement_type':'derived','source_vintage':'2024','source_resolution':'25 ha minimum mapping unit; 100 m minimum width','direction':'neutral','description':'CORINE class 1 artificial surfaces; not satellite NDBI'},
                 'corine_water_pct': {'unit':'%','measurement_type':'derived','source_vintage':'2024','source_resolution':'25 ha minimum mapping unit; 100 m minimum width','direction':'neutral','description':'CORINE class 5 water; no public shoreline access claim'},
                 'corine_nature_pct': {'unit':'%','measurement_type':'derived','source_vintage':'2024','source_resolution':'25 ha minimum mapping unit; 100 m minimum width','direction':'neutral','description':'CORINE classes 3/4 plus urban green 141; not canopy/NDVI/public access'},
                 'noise_contour_overlap_pct': {'unit':'%','measurement_type':'derived','source_measurement_type':'estimated','source_vintage':'EU noise maps 2022','source_resolution':'strategic modelled Lden contours >=55 dB','direction':'neutral','description':'Union of road/rail/aviation contour overlap; absent contour remains unknown, not quiet'},
                 'noise_point_band_lower_db': {'unit':'dB Lden band lower bound','measurement_type':'derived','source_measurement_type':'estimated','source_vintage':'EU noise maps 2022','source_resolution':'strategic modelled contour bands; not daytime-only','direction':'neutral','description':'Maximum reported band lower bound at fragment representative point; no energetic addition; null outside reported contours'}},
             'integration': 'Retain raw metric identities, source resolution, context, uncertainty and nulls from both components. Do not replace original noise_db/NDVI/nd_grn with incompatible Lden bands/CORINE context. Do not generate full scores from incomplete dimensions.'}
    path = BASE / 'bundles' / (release_id + '.json')
    if path.exists():
        if read(path) != value:
            raise ValueError('Immutable bundle conflict')
    else:
        write(path,value)
    print(path,flush=True)
    return path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--core-manifest',type=Path,required=True)
    parser.add_argument('--environment-manifest',type=Path,required=True)
    args=parser.parse_args()
    bundle(args.core_manifest,args.environment_manifest)


if __name__=='__main__':
    main()
