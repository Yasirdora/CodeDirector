#!/usr/bin/env python3
"""Small cross-target check against CPython's unmodified static-file handler."""
import functools
import json
import os
import tempfile
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import behavior as b


class QuietHandler(SimpleHTTPRequestHandler):
    # Fix the fixture media type independently of host MIME registries.
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".json": "application/json"}

    def log_message(self, *_):
        pass


def main():
    manifest = b.validate_manifest({'version': 1, 'samples': 2, 'timeout_seconds': 3,
        'max_bytes': 262144, 'cases': [
            {'id': 'json', 'method': 'GET', 'path': '/record.json', 'ignore': []},
            {'id': 'asset', 'method': 'GET', 'path': '/asset.txt', 'ignore': []},
        ]})
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        record = root / 'record.json'
        asset = root / 'asset.txt'
        record.write_text('{"id": 1, "visible": true}', encoding='utf-8')
        asset.write_text('reference asset\n', encoding='utf-8')
        handler = functools.partial(QuietHandler, directory=tmp)
        with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
            thread = threading.Thread(target=server.serve_forever, kwargs={'poll_interval': .01}, daemon=True)
            thread.start()
            try:
                baseline = b.capture(manifest, server.server_port)
                controls = []

                def check(name, expected):
                    result, code = b.compare(baseline, b.capture(manifest, server.server_port))
                    controls.append({'control': name, 'expected_exit': expected, 'observed_exit': code,
                                     'counts': result['counts']})

                check('unchanged', 0)
                record.write_text('{ "visible": true, "id": 1 }', encoding='utf-8')
                os.utime(asset, (1000000000, 1000000000))
                check('JSON formatting and unobserved file timestamp', 0)
                record.write_text('{"id": 1, "visible": false}', encoding='utf-8')
                check('JSON value change', 1)
                record.write_text('{"id": 1, "visible": true}', encoding='utf-8')
                asset.write_text('changed asset\n', encoding='utf-8')
                check('asset content change', 1)
                asset.unlink()
                check('missing asset / HTTP status change', 1)
            finally:
                server.shutdown()
                thread.join()
    passed = sum(c['expected_exit'] == c['observed_exit'] for c in controls)
    print(json.dumps({'target': 'CPython http.server.SimpleHTTPRequestHandler', 'controls': controls,
                      'expected_outcomes_observed': passed, 'total_controls': len(controls),
                      'local_http_requests': (len(controls) + 1) * len(manifest['cases']) * manifest['samples'],
                      'model_api_calls': 0, 'limitation': 'External server implementation; controlled synthetic files and mutations, not an independent real-application regression benchmark.'}, indent=2))
    return 0 if passed == len(controls) else 1


if __name__ == '__main__':
    raise SystemExit(main())
