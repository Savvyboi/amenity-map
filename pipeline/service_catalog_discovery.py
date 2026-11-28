"""Pin public metadata for the national daycare establishment source review."""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re

import requests

from pipeline.livability_core.sources import ROOT, checked, read, sha, write

CACHE = ROOT / 'data/platform-cache/service-catalog-discovery'
ARTIFACTS = ROOT / 'artifacts/service-catalog-discovery'
SERVICES = ROOT / 'public/data/service-enrichment/releases/services-30d2e5b848bf487ded86/manifest.json'
SERVICES_PIN = {'sha256': '8c1cb8916d42dec8ed9e4f07e5429d789317f45da717d67097861751e9179948', 'bytes': 88453}
COHORT = ROOT / 'config/cohort-2025.json'
CITIES = ROOT / 'config/livability-cities.json'
V_REPO = 'https://raw.githubusercontent.com/Opetushallitus/varda/2290aa1e02c0263296484f2a0c93c944a4f1106c/'
OPH_ORGANIZATION = 'https://virkailija.opintopolku.fi/organisaatio-service'
VIPUNEN = 'https://api.vipunen.fi/api'
MAX_METADATA_BYTES = 1024 * 1024
METADATA = {
    'organization_openapi': (OPH_ORGANIZATION + '/api-docs', 'application/json'),
    'varda_access_policy': ('https://www.oph.fi/en/node/15099', 'text/html'),
    'varda_official_dictionary': (
        'https://eperusteet.opintopolku.fi/eperusteet-service/api/maaraykset/liite/812d2c0c-1224-4f28-b926-c7879956adee',
        'application/pdf'),
    'varda_public_endpoint_source': (V_REPO + 'applications/backend/webapps/varda/viewsets_julkinen.py', 'text/plain'),
    'varda_software_license': (V_REPO + 'LICENSE.txt', 'text/plain'),
    'varda_live_codebook': ('https://virkailija.opintopolku.fi/varda/api/julkinen/v1/koodistot/', 'application/json'),
    'vipunen_openapi': (VIPUNEN + '/v3/api-docs', 'application/json'),
    'vipunen_resource_index': (VIPUNEN + '/resources', 'application/json'),
    'vipunen_sites_metadata': (VIPUNEN + '/resources/toimipisteet', 'application/json'),
}
LOCATION_FIELD = re.compile(
    r'^(x|y|lat|lon|lng|xy|geojson|geom|geometry|point)$|latitud|longitud|coordinat|koordina|'
    r'geometr|geopoint|pointlocation|wgs84|eastings?|northings?|pituusaste|leveysaste|paikkatieto', re.I,
)


def identity(value):
    payload = json.dumps(value, ensure_ascii=False, allow_nan=False, sort_keys=True, separators=(',', ':'))
    return hashlib.sha256(payload.encode()).hexdigest()


def immutable_json(path, value):
    if path.exists():
        if read(path) != value:
            raise ValueError(f'Immutable source-review file differs: {path}')
    else:
        write(path, value)
    return path


def acquire_metadata(item):
    name, (url, expected_type) = item
    headers = {'User-Agent': 'Kotihiiri official service source review/1.0', 'Accept': expected_type}
    with requests.get(url, headers=headers, stream=True, allow_redirects=False, timeout=(15, 30)) as response:
        response_type = response.headers.get('Content-Type', '').split(';')[0]
        if response.status_code != 200 or response_type != expected_type:
            raise ValueError(f'Unexpected public metadata response for {name}: HTTP {response.status_code} {response_type}')
        body = bytearray()
        for block in response.iter_content(64 * 1024):
            body.extend(block)
            if len(body) > MAX_METADATA_BYTES:
                raise ValueError(f'Public metadata exceeds bound for {name}')
        digest = hashlib.sha256(body).hexdigest()
        path = CACHE / 'raw' / (digest + '.body')
        path.parent.mkdir(parents=True, exist_ok=True)
        try:
            with path.open('xb') as target:
                target.write(body)
        except FileExistsError:
            checked(path, {'sha256': digest, 'bytes': len(body)})
        return name, {'url': url, 'http_status': 200, 'content_type': response_type,
                      'sha256': digest, 'bytes': len(body), 'file': path.relative_to(ROOT).as_posix(),
                      'retrieved_at': datetime.now(timezone.utc).isoformat()}


def snapshot():
    with ThreadPoolExecutor(max_workers=4) as workers:
        sources = dict(workers.map(acquire_metadata, METADATA.items()))
    value = {'schema_version': 1, 'kind': 'public_metadata_only', 'sources': sources}
    return immutable_json(CACHE / f'metadata-{identity(value)[:20]}.json', value)


