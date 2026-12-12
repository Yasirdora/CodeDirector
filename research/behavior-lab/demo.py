#!/usr/bin/env python3
"""Run actual CLI capture/compare in disposable loopback fixtures, then print a compact receipt."""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

from test_behavior import running

HERE = Path(__file__).resolve().parent


def main():
    with tempfile.TemporaryDirectory() as tmp:
        baseline = Path(tmp) / 'baseline.json'

        def run(action, server, extra, expected):
            cmd = [sys.executable, str(HERE / 'behavior.py'), action, str(HERE / 'scenarios.json'),
                   '--origin', f'http://127.0.0.1:{server.server_port}', *extra]
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
            if proc.returncode != expected:
                raise RuntimeError(f'{action}: expected exit {expected}, got {proc.returncode}: {proc.stderr} {proc.stdout}')
            return json.loads(proc.stdout)

        with running() as server:
            captured = run('capture', server, ['--out', str(baseline)], 0)
        print('Baseline:', ', '.join(f'{k}={v}' for k, v in captured['states'].items()))
        with running('ranking-regression') as server:
            result = run('compare', server, ['--baseline', str(baseline), '--sha256', captured['sha256']], 1)
        print('Candidate: ranking regression')
        for case in result['cases']:
            print(f"  {case['state']:12} {case['id']}")
            for change in case.get('differences', []):
                print(f"    {change['change']}: {change.get('path', change['field'])}")
        print('Observed:', ', '.join(f'{n} {state}' for state, n in result['counts'].items()))
        print('Comparison exit: 1 (difference detected; not automatically a regression verdict)')
        print('Coverage: selected requests and response properties only.')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
