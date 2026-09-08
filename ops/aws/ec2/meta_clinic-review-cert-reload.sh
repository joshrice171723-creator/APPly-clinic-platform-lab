#!/bin/bash
printf '%s\n' 'META_CLINIC_DISCONNECTED_ENTRYPOINT: hosted scripts disabled' >&2
exit 1
# Certbot calls this only after successful issuance/renewal. Never print keys.
set -euo pipefail
/usr/sbin/nginx -t
/usr/bin/systemctl reload nginx.service
