import copy
import json
import socketserver
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from contextlib import contextmanager
from pathlib import Path

import behavior as b
from reference_app import Server

HERE = Path(__file__).parent


@contextmanager
def running(variant='before'):
    with Server(variant=variant) as server:
        thread = threading.Thread(target=server.serve_forever, kwargs={'poll_interval': .01}, daemon=True)
        thread.start()
        try:
            yield server
        finally:
            server.shutdown()
            thread.join()


def manifest(*paths):
    return {'version': 1, 'samples': 2, 'timeout_seconds': 1, 'max_bytes': 262144,
            'cases': [{'id': f'case-{i}', 'method': 'GET', 'path': path, 'ignore': []} for i, path in enumerate(paths)]}


def observed(m, variant='before'):
    with running(variant) as server:
        return b.capture(b.validate_manifest(m), server.server_port)


class BehaviorTests(unittest.TestCase):
    def setUp(self):
        self.m = b.read_json(HERE / 'scenarios.json')

    def test_discovery_only_candidates(self):
        m, skipped = b.discover(b.read_json(HERE / 'openapi.json'))
        self.assertEqual({c['path'] for c in m['cases']}, {'/documents', '/health', '/permissions'})
        self.assertEqual(len(skipped), 3)
        b.validate_manifest(m)

    def test_identical_and_key_order(self):
        before = observed(self.m)
        for variant in ['before', 'key-reorder']:
            report, code = b.compare(before, observed(self.m, variant))
            self.assertEqual(code, 0)
            self.assertEqual(report['counts'], {'matched': 4, 'changed': 0, 'inconclusive': 0})

    def test_injected_changes(self):
        before = observed(self.m)
        for variant, case_id, field, path in [('ranking-regression', 'search-order', 'body', '/results/0/id'), ('permission-regression', 'reader-permissions', 'body', '/canEdit'), ('additive-change', 'documents', 'body', '/archived'), ('status-regression', 'documents', 'status', None)]:
            with self.subTest(variant=variant):
                report, code = b.compare(before, observed(self.m, variant))
                self.assertEqual(code, 1)
                self.assertEqual(report['counts']['changed'], 1)
                case = next(c for c in report['cases'] if c['id'] == case_id)
                self.assertTrue(any(d['field'] == field and d.get('path') == path for d in case['differences']))

    def test_unstable_not_silently_masked(self):
        m = manifest('/health')
        before = observed(m)
        self.assertEqual(before['records']['case-0']['state'], 'unstable')
        report, code = b.compare(before, observed(m))
        self.assertEqual(code, 2)
        self.assertEqual(report['counts']['inconclusive'], 1)

    def test_missing_mask_is_inconclusive(self):
        report, code = b.compare(observed(self.m), observed(self.m, 'missing-mask'))
        self.assertEqual(code, 2)
        self.assertEqual(report['counts']['inconclusive'], 1)

    def test_json_precision_and_duplicate_keys(self):
        m = manifest('/precision')
        self.assertEqual(b.compare(observed(m), observed(m, 'precision-regression'))[1], 1)
        self.assertEqual(observed(manifest('/invalid-json'))['records']['case-0']['state'], 'error')
        self.assertNotEqual(b.json_nodes(b'{"a":true}', []), b.json_nodes(b'{"a":1}', []))
        self.assertNotEqual(b.json_nodes(b'{"a":1}', []), b.json_nodes(b'{"a":"1"}', []))

    def test_pointer_escaping_and_array_order(self):
        self.assertIn('/a~1b/~0', b.json_nodes(b'{"a/b":{"~":1}}', []))
        self.assertNotEqual(b.json_nodes(b'[1,2]', []), b.json_nodes(b'[2,1]', []))
        self.assertEqual(b.json_nodes(b'{"x":1}', ['/x']), b.json_nodes(b'{"x":2}', ['/x']))
        with self.assertRaises(ValueError):
            b.json_nodes(b'{}', ['/x'])

    def test_redirect_is_not_followed_and_head(self):
        m = manifest('/redirect', '/opaque')
        m['cases'][1]['method'] = 'HEAD'
        with running() as server:
            result = b.capture(m, server.server_port)
            self.assertEqual(result['records']['case-0']['observation']['status'], 302)
            self.assertEqual(server.requests, [('GET', '/redirect')]*2 + [('HEAD', '/opaque')]*2)

    def test_limit_and_transport_errors(self):
        m = manifest('/documents')
        m['max_bytes'] = 1
        self.assertEqual(observed(m)['records']['case-0']['state'], 'error')
        with running() as server:
            port = server.server_port
        self.assertEqual(b.capture(m, port)['records']['case-0']['state'], 'error')

    def test_truncated_body_is_not_a_stable_observation(self):
        result = observed(manifest("/truncated"))
        self.assertEqual(result["records"]["case-0"]["state"], "error")
        self.assertIn("incomplete response body", result["records"]["case-0"]["errors"])

    def test_ambiguous_framing_is_inconclusive(self):
        # Raw loopback response: the client must not silently accept framing
        # that could make two incomplete responses appear identical.
        for headers in (b'Content-Length: 3\r\nContent-Length: 9\r\n',
                        b'Content-Length: +3\r\n',
                        b'Transfer-Encoding: gzip\r\n',
                        b'Transfer-Encoding: chunked\r\nContent-Length: 3\r\n'):
            with self.subTest(headers=headers):
                class Handler(socketserver.BaseRequestHandler):
                    def handle(self):
                        self.request.recv(4096)
                        self.request.sendall(b'HTTP/1.1 200 OK\r\nConnection: close\r\n' + headers + b'\r\nabc')
                with socketserver.TCPServer(('127.0.0.1', 0), Handler) as server:
                    thread = threading.Thread(target=server.serve_forever, kwargs={'poll_interval': .01}, daemon=True)
                    thread.start()
                    try:
                        result = b.capture(manifest('/'), server.server_address[1])
                        self.assertEqual(result['records']['case-0']['state'], 'error')
                        self.assertIn('ambiguous or unsupported HTTP framing', result['records']['case-0']['errors'])
                    finally:
                        server.shutdown()
                        thread.join()

    def test_valid_chunked_response(self):
        class Handler(socketserver.BaseRequestHandler):
            def handle(self):
                self.request.recv(4096)
                self.request.sendall(b'HTTP/1.1 200 OK\r\nConnection: close\r\nTransfer-Encoding: chunked\r\n\r\n3\r\nabc\r\n0\r\n\r\n')
        with socketserver.TCPServer(('127.0.0.1', 0), Handler) as server:
            thread = threading.Thread(target=server.serve_forever, kwargs={'poll_interval': .01}, daemon=True)
            thread.start()
            try:
                result = b.capture(manifest('/'), server.server_address[1])
                self.assertEqual(result['records']['case-0']['state'], 'stable')
            finally:
                server.shutdown()
                thread.join()

    def test_slow_trickle_deadline(self):
        m = manifest("/slow")
        with running() as server:
            start = time.monotonic()
            with self.assertRaises((OSError, ValueError, b.http.client.HTTPException)):
                b.observe(server.server_port, m["cases"][0], m)
            self.assertLess(time.monotonic() - start, 2.2)

    def test_invalid_inputs(self):
        for url in ['https://127.0.0.1:99', 'http://localhost:99', 'http://127.0.0.1:0', 'http://127.0.0.1:99/path', 'http://127.0.0.1:99999', 'http://127.0.0.1:99@evil']:
            with self.subTest(url=url), self.assertRaises(ValueError):
                b.origin_port(url)
        for method, path in [('POST', '/x'), ('GET', '//other'), ('GET', 'https://other'), ('GET', '/x\n')]:
            m = manifest(path)
            m['cases'][0]['method'] = method
            with self.assertRaises(ValueError):
                b.validate_manifest(m)

    def test_cli_digest_manifest_and_no_overwrite(self):
        with tempfile.TemporaryDirectory() as tmp, running() as server:
            base, mp = Path(tmp)/'baseline.json', Path(tmp)/'manifest.json'
            mp.write_text(json.dumps(self.m))
            def run(*args):
                return subprocess.run([sys.executable, str(HERE/'behavior.py'), *args], capture_output=True, text=True, timeout=10)
            origin = f'http://127.0.0.1:{server.server_port}'
            command = ('capture', str(mp), '--origin', origin, '--out', str(base))
            cap = run(*command)
            self.assertEqual(cap.returncode, 0, cap.stderr)
            sha = json.loads(cap.stdout)['sha256']
            original = base.read_bytes()
            n = len(server.requests)
            self.assertEqual(run(*command).returncode, 2)
            self.assertEqual(len(server.requests), n)
            self.assertEqual(base.read_bytes(), original)
            cmd = ('compare', str(mp), '--origin', origin, '--baseline', str(base), '--sha256', sha)
            self.assertEqual(run(*cmd).returncode, 0)
            changed = copy.deepcopy(self.m)
            changed['cases'][0]['ignore'] = ['/results']
            mp.write_text(json.dumps(changed))
            n = len(server.requests)
            self.assertEqual(run(*cmd).returncode, 2)
            self.assertEqual(len(server.requests), n)
            mp.write_text(json.dumps(self.m))
            base.write_bytes(original+b' ')
            self.assertEqual(run(*cmd).returncode, 2)
            self.assertEqual(len(server.requests), n)
            old = json.loads(original)
            old['verifier_sha256'] = '0'*64
            base.write_bytes(b.encoded(old))
            self.assertEqual(run(*cmd[:-1], b.digest(base.read_bytes())).returncode, 2)
            self.assertEqual(len(server.requests), n)

    def test_bounded_report(self):
        summary = b.summarize([{"field": "body", "path": f"/{i}"} for i in range(100)])
        self.assertEqual(len(summary["differences"]), b.MAX_REPORTED_DELTAS)
        self.assertEqual(summary["difference_count"], 100)
        self.assertTrue(summary["truncated"])

    def test_change_and_uncertainty_both_reported(self):
        m = manifest('/documents', '/health')
        report, code = b.compare(observed(m), observed(m, 'status-regression'))
        self.assertEqual(code, 2)
        self.assertEqual(report['counts'], {'matched': 0, 'changed': 1, 'inconclusive': 1})


if __name__ == '__main__':
    unittest.main()
