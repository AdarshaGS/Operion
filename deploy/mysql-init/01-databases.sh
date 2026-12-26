#!/bin/bash
# Runs ONCE, only when the MySQL data volume is empty (first start). Editing it later has no effect on an existing
# volume; change users/grants by hand with `docker compose exec mysql mysql -uroot -p` instead.
set -euo pipefail

: "${MYSQL_ROOT_PASSWORD:?}" "${DB_USERNAME:?}" "${DB_PASSWORD:?}" "${REPORTING_DB_PASSWORD:?}"

# The SQL goes in through stdin (not the command line). Passwords come from the container environment and are placed
# inside single quotes, so they must not contain a single quote or backslash (the README generates hex passwords).
mysql -uroot -p"${MYSQL_ROOT_PASSWORD}" <<SQL
CREATE DATABASE IF NOT EXISTS operion_school   CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE DATABASE IF NOT EXISTS operion_platform CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- Application user: full rights on the two databases only. GRANT OPTION and CREATE USER are required because the
-- school baseline migration runs CREATE USER IF NOT EXISTS 'reporting_ro' and GRANT SELECT on the reporting views.
CREATE USER IF NOT EXISTS '${DB_USERNAME}'@'%' IDENTIFIED BY '${DB_PASSWORD}';
GRANT ALL PRIVILEGES ON operion_school.*   TO '${DB_USERNAME}'@'%' WITH GRANT OPTION;
GRANT ALL PRIVILEGES ON operion_platform.* TO '${DB_USERNAME}'@'%';
GRANT CREATE USER ON *.* TO '${DB_USERNAME}'@'%';

-- Pre-create reporting_ro with the real password so the migration's published default password is never used.
-- It gets no privileges here; the migrations grant it SELECT on the reporting_* views only.
CREATE USER IF NOT EXISTS 'reporting_ro'@'%' IDENTIFIED BY '${REPORTING_DB_PASSWORD}';
FLUSH PRIVILEGES;
SQL
