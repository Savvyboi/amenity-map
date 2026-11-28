"""Atlas analytics. All distributions concern postal areas, not individuals."""
from __future__ import annotations

import math
from statistics import mean, median, pstdev


def finite(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def js_round(value, digits=0):
    """Match JavaScript Math.round for nonnegative scores (avoid bankers' ties)."""
    factor = 10 ** digits
    return math.floor(value * factor + 0.5) / factor


def quantile(values, fraction):
    values = sorted(v for v in values if finite(v))
    if not values:
        return None
    position = (len(values) - 1) * fraction
    lower = math.floor(position)
    return values[lower] + (values[min(lower + 1, len(values) - 1)] - values[lower]) * (position - lower)


def normalize(value, metric):
    lo, hi = metric['p05'], metric['p95']
    if not finite(value) or metric['direction'] == 'neutral' or not finite(lo) or not finite(hi) or hi < lo:
        return None
    raw = 0.5 if hi == lo else (min(hi, max(lo, value)) - lo) / (hi - lo)
    return (1 - raw if metric['direction'] == 'lower_is_better' else raw) * 100


def quality(values, metrics, weights=None):
    weights = weights or {}
    configured = available = total = 0
    for metric in metrics:
        if metric['direction'] == 'neutral':
            continue
        weight = weights.get(metric['id'], metric['default_weight'])
        if not finite(weight) or weight < 0 or weight > 1:
            raise ValueError('Atlas weights must be finite fractions in 0..1')
        configured += weight
        score = normalize(values.get(metric['id']), metric)
        if score is not None and weight > 0:
            available += weight
            total += score * weight
    coverage = available / configured if configured else 0
    return {'score': js_round(total / available, 1) if available and coverage >= 0.5 else None,
            'coverage': coverage}


def compare(a, b, direction):
    if not finite(a) or not finite(b) or direction == 'neutral' or abs(a - b) <= max(abs(a), abs(b)) * .005:
        return 'tie'
    return 'a' if ((a > b) if direction == 'higher_is_better' else (a < b)) else 'b'


def distribution(rows, metric_id):
    values = [r['metrics'].get(metric_id) for r in rows]
    valid = [v for v in values if finite(v)]
    return {'available': len(valid), 'total': len(rows), 'mean': mean(valid) if valid else None,
            'median': median(valid) if valid else None, 'p05': quantile(valid, .05), 'p95': quantile(valid, .95)}


def percentiles(rows, metric_id):
    """Raw-value midrank percentile, competition rank descending; ties share rank."""
    import bisect
    values = sorted(r['metrics'][metric_id] for r in rows if finite(r['metrics'].get(metric_id)))
    result = {}
    for row in rows:
        value = row['metrics'].get(metric_id)
        if not finite(value):
            result[row['pno']] = {'percentile': None, 'rank': None, 'total': len(values)}
        else:
            left, right = bisect.bisect_left(values, value), bisect.bisect_right(values, value)
            result[row['pno']] = {'percentile': (left + (right - left) / 2) / len(values) * 100,
                                  'rank': len(values) - right + 1, 'total': len(values)}
    return result


def similarity_model(rows, metric_ids):
    if not 1 <= len(metric_ids) <= 12 or len(set(metric_ids)) != len(metric_ids):
        raise ValueError('Similarity uses 1..12 unique configured indicators')
    stats = {}
    for key in metric_ids:
        values = [r['metrics'].get(key) for r in rows if finite(r['metrics'].get(key))]
        if values:
            std = pstdev(values)
            if std > 0:
                stats[key] = {'mean': mean(values), 'std': std, 'median': median(values)}
    return {'metrics': stats, 'min_coverage': .5, 'method': 'median-imputed-population-z-euclidean-v1'}


def similarity_pair(a, b, model):
    stats = model['metrics']
    k = len(stats)
    if not k:
        return None
    shared = sum(finite(a.get(key)) and finite(b.get(key)) for key in stats)
    if shared / k < model['min_coverage']:
        return None
    squared = sum(((a.get(key) if finite(a.get(key)) else s['median']) -
                   (b.get(key) if finite(b.get(key)) else s['median'])) ** 2 / s['std'] ** 2 for key, s in stats.items())
    return {'score': js_round(1 / (1 + math.sqrt(squared / k)), 3), 'shared_metrics': shared,
            'distance': math.sqrt(squared)}


def similar_areas(rows, model, limit=5):
    """Vectorized distances with deterministic postal-code ties, no self matches."""
    import numpy as np
    from scipy.spatial.distance import cdist
    stats = model['metrics']
    k = len(stats)
    if not k:
        return {r['pno']: [] for r in rows}
    data = np.array([[(r['metrics'].get(key) if finite(r['metrics'].get(key)) else s['median']) / s['std'] for key, s in stats.items()] for r in rows])
    observed = np.array([[int(finite(r['metrics'].get(key))) for key in stats] for r in rows])
    distances = cdist(data, data)
    overlap = observed @ observed.T
    distances[overlap < math.ceil(k * model['min_coverage'])] = np.inf
    np.fill_diagonal(distances, np.inf)
    result = {}
    for i, row in enumerate(rows):
        order = sorted(range(len(rows)), key=lambda j: (distances[i, j], rows[j]['pno']))
        result[row['pno']] = [{'pno': rows[j]['pno'], 'score': js_round(1 / (1 + float(distances[i, j]) / math.sqrt(k)), 3),
                               'shared_metrics': int(overlap[i, j])}
                              for j in order[:limit] if math.isfinite(distances[i, j])]
    return result
