#!/usr/bin/env python3
"""Synthetic local reference service; contains no real accounts or data."""
import argparse
import json
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


class Server(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, port=0, variant='before'):
        super().__init__(('127.0.0.1', port), Handler)
        self.variant = variant
        self.counter = 0
        self.requests = []


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_GET(self):
        self.respond()

    def do_HEAD(self):
        self.respond()

    def respond(self):
        self.server.requests.append((self.command, self.path))
        self.server.counter += 1
        variant = self.server.variant
        status, media, headers = 200, 'application/json', {}
        if self.path == '/search?q=invoice':
            value = {'results': [{'id': 'a', 'rank': 1}, {'id': 'b', 'rank': 2}]}
            if variant == 'ranking-regression':
                value['results'].reverse()
        elif self.path == '/permissions':
            value = {'canEdit': variant == 'permission-regression', 'role': 'reader'}
        elif self.path == '/documents':
            value = {'documents': ['invoice'], 'count': 1}
            if variant == 'additive-change':
                value['archived'] = 0
            elif variant == 'status-regression':
                status = 503
        elif self.path == '/health':
            value = {'healthy': True, 'requestCounter': self.server.counter}
            if variant == 'missing-mask':
                del value['requestCounter']
        elif self.path == '/redirect':
            status, value, headers = 302, {}, {'Location': 'http://example.invalid/never-follow'}
        elif self.path == '/opaque':
            media, value = 'text/plain', None
        elif self.path == '/precision':
            value = {'n': 9007199254740993 if variant == 'precision-regression' else 9007199254740992}
        elif self.path in ('/slow', '/truncated'):
            media, value = 'text/plain', None
        elif self.path == '/invalid-json':
            value = None
        else:
            status, value = 404, {'error': 'not found'}
        if self.path == '/invalid-json':
            body = b'{"a":1,"a":2}'
        elif self.path == '/opaque':
            body = b'stable text'
        elif self.path in ('/slow', '/truncated'):
            body = b'1234567890'
        else:
            body = json.dumps(value, sort_keys=variant != 'key-reorder').encode()
        self.send_response(status)
        self.send_header('Content-Type', media)
        self.send_header('Content-Length', str(len(body) + (10 if self.path == '/truncated' else 0)))
        for key, val in headers.items():
            self.send_header(key, val)
        self.end_headers()
        if self.command != 'HEAD':
            if self.path == '/slow':
                try:
                    for byte in body:
                        self.wfile.write(bytes([byte]))
                        self.wfile.flush()
                        time.sleep(.25)
                except OSError:
                    pass
            else:
                self.wfile.write(body)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=8765)
    parser.add_argument('--variant', default='before', choices=['before', 'key-reorder', 'ranking-regression', 'permission-regression', 'additive-change', 'status-regression', 'missing-mask', 'precision-regression'])
    args = parser.parse_args()
    with Server(args.port, args.variant) as server:
        print(f'Listening on http://127.0.0.1:{server.server_port} ({args.variant})', flush=True)
        server.serve_forever()
