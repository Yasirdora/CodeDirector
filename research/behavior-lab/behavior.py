#!/usr/bin/env python3
"""Local HTTP characterization and differential observations; no model calls."""
import argparse
import hashlib
import http.client
import json
import os
import re
import socket
import sys
import threading
from pathlib import Path
from urllib.parse import urlsplit

VERSION = 1
MAX_CASES = 100
MAX_NODES = 20000
MAX_DEPTH = 64
MAX_REPORTED_DELTAS = 25


class ObservationError(ValueError):
    """Fixed, reportable observation error; never contains response values."""


class Number(str):
    """Preserve JSON number lexemes without floating-point rounding."""


def unique(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ObservationError('duplicate JSON key')
        result[key] = value
    return result


def reject_constant(value):
    raise ObservationError('nonstandard JSON number')


def parse(data, numbers=False):
    return json.loads(data, object_pairs_hook=unique, parse_constant=reject_constant,
                      **({'parse_int': Number, 'parse_float': Number} if numbers else {}))


def encoded(value):
    return json.dumps(value, ensure_ascii=True, sort_keys=True, separators=(',', ':'), allow_nan=False).encode()


def digest(data):
    return hashlib.sha256(data).hexdigest()


def fingerprint(value):
    return digest(encoded(value))


def verifier_fingerprint():
    return digest(Path(__file__).read_bytes())


def read_json(path):
    return parse(Path(path).read_bytes())


def write_new(path, value):
    data = encoded(value) + b'\n'
    with os.fdopen(os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), 'wb') as stream:
        stream.write(data)
    return digest(data)


def pointer(parent, key):
    return parent + '/' + str(key).replace('~', '~0').replace('/', '~1')


def valid_path(path):
    return (isinstance(path, str) and path.startswith('/') and not path.startswith('//')
            and not any(ord(c) < 33 or ord(c) > 126 for c in path)
            and not any(c in path for c in '#\\{}'))


def validate_manifest(manifest):
    if not isinstance(manifest, dict) or set(manifest) != {'version', 'samples', 'timeout_seconds', 'max_bytes', 'cases'}:
        raise ValueError('manifest must contain version, samples, timeout_seconds, max_bytes and cases')
    if type(manifest['version']) is not int or manifest['version'] != VERSION:
        raise ValueError('unsupported manifest version')
    for key, low, high in [('samples', 2, 5), ('timeout_seconds', 1, 15), ('max_bytes', 1, 1048576)]:
        if type(manifest[key]) is not int or not low <= manifest[key] <= high:
            raise ValueError(f'{key} must be an integer in {low}..{high}')
    cases = manifest['cases']
    if not isinstance(cases, list) or not 1 <= len(cases) <= MAX_CASES:
        raise ValueError('select 1..100 scenarios')
    ids = set()
    for case in cases:
        if not isinstance(case, dict) or set(case) != {'id', 'method', 'path', 'ignore'}:
            raise ValueError('each case requires id, method, path and ignore')
        key = case['id']
        if not isinstance(key, str) or not re.fullmatch(r'[A-Za-z0-9._-]{1,80}', key) or key in ids:
            raise ValueError('invalid or duplicate case id')
        ids.add(key)
        if case['method'] not in ('GET', 'HEAD') or not valid_path(case['path']):
            raise ValueError(f'{key}: expected GET/HEAD and a literal origin-relative path')
        ignores = case['ignore']
        if not isinstance(ignores, list) or any(not isinstance(p, str) or not p.startswith('/') or re.search(r'~(?![01])', p) for p in ignores):
            raise ValueError(f'{key}: ignore must contain non-root JSON Pointers')
        if len(set(ignores)) != len(ignores) or any(b.startswith(a + '/') for a in ignores for b in ignores if a != b):
            raise ValueError(f'{key}: duplicate or overlapping ignore paths')
    return manifest


def discover(spec):
    if not isinstance(spec, dict) or not isinstance(spec.get('openapi'), str) or not spec['openapi'].startswith('3.') or not isinstance(spec.get('paths'), dict):
        raise ValueError('expected a local OpenAPI 3 JSON document')
    cases, skipped = [], []
    for path, item in sorted(spec['paths'].items()):
        if not isinstance(item, dict):
            continue
        for method in ('get', 'head'):
            if method not in item:
                continue
            op = item[method]
            reason = None
            if not isinstance(op, dict) or '$ref' in op or '$ref' in item:
                reason = 'unresolved operation or path reference'
            elif not valid_path(path) or '?' in path:
                reason = 'templated or unsupported path'
            elif op.get('security', spec.get('security')):
                reason = 'security declaration requires manual review'
            elif op.get('requestBody') or any(not isinstance(p, dict) or '$ref' in p or p.get('required') for p in [*item.get('parameters', []), *op.get('parameters', [])]):
                reason = 'required or unresolved request inputs'
            elif 'servers' in op or 'servers' in item:
                reason = 'server override requires manual review'
            elif len(cases) >= MAX_CASES:
                reason = 'candidate limit reached'
            if reason:
                skipped.append({'method': method.upper(), 'path': path, 'reason': reason})
            else:
                cases.append({'id': f'candidate-{len(cases)+1:03}', 'method': method.upper(), 'path': path, 'ignore': []})
    return {'version': VERSION, 'samples': 2, 'timeout_seconds': 3, 'max_bytes': 262144, 'cases': cases}, skipped


