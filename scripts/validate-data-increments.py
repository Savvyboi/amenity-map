"""Run all source-pinned increment gates with network access disabled."""
from contextlib import redirect_stdout
import io
import json
from pathlib import Path
import socket
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from pipeline.street_vision.io import read, sha, digest, write, checked

MANIFESTS = {
    'transit': 'public/data/transit-expansion/releases/scheduled-transit-0dcb1eff47d09d5ed2b8/manifest.json',
    'services': 'public/data/service-enrichment/releases/services-30d2e5b848bf487ded86/manifest.json',
    'environment': 'public/data/environment-enrichment/releases/environment-enrichment-6d86410c2d37a9f09136/manifest.json',
    'atlas': 'public/data/environment-enrichment/atlas/releases/atlas-spatial-enrichment-e492beda92ea11115c78/manifest.json',
}


def no_network(*args,**kwargs):
    raise RuntimeError('All validation in this receipt is offline')


def main():
    socket.socket.connect = socket.create_connection = no_network
    from pipeline.transit_expansion.scheduled import validate as transit
    from pipeline.service_enrichment.release import validate as services
    from pipeline.environment_enrichment.__main__ import validate as environment
    from pipeline.environment_enrichment.atlas import validate as atlas
    validators = {'transit':transit,'services':services,'environment':environment,'atlas':atlas}
    results = {}
    for name,path in MANIFESTS.items():
        with redirect_stdout(io.StringIO()) as log:
            value = validators[name](ROOT / path)
        results[name] = {'status':'passed','manifest':path,'sha256':sha(ROOT / path),
                         'bytes':(ROOT / path).stat().st_size,'result':value,'validation_log':log.getvalue()}
        print(name + ': passed',flush=True)
    baseline = read(ROOT / 'artifacts/data-work/baseline-d03ee179519619be521a.json')
    for pin in baseline['pins']:
        checked(ROOT / pin['path'],pin)
    report = {'schema_version':1,'status':'passed','network':'disabled','baseline_pins_unchanged':True,
              'verifier_sha256':sha(Path(__file__)),'increments':results}
    out = ROOT / 'artifacts/data-work' / ('validation-' + digest(report)[:20] + '.json')
    write(out,report)
    print(out,flush=True)


if __name__ == '__main__':
    main()