def verify_snapshot(path):
    value = read(path)
    sources = value['sources']
    if value['schema_version'] != 1 or value['kind'] != 'public_metadata_only' or set(sources) != set(METADATA):
        raise ValueError('Unexpected public metadata snapshot structure')
    paths = {}
    for name, (url, expected_type) in METADATA.items():
        info = sources[name]
        expected_path = CACHE / 'raw' / (info['sha256'] + '.body')
        if (not re.fullmatch('[a-f0-9]{64}', info['sha256']) or info['url'] != url
                or info['http_status'] != 200 or info['content_type'] != expected_type
                or info['file'] != expected_path.relative_to(ROOT).as_posix()
                or not 0 < info['bytes'] <= MAX_METADATA_BYTES):
            raise ValueError(f'Unexpected metadata receipt for {name}')
        paths[name] = checked(expected_path, info)
    return paths, sources


def schema_fields(spec, starting_schema):
    all_schemas = spec['components']['schemas']
    fields, visited = set(), set()

    def visit(part):
        reference = part.get('$ref', '')
        prefix = '#/components/schemas/'
        if reference.startswith(prefix) and reference not in visited:
            visited.add(reference)
            visit(all_schemas[reference[len(prefix):]])
        for name, definition in part.get('properties', {}).items():
            fields.add(name)
            visit(definition)
        for key in ('items', 'additionalProperties'):
            if isinstance(part.get(key), dict):
                visit(part[key])
        for key in ('allOf', 'anyOf', 'oneOf'):
            for option in part.get(key, []):
                visit(option)

    visit(starting_schema)
    return sorted(fields)


def organization_metadata(spec):
    operations = {}
    for path in ('/api/{oid}', '/api/hierarkia/hae'):
        operation = spec['paths'][path]['get']
        output = operation['responses']['200']['content']['application/json']['schema']
        fields = schema_fields(spec, output)
        operations[path] = {
            'operation_id': operation['operationId'],
            'parameters': [parameter['name'] for parameter in operation.get('parameters', [])],
            'response_location_fields': [field for field in fields if LOCATION_FIELD.search(field)],
            'response_visiting_address': 'kayntiosoite' in fields,
            'response_establishment_subtype': 'toimintamuoto' in fields,
            'response_operating_status': 'status' in fields and 'lakkautusPvm' in fields,
            'response_fields': fields,
        }
    return {'paths': operations, 'servers': spec.get('servers'), 'documented_data_license': spec['info'].get('license')}


def vipunen_metadata(spec, catalogue, sites):
    if not isinstance(catalogue, list) or any(not isinstance(row, str) for row in catalogue):
        raise ValueError('Unexpected Vipunen resource catalogue')
    if len(catalogue) != len(set(catalogue)) or 'toimipisteet' not in catalogue:
        raise ValueError('Expected a unique Vipunen resource catalogue with the generic site resource')
    columns = [row['name'] for row in sites]
    if not {'yliopisto', 'ammattikorkeakoulu'} <= set(columns):
        raise ValueError('The generic site resource changed and requires source review')
    return {'resource_count': len(catalogue), 'resources_matching_daycare_terms': [
                row for row in catalogue if re.search('varda|varhaiskasv|päiväk|paivak|daycare|early.child', row, re.I)],
            'generic_sites_resource': 'toimipisteet', 'generic_sites_scope': 'higher education establishment statistics',
            'generic_sites_fields': columns,
            'generic_sites_coordinate_fields': [column for column in columns if LOCATION_FIELD.search(column)],
            'openapi_data_license': spec['info'].get('license')}


def establishment_forms(codebooks):
    forms = [book for book in codebooks if book['name'] == 'vardatoimintamuoto']
    if len(forms) != 1:
        raise ValueError('Expected the live Varda establishment form codebook')
    selected = {item['code_value'].casefold(): {'name': item['name'], 'active': item['active']}
                for item in forms[0]['codes'] if item['code_value'].casefold() in {'tm01', 'tm02', 'tm03'}}
    if selected.get('tm01') != {'name': 'Päiväkoti', 'active': True} or len(selected) != 3:
        raise ValueError('Varda establishment classification changed; review the current provider codebook')
    return selected


