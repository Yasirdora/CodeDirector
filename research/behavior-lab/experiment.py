#!/usr/bin/env python3
"""Reproducible, zero-inference positive/negative controls on synthetic fixtures."""
import json
from time import perf_counter
from pathlib import Path

import behavior as b
from test_behavior import running


def main():
    manifest = b.validate_manifest(b.read_json(Path(__file__).with_name('scenarios.json')))
    expected = {'before': 0, 'key-reorder': 0, 'ranking-regression': 1,
                'permission-regression': 1, 'additive-change': 1,
                'status-regression': 1, 'missing-mask': 2}
    started = perf_counter()
    with running() as server:
        baseline = b.capture(manifest, server.server_port)
        requests = len(server.requests)
    results = []
    for variant, expectation in expected.items():
        start = perf_counter()
        with running(variant) as server:
            report, code = b.compare(baseline, b.capture(manifest, server.server_port))
            requests += len(server.requests)
        results.append({'variant': variant, 'expected_exit': expectation, 'observed_exit': code,
                        'counts': report['counts'], 'elapsed_ms': round((perf_counter()-start)*1000, 1)})
    matched = sum(r['expected_exit'] == r['observed_exit'] for r in results)
    print(json.dumps({'controls': results, 'expected_outcomes_observed': matched, 'total_controls': len(results),
                      'local_http_requests': requests, 'model_api_calls': 0,
                      'elapsed_ms': round((perf_counter()-started)*1000, 1),
                      'limitation': 'Synthetic controls designed with the detector; not an independent benchmark or general regression detection rate.'}, indent=2))
    return 0 if matched == len(results) else 1


if __name__ == '__main__':
    raise SystemExit(main())
