#!/usr/bin/env bash
# Backs up both databases and the uploads volume. Run from anywhere; designed for cron (see README.md).
# Output: $BACKUP_DIR/operion-<timestamp>/{school.sql.gz,platform.sql.gz,uploads.tar.gz}
# Exits non-zero on any failure (a failed backup folder is removed so it is never mistaken for a good one).
set -euo pipefail

DEPLOY_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="${DEPLOY_DIR}/.env"
COMPOSE=(docker compose -f "${DEPLOY_DIR}/docker-compose.prod.yml" --env-file "${ENV_FILE}")

[ -f "${ENV_FILE}" ] || { echo "ERROR: ${ENV_FILE} not found" >&2; exit 1; }

# Read only the few settings we need (do not source the whole file: values may contain shell characters).
env_get() { grep -E "^$1=" "${ENV_FILE}" | tail -n1 | cut -d= -f2- || true; }
BACKUP_DIR="${BACKUP_DIR:-$(env_get BACKUP_DIR)}"; BACKUP_DIR="${BACKUP_DIR:-/var/backups/operion}"
BACKUP_KEEP="${BACKUP_KEEP:-$(env_get BACKUP_KEEP)}"; BACKUP_KEEP="${BACKUP_KEEP:-14}"
BACKUP_S3_BUCKET="${BACKUP_S3_BUCKET:-$(env_get BACKUP_S3_BUCKET)}"
BACKUP_S3_PREFIX="${BACKUP_S3_PREFIX:-$(env_get BACKUP_S3_PREFIX)}"; BACKUP_S3_PREFIX="${BACKUP_S3_PREFIX:-operion}"

STAMP="$(date +%Y%m%d-%H%M%S)"
TARGET="${BACKUP_DIR}/operion-${STAMP}"
mkdir -p "${BACKUP_DIR}"
umask 077
mkdir "${TARGET}"
trap 'rc=$?; if [ $rc -ne 0 ]; then echo "BACKUP FAILED (exit $rc) - removing ${TARGET}" >&2; rm -rf "${TARGET}"; fi' EXIT

dump() { # $1 = database name, $2 = output file
  # MYSQL_PWD is set inside the container from its own environment, so the password is never on a command line.
  "${COMPOSE[@]}" exec -T mysql sh -c \
    'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysqldump -uroot --single-transaction --routines --triggers --no-tablespaces --set-gtid-purged=OFF "$0"' "$1" \
    | gzip > "$2"
}

echo "Dumping operion_school ..."
dump operion_school "${TARGET}/school.sql.gz"
echo "Dumping operion_platform ..."
dump operion_platform "${TARGET}/platform.sql.gz"

echo "Archiving uploads ..."
"${COMPOSE[@]}" exec -T backend tar -C /app/data -czf - . > "${TARGET}/uploads.tar.gz"

# Verify: valid gzip and the dump finished (mysqldump writes this trailer only on success).
for f in school platform; do
  gzip -t "${TARGET}/${f}.sql.gz"
  gunzip -c "${TARGET}/${f}.sql.gz" | tail -n 5 | grep -q "Dump completed" \
    || { echo "ERROR: ${f} dump looks incomplete" >&2; exit 1; }
done
gzip -t "${TARGET}/uploads.tar.gz"

if [ -n "${BACKUP_S3_BUCKET}" ]; then
  command -v aws >/dev/null || { echo "ERROR: BACKUP_S3_BUCKET is set but the aws CLI is not installed" >&2; exit 1; }
  echo "Uploading to s3://${BACKUP_S3_BUCKET}/${BACKUP_S3_PREFIX}/operion-${STAMP}/ ..."
  aws s3 cp --recursive --only-show-errors "${TARGET}" "s3://${BACKUP_S3_BUCKET}/${BACKUP_S3_PREFIX}/operion-${STAMP}/"
fi

# Keep only the newest BACKUP_KEEP local backups.
# shellcheck disable=SC2012
ls -1dt "${BACKUP_DIR}"/operion-* | tail -n +"$((BACKUP_KEEP + 1))" | while read -r old; do rm -rf "${old}"; done

trap - EXIT
echo "Backup OK: ${TARGET}"
