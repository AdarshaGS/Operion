#!/usr/bin/env bash
# Restores a backup made by backup.sh. DESTRUCTIVE: drops and recreates operion_school and operion_platform.
# Usage: deploy/restore.sh /var/backups/operion/operion-20261222-020000   (a backup folder)
#    or: deploy/restore.sh <school.sql.gz> <platform.sql.gz>
# Uploads are restored too when the folder contains uploads.tar.gz (set SKIP_UPLOADS=1 to skip).
# Set ASSUME_YES=1 to skip the prompt.
set -euo pipefail

DEPLOY_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="${DEPLOY_DIR}/.env"
COMPOSE=(docker compose -f "${DEPLOY_DIR}/docker-compose.prod.yml" --env-file "${ENV_FILE}")

[ -f "${ENV_FILE}" ] || { echo "ERROR: ${ENV_FILE} not found" >&2; exit 1; }

UPLOADS=""
case $# in
  1) [ -d "$1" ] || { echo "ERROR: $1 is not a backup folder" >&2; exit 1; }
     SCHOOL="$1/school.sql.gz"; PLATFORM="$1/platform.sql.gz"
     [ -f "$1/uploads.tar.gz" ] && UPLOADS="$1/uploads.tar.gz" ;;
  2) SCHOOL="$1"; PLATFORM="$2" ;;
  *) echo "Usage: $0 <backup-folder> | $0 <school.sql.gz> <platform.sql.gz>" >&2; exit 2 ;;
esac
[ "${SKIP_UPLOADS:-0}" = "1" ] && UPLOADS=""

for f in "${SCHOOL}" "${PLATFORM}" ${UPLOADS:+"${UPLOADS}"}; do
  [ -f "$f" ] || { echo "ERROR: missing file $f" >&2; exit 1; }
  gzip -t "$f" || { echo "ERROR: $f is not valid gzip" >&2; exit 1; }
done

echo "This will ERASE the current operion_school and operion_platform databases"
echo "${UPLOADS:+and the uploads volume }and replace them with:"
echo "  ${SCHOOL}"; echo "  ${PLATFORM}"; [ -n "${UPLOADS}" ] && echo "  ${UPLOADS}"
if [ "${ASSUME_YES:-0}" != "1" ]; then
  read -r -p "Type RESTORE to continue: " answer
  [ "${answer}" = "RESTORE" ] || { echo "Aborted."; exit 1; }
fi

echo "Stopping backend ..."
"${COMPOSE[@]}" stop backend

mysql_root() { "${COMPOSE[@]}" exec -T mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot "$@"' sh "$@"; }

for pair in "operion_school:${SCHOOL}" "operion_platform:${PLATFORM}"; do
  db="${pair%%:*}"; file="${pair#*:}"
  echo "Restoring ${db} ..."
  mysql_root -e "DROP DATABASE IF EXISTS ${db}; CREATE DATABASE ${db} CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;"
  gunzip -c "${file}" | mysql_root "${db}"
done

# Dropping a database drops the grants on it; give the application user its rights back.
echo "Re-applying grants ..."
"${COMPOSE[@]}" exec -T mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot -e "
GRANT ALL PRIVILEGES ON operion_school.* TO \`$DB_USERNAME\`@\`%\` WITH GRANT OPTION;
GRANT ALL PRIVILEGES ON operion_platform.* TO \`$DB_USERNAME\`@\`%\`;
FLUSH PRIVILEGES;"'

if [ -n "${UPLOADS}" ]; then
  echo "Restoring uploads ..."
  "${COMPOSE[@]}" run --rm --no-deps -T -v "$(cd "$(dirname "${UPLOADS}")" && pwd):/restore:ro" --user root --entrypoint sh backend \
    -c "find /app/data -mindepth 1 -delete && tar -C /app/data -xzf /restore/$(basename "${UPLOADS}") && chown -R operion:operion /app/data"
fi

echo "Starting backend ..."
"${COMPOSE[@]}" start backend
echo "Restore complete. Check: docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env logs -f backend"
