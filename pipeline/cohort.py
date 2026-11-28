"""Edition lock, independent of the discovery adapter's moving current pointer."""
import json
from pathlib import Path
from .acquire_pbf import file_hash


def load_frozen_cohort(lock_path='config/cohort-2025.json'):
    lock = json.loads(Path(lock_path).read_text(encoding='utf-8'))
    path = Path(lock['snapshot'])
    digest = file_hash(path)
    if digest != lock['sha256']: raise ValueError('Frozen cohort snapshot checksum mismatch')
    cohort = json.loads(path.read_text(encoding='utf-8'))
    rows = cohort['municipalities']
    codes = [row['code'] for row in rows]
    if len(rows) != 100 or len(set(codes)) != 100 or codes != lock['municipality_codes']:
        raise ValueError('Frozen edition must retain the exact 100 selected municipalities')
    if lock['population_reference_date'] != '2025-12-31' or lock['boundary_reference_date'] != '2026-01-01' or any(
        row['population_reference_date'] != lock['population_reference_date'] or row['boundary_reference_date'] != lock['boundary_reference_date'] for row in rows):
        raise ValueError('Cohort reference dates changed; create a separate annual edition')
    return cohort, digest, path
