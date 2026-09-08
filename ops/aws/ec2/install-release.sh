#!/bin/bash
printf '%s\n' 'META_CLINIC_DISCONNECTED_ENTRYPOINT: hosted scripts disabled' >&2
exit 1
# SSM installs an API/web digest pair. Both must be verified before promotion.
set -euo pipefail
umask 077
[ -f /etc/meta_clinic/bootstrap-ready ] || { echo 'Bootstrap is not ready'; exit 1; }
# shellcheck source=/dev/null
source /etc/meta_clinic/config
mountpoint -q /srv/meta_clinic
# This host is administered through SSM; do not leave the AMI's SSH daemon listening.
systemctl mask --now sshd.service
image=${1:?API digest required}
web_image=${2:?Frontend digest required}
generation=${3:-0}
[[ "$generation" =~ ^[0-9]{1,18}$ ]] || exit 1
[[ "$image" == "$META_CLINIC_REPOSITORY"@sha256:* ]] || exit 1
[[ "${image##*@sha256:}" =~ ^[a-f0-9]{64}$ ]] || exit 1
[[ "$web_image" == "$META_CLINIC_REPOSITORY"@sha256:* ]] || exit 1
[[ "${web_image##*@sha256:}" =~ ^[a-f0-9]{64}$ ]] || exit 1
exec 9>/run/meta_clinic-release.lock
flock -n 9 || { echo 'Another release is running'; exit 1; }
previous_generation=$(cat /etc/meta_clinic/release-generation 2>/dev/null || echo 0)
if [ "$generation" -gt 0 ] && [ "$generation" -le "$previous_generation" ]; then
  echo 'Stale or already applied release; no changes made'
  exit 1
fi
# Preserve enough space to pull the candidate and make a database backup.
[ "$(df -Pk / | awk 'NR == 2 {print $4}')" -ge 1048576 ] || { echo 'Root disk needs at least 1 GiB free'; exit 1; }
db_kib=$(du -sk /srv/meta_clinic/postgres 2>/dev/null | cut -f1 || true)
[ "$(df -Pk /srv/meta_clinic | awk 'NR == 2 {print $4}')" -ge "$(( ${db_kib:-0} + 102400 ))" ] || { echo 'Data disk needs room for a backup plus 100 MiB'; exit 1; }