def origin_port(origin):
    # Deliberately narrow prototype: no DNS, proxy, redirects or credentials.
    if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]{1,5}', origin):
        raise ValueError('origin must be http://127.0.0.1:PORT (explicit loopback port)')
    port = urlsplit(origin).port
    if not port:
        raise ValueError('invalid origin port')
    return port


def json_nodes(body, ignores):
    tree = parse(body, numbers=True)
    nodes, found = {}, set()
    masks = set(ignores)

    def visit(value, path, depth):
        if depth > MAX_DEPTH or len(nodes) >= MAX_NODES:
            raise ObservationError('JSON observation exceeds structural limits')
        if path in masks:
            found.add(path)
            nodes[path] = 'masked'
            return
        if isinstance(value, dict):
            nodes[path] = 'object'
            for key, child in value.items():
                visit(child, pointer(path, key), depth+1)
        elif isinstance(value, list):
            nodes[path] = 'array'
            for index, child in enumerate(value):
                visit(child, pointer(path, index), depth+1)
        else:
            kind = 'number' if isinstance(value, Number) else type(value).__name__
            nodes[path] = fingerprint([kind, value])
    visit(tree, '', 0)
    if found != masks:
        raise ObservationError('declared ignore path not present')
    return nodes


def observe(port, case, manifest):
    conn = http.client.HTTPConnection('127.0.0.1', port, timeout=manifest['timeout_seconds'])
    timer = None
    response = None
    expired = threading.Event()
    try:
        conn.connect()
        sock = conn.sock

        def expire():
            expired.set()
            try:
                sock.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass

        timer = threading.Timer(manifest['timeout_seconds'], expire)
        timer.daemon = True
        timer.start()
        conn.request(case['method'], case['path'], headers={'Accept': '*/*', 'Accept-Encoding': 'identity', 'Connection': 'close'})
        response = conn.getresponse()
        # http.client tolerates some ambiguous framing (e.g. duplicate
        # Content-Length or an unknown transfer coding). A repeatable partial
        # or ambiguously framed body is not reliable behavioral evidence.
        lengths = response.headers.get_all('Content-Length', [])
        encodings = response.headers.get_all('Transfer-Encoding', [])
        if (len(lengths) > 1 or (lengths and not re.fullmatch(r'[0-9]+', lengths[0].strip()))
                or (encodings and (lengths or len(encodings) != 1 or encodings[0].strip().lower() != 'chunked'))):
            raise ObservationError('ambiguous or unsupported HTTP framing')
        declared_length = response.length
        if declared_length is not None and declared_length > manifest['max_bytes']:
            raise ObservationError('response exceeds byte limit')
        body = response.read(manifest['max_bytes'] + 1)
        if expired.is_set():
            raise ObservationError('request deadline exceeded')
        if declared_length is not None and len(body) != declared_length:
            raise ObservationError('incomplete response body')
        if len(body) > manifest['max_bytes']:
            raise ObservationError('response exceeds byte limit')
        if response.getheader('Content-Encoding', 'identity').strip().lower() not in ('', 'identity'):
            raise ObservationError('unsupported response encoding')
        content_type = response.getheader('Content-Type', '')
        media = content_type.split(';', 1)[0].strip().lower()
        if case['method'] != 'HEAD' and (media == 'application/json' or media.endswith('+json')):
            kind, nodes = 'json', json_nodes(body, case['ignore'])
        else:
            if case['ignore']:
                raise ObservationError('ignore paths require a JSON body')
            kind, nodes = 'bytes', {'': digest(body)}
        return {'status': response.status, 'headers': {name: fingerprint(response.getheader(name)) for name in ('Content-Type', 'Location', 'Content-Encoding')}, 'kind': kind, 'nodes': nodes}
    finally:
        if timer is not None:
            timer.cancel()
        if response is not None:
            response.close()
        conn.close()


def differences(before, after):
    delta = []
    for key in ('status', 'kind'):
        if before[key] != after[key]:
            delta.append({'field': key, 'change': 'modified'})
    for key in before['headers']:
        if before['headers'][key] != after['headers'][key]:
            delta.append({'field': 'header', 'path': key, 'change': 'modified'})
    left, right = before['nodes'], after['nodes']
    for path in sorted(left.keys() | right.keys()):
        if path not in left:
            change = 'added'
        elif path not in right:
            change = 'removed'
        elif left[path] != right[path]:
            change = 'modified'
        else:
            continue
        delta.append({'field': 'body', 'path': path, 'change': change})
    return delta


