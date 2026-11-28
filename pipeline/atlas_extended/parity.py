"""Emit Python results for the same fixtures used by the TypeScript tests."""
import json
import sys
from .analytics import compare, normalize, percentiles, quality, quantile, similarity_model, similarity_pair


def results(fixture):
    model = similarity_model(fixture['rows'], ['aa', 'bb', 'cc', 'nn'])
    return {'quality': [quality(case['values'], fixture['metrics'], case['weights']) for case in fixture['quality_cases']],
            'normalize': [[normalize(value, metric) for value in [None, -100, 0, .05, 5, 50, 100, 1000]] for metric in fixture['metrics']],
            'compare': [compare(*case[:3]) for case in fixture['compare_cases']],
            'percentiles': percentiles(fixture['rows'], 'bb'), 'quantiles': [quantile([None, 1, 1, 3], q) for q in [0, .05, .5, .95, 1]],
            'similarity_model': model,
            'similarity_pairs': [similarity_pair(a['metrics'], b['metrics'], model) for a in fixture['rows'] for b in fixture['rows']]}


if __name__ == '__main__':
    print(json.dumps(results(json.load(sys.stdin)), allow_nan=False))