# The short-lived ECR token is piped directly to Docker and kept on host tmpfs.
docker_config=$(mktemp -d /run/meta_clinic-registry.XXXXXX)
trap 'rm -rf "$docker_config"' EXIT
registry=${META_CLINIC_REPOSITORY%%/*}
aws ecr get-login-password | docker --config "$docker_config" login \
  --username AWS --password-stdin "$registry" >/dev/null
docker --config "$docker_config" pull "$image"
docker --config "$docker_config" pull "$web_image"
rm -rf "$docker_config"

install -d -m 700 /etc/meta_clinic/tls
if [ ! -f /etc/meta_clinic/tls/localhost.crt ]; then
  # Private key stays on the encrypted root volume. Export ONLY localhost.crt.
  openssl req -x509 -newkey rsa:3072 -sha256 -nodes -days 90 \
    -keyout /etc/meta_clinic/tls/localhost.key -out /etc/meta_clinic/tls/localhost.crt \
    -subj '/CN=localhost' -addext 'subjectAltName=DNS:localhost,IP:127.0.0.1' \
    -addext 'basicConstraints=critical,CA:FALSE' 2>/dev/null
fi
# Initial placeholders keep nginx configuration valid until ExecStartPost
# resolves both container addresses. Subsequent restarts refresh each address.
install -d -m 700 /etc/meta_clinic/upstreams
for component in api web; do
  if [ ! -f "/etc/meta_clinic/upstreams/$component.conf" ]; then
    printf 'server 127.0.0.1:9;\n' > "/etc/meta_clinic/upstreams/$component.conf"
  fi
done
nginx -t

# Legacy hosts must complete the explicit offline cutover before normal releases.
if [ -f /srv/meta_clinic/storage/production.sqlite3 ] && [ ! -f /etc/meta_clinic/postgres-cutover-verified ]; then
  echo 'Legacy SQLite data exists: complete the documented verified cutover first'; exit 1
fi
systemctl stop meta_clinic-clinic-worker.service || true
systemctl stop meta_clinic-web.service meta_clinic-api.service || true
systemctl daemon-reload
systemctl enable --now meta_clinic-postgres.service
release=$(date -u +%Y%m%dT%H%M%SZ)
/usr/local/sbin/meta_clinic-postgres backup "/srv/meta_clinic/backups/before-$release.dump"
install -d -m 700 /run/meta_clinic
# Prepare runtime secrets without starting a server or changing the saved image.
/usr/local/sbin/meta_clinic-run prepare
/usr/local/sbin/meta_clinic-postgres migrate "$image"
if [ -f /etc/meta_clinic/image ]; then
  cp /etc/meta_clinic/image "/srv/meta_clinic/backups/before-$release.image"
fi
if [ -f /etc/meta_clinic/web-image ]; then
  cp /etc/meta_clinic/web-image "/srv/meta_clinic/backups/before-$release.web-image"
fi
printf '%s\n' "$image" > /etc/meta_clinic/image
printf '%s\n' "$web_image" > /etc/meta_clinic/web-image
systemctl daemon-reload
systemctl enable --now meta_clinic-api.service meta_clinic-web.service nginx.service
systemctl restart nginx.service
for _attempt in $(seq 1 45); do
  if curl --fail --silent --cacert /etc/meta_clinic/tls/localhost.crt \
      https://localhost:8443/up >/dev/null && curl --fail --silent --cacert /etc/meta_clinic/tls/localhost.crt https://localhost:8443/health >/dev/null; then
    if ! docker exec -e META_CLINIC_EXPECTED_ENVIRONMENT="$META_CLINIC_ENVIRONMENT" meta_clinic-api ./bin/rails runner 'raise "Wrong deployment" unless Rails.env.production? && ENV.fetch("APP_DEPLOYMENT_ENV") == ENV.fetch("META_CLINIC_EXPECTED_ENVIRONMENT"); raise "Demo enabled" if ENV["APP_DEPLOYMENT_ENV"] == "production" && DemoContent.enabled?; raise "Invalid database" unless ActiveRecord::Base.connection.adapter_name == "PostgreSQL" && ActiveRecord::Base.connection.select_value("SELECT current_user") == "meta_clinic_runtime"' >/dev/null 2>&1; then
      systemctl stop meta_clinic-clinic-worker.service || true
      systemctl stop meta_clinic-web.service meta_clinic-api.service
      echo 'Release database/environment verification failed; app stopped'
      exit 1
    fi
    if ! systemctl enable --now meta_clinic-clinic-worker.service || ! systemctl is-active --quiet meta_clinic-clinic-worker.service; then
      systemctl stop meta_clinic-clinic-worker.service || true
      systemctl stop meta_clinic-web.service meta_clinic-api.service
      echo 'Release worker startup failed; app stopped'
      exit 1
    fi
    [ "$generation" -eq 0 ] || printf '%s\n' "$generation" > /etc/meta_clinic/release-generation
    printf '%s\n' "$image" > /etc/meta_clinic/verified-image
    printf '%s\n' "$web_image" > /etc/meta_clinic/verified-web-image
    echo 'Private HTTPS, database and deployment-policy checks passed.'
    exit 0
  fi
  sleep 2
done
systemctl stop meta_clinic-clinic-worker.service || true
systemctl stop meta_clinic-web.service meta_clinic-api.service
echo 'Release health check failed; app stopped. Inspect sanitized diagnostics; do not blindly roll back a migrated database.'
exit 1