def summarize(delta):
    return {'differences': delta[:MAX_REPORTED_DELTAS], 'difference_count': len(delta),
            'truncated': len(delta) > MAX_REPORTED_DELTAS}


def capture(manifest, port):
    records = {}
    for case in manifest['cases']:
        observations, errors = [], []
        for _ in range(manifest['samples']):
            try:
                observations.append(observe(port, case, manifest))
            except (OSError, http.client.HTTPException, ValueError, RecursionError) as exc:
                # Avoid recording exception text that may contain response data.
                errors.append(str(exc) if isinstance(exc, ObservationError) else type(exc).__name__)
        if errors:
            records[case['id']] = {'state': 'error', 'errors': errors}
        else:
            first = observations[0]
            unstable = {encoded(d) for item in observations[1:] for d in differences(first, item)}
            records[case['id']] = {'state': 'unstable', **summarize([parse(d) for d in sorted(unstable)])} if unstable else {'state': 'stable', 'observation': first}
    return {'version': VERSION, 'verifier_sha256': verifier_fingerprint(), 'manifest_sha256': fingerprint(manifest), 'records': records}


def compare(baseline, current):
    if (baseline['version'] != VERSION
            or baseline.get('verifier_sha256') != current.get('verifier_sha256')
            or baseline['manifest_sha256'] != current['manifest_sha256']
            or baseline['records'].keys() != current['records'].keys()):
        raise ValueError('baseline version, verifier, manifest or cases mismatch')
    results = []
    for key, old in baseline['records'].items():
        new = current['records'][key]
        if old['state'] != 'stable' or new['state'] != 'stable':
            results.append({'id': key, 'state': 'inconclusive', 'before': old['state'], 'after': new['state'], 'details': {'before': {k: v for k, v in old.items() if k != 'observation'}, 'after': {k: v for k, v in new.items() if k != 'observation'}}})
        else:
            delta = differences(old['observation'], new['observation'])
            results.append({'id': key, 'state': 'changed' if delta else 'matched', **summarize(delta)})
    counts = {state: sum(r['state'] == state for r in results) for state in ('matched', 'changed', 'inconclusive')}
    code = 2 if counts['inconclusive'] else 1 if counts['changed'] else 0
    return {'version': VERSION, 'counts': counts, 'cases': results, 'coverage': 'Selected requests, repeated samples, status, three headers and observed response bodies only; matching does not establish correctness or universal preservation.'}, code


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='command', required=True)
    discover_cmd = commands.add_parser('discover', help='list candidates; never executes requests')
    discover_cmd.add_argument('openapi')
    discover_cmd.add_argument('--out', required=True)
    for name in ('capture', 'compare'):
        cmd = commands.add_parser(name)
        cmd.add_argument('manifest')
        cmd.add_argument('--origin', required=True)
        if name == 'capture':
            cmd.add_argument('--out', required=True)
        else:
            cmd.add_argument('--baseline', required=True)
            cmd.add_argument('--sha256', required=True, help='trusted digest recorded outside agent control')
    args = parser.parse_args(argv)
    try:
        if args.command == 'discover':
            candidates, skipped = discover(read_json(args.openapi))
            write_new(args.out, candidates)
            result, code = {'candidates': len(candidates['cases']), 'skipped': skipped, 'notice': 'Review and authorize each candidate before capture. Server URLs and base paths are not applied.'}, 0
        else:
            manifest = validate_manifest(read_json(args.manifest))
            port = origin_port(args.origin)
            if args.command == 'capture':
                if Path(args.out).exists():
                    raise ValueError('output already exists; no requests executed')
                current = capture(manifest, port)
                sha = write_new(args.out, current)
                states = {key: value['state'] for key, value in current['records'].items()}
                result, code = {'sha256': sha, 'states': states, 'details': {key: value for key, value in current['records'].items() if value['state'] != 'stable'}}, 0 if all(s == 'stable' for s in states.values()) else 2
            else:
                raw = Path(args.baseline).read_bytes()
                if digest(raw) != args.sha256:
                    raise ValueError('baseline digest mismatch; no requests executed')
                old = parse(raw)
                if (old.get('version') != VERSION
                        or old.get('verifier_sha256') != verifier_fingerprint()
                        or old.get('manifest_sha256') != fingerprint(manifest)
                        or set(old.get('records', {})) != {c['id'] for c in manifest['cases']}):
                    raise ValueError('baseline agreement mismatch; no requests executed')
                result, code = compare(old, capture(manifest, port))
        if args.command != 'discover':
            result['ignored_json_paths'] = {c['id']: c['ignore'] for c in manifest['cases'] if c['ignore']}
        print(json.dumps(result, indent=2, ensure_ascii=True))
        return code
    except (OSError, ValueError, TypeError, KeyError, AttributeError, RecursionError) as exc:
        print(f'behavior-lab: {exc}', file=sys.stderr)
        return 2


if __name__ == '__main__':
    sys.exit(main())