def coverage():
    manifest = read(checked(SERVICES, SERVICES_PIN))
    codes = set(manifest['source_domains']['daycare'])
    core_codes = {row['kunta'] for row in read(CITIES)['cities']}
    amenity_codes = set(read(COHORT)['municipality_codes'])
    if len(core_codes) != 20 or len(amenity_codes) != 100:
        raise ValueError('Unexpected frozen municipality cohorts')
    result = {}
    for name, cohort in (('core_20', core_codes), ('amenity_100', amenity_codes)):
        result[name] = {'municipalities': len(cohort),
                        'municipalities_with_existing_study_daycare_source': sorted(codes & cohort),
                        'verified_national_establishment_coordinate_coverage': None,
                        'national_establishment_metadata_missingness': None}
    return result


def audit(snapshot_path):
    paths, sources = verify_snapshot(snapshot_path)
    oph = paths['varda_access_policy'].read_text(encoding='utf-8')
    if 'Vardassa ei ole saatavilla tietoa avointen rajapintojen kautta.' not in oph:
        raise ValueError('OPH public access policy changed; review before making a coverage decision')
    registry = organization_metadata(read(paths['organization_openapi']))
    if registry['documented_data_license'] or any(entry['response_location_fields'] for entry in registry['paths'].values()):
        raise ValueError('Registry metadata added licence or location evidence; review provider scope before acquisition')
    public_source = paths['varda_public_endpoint_source'].read_text(encoding='utf-8')
    public_classes = sorted(re.findall(r'^class (\w+)\(.*ViewSet.*\):', public_source, flags=re.M))
    if public_classes != ['KoodistotViewSet', 'LocalisationViewSet', 'PulssiViewSet']:
        raise ValueError('Varda public views changed; review official endpoint metadata')
    vipunen = vipunen_metadata(read(paths['vipunen_openapi']), read(paths['vipunen_resource_index']),
                               read(paths['vipunen_sites_metadata']))
    if vipunen['resources_matching_daycare_terms'] or vipunen['generic_sites_coordinate_fields']:
        raise ValueError('Vipunen metadata changed; review whether a daycare geospatial dataset is available')
    report = {
        'schema_version': 1, 'kind': 'national_daycare_catalog_discovery', 'publication_state': 'study_only',
        'acquisition_state': 'unavailable_verified_coordinate_catalogue', 'queries_for_establishment_records': 0,
        'downloaded_establishment_records': 0, 'retained_person_records': 0,
        'national_active_daycare_records': None, 'coverage': coverage(),
        'source_pins': sources, 'local_input_pins': {
            'existing_service_supplement': {'file': SERVICES.relative_to(ROOT).as_posix(), **SERVICES_PIN},
            'core_cohort': {'file': CITIES.relative_to(ROOT).as_posix(), 'sha256': sha(CITIES)},
            'amenity_cohort': {'file': COHORT.relative_to(ROOT).as_posix(), 'sha256': sha(COHORT)},
        },
        'organization_registry': registry,
        'varda': {'oph_documented_open_record_api': False, 'public_view_types': public_classes,
                  'program_license': 'EUPL-1.1-or-later', 'verified_dataset_reuse_basis': None,
                  'public_establishment_form_codes': establishment_forms(read(paths['varda_live_codebook'])),
                  'required_daycare_establishment_form': 'tm01', 'organization_type_provider': '07',
                  'organization_type_establishment': '08'},
        'vipunen': vipunen,
        'blocking_metadata': [
            'The live Organization API documents a visiting street address and detailed operational form. Its establishment responses disclose no documented coordinate field or data reuse licence.',
            'Varda provides rights-managed record interfaces and public reports. The documented public views provide code lists, localization and aggregate Pulssi statistics.',
            f"The public Vipunen API catalogue lists {vipunen['resource_count']} resources in this snapshot. The generic site resource describes higher education, and no listed resource was identified as a daycare geospatial catalogue.",
            'Organization type 08 includes daycare centres and family/group-family care; only explicit active centre form tm01 qualifies for the requested study. Type 07 identifies a provider.',
        ],
        'minimum_source_requirement': 'An authoritative reusable extract of active tm01 physical sites with a stable site ID, municipality, visit coordinates and source date, or explicitly reusable site addresses and separate validated geocoding.',
    }
    return immutable_json(ARTIFACTS / f'daycare-catalog-discovery-{identity(report)[:20]}.json', report)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument('--fetch', action='store_true', help='Acquire only published public metadata')
    source.add_argument('--snapshot', type=Path, help='Reproduce the review offline from a pinned snapshot')
    args = parser.parse_args()
    metadata = snapshot() if args.fetch else args.snapshot
    result = audit(metadata)
    print(json.dumps({'metadata_snapshot': str(metadata), 'review': str(result)}))


if __name__ == '__main__':
    main()
