#!/usr/bin/env python3
if __name__ == '__main__':
    raise SystemExit('META_CLINIC_DISCONNECTED_ENTRYPOINT: hosted execution disabled')
"""Render non-secret SSM parameters to stdout; does not contact AWS or deploy."""
import argparse
import base64
import json
import re
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('image', help='Exact ECR repository@sha256:digest; no mutable tag')
parser.add_argument('--web-image', required=True, help='Exact static frontend ECR digest')
args = parser.parse_args()
if not all(re.fullmatch(r'\d{12}\.dkr\.ecr\.us-east-[12]\.amazonaws\.com/[a-z0-9/_-]+@sha256:[a-f0-9]{64}', image) for image in [args.image, args.web_image]):
    parser.error('Expected an immutable private ECR digest in US East')
root = Path(__file__).resolve().parent
files = {
    'meta_clinic-run.sh': ('/usr/local/sbin/meta_clinic-run', '700'),
    'install-release.sh': ('/usr/local/sbin/meta_clinic-install-release', '700'),
    'meta_clinic-api.service': ('/etc/systemd/system/meta_clinic-api.service', '644'),
    'meta_clinic-clinic-worker.service': ('/etc/systemd/system/meta_clinic-clinic-worker.service', '644'),
    'meta_clinic-web.service': ('/etc/systemd/system/meta_clinic-web.service', '644'),
    'postgres.sh': ('/usr/local/sbin/meta_clinic-postgres', '700'),
    'meta_clinic-postgres.service': ('/etc/systemd/system/meta_clinic-postgres.service', '644'),
    'nginx.conf': ('/etc/nginx/nginx.conf', '644'),
}
commands = ['set -eu', 'umask 077', 'test -f /etc/meta_clinic/bootstrap-ready']
for source, (destination, mode) in files.items():
    encoded = base64.b64encode((root / source).read_bytes()).decode('ascii')
    commands.extend([f"printf '%s' '{encoded}' | base64 --decode > '{destination}'",
                     f"chmod {mode} '{destination}'"])
commands.append(f"/usr/local/sbin/meta_clinic-install-release '{args.image}' '{args.web_image}'")
print(json.dumps({'commands': ['\n'.join(commands)], 'executionTimeout': ['600']}))
