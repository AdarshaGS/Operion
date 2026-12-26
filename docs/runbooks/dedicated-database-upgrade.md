# Runbook: move one school to a dedicated database

Moves one organisation from the **shared school DB** (`operion_school`, all schools' rows tagged `organisation_id`) to its own **dedicated school DB** in MySQL. Routing is per organisation, read from the platform DB (`operion_platform`).

Placeholders used below: `<ORG_ID>` (organisation id), `<DB_NAME>` (dedicated database name, e.g. `operion_school_<slug>`), `<SHARED_DB>` = `operion_school`, `<PLATFORM_DB>` = `operion_platform`.

> Items marked **to confirm** are assumptions not yet verified in the code or by the team. Do not run a step marked to confirm until it is resolved.

## How routing works (reference)

| Piece | Where | Behaviour |
|---|---|---|
| Route row | `organisation_database` (platform DB) | `organisation_id` (PK, FK to `organisations.id`), `mode` SHARED or DEDICATED, `jdbc_url`, `username`, `password_enc` (encrypted by the app), `status` PROVISIONING, ACTIVE or UNAVAILABLE |
| No row | — | Uses `tenancy.default_mode` (default `SHARED`) |
| Master switch | Platform → Configurations → Tenancy, key `tenancy.dedicated.enabled` (default `false`) | Off: DEDICATED orgs get **HTTP 503**. They are never silently routed to shared. |
| Route cache | `tenancy.registry.cache_ttl_seconds` (default `60`) | Saving a platform config or the platform DB endpoints evicts it |
| Pool cap | `tenancy.pool.max_dedicated_pools` (default `20`), `tenancy.pool.max_size_per_org` (default `5`) | Limits open dedicated pools |
| Startup migration | `tenancy.migrate_on_startup` = `ALL` / `ACTIVE_ONLY` (default) / `NONE` | Runs school Flyway on dedicated DBs. A failing DB is marked UNAVAILABLE; the app keeps running. |
| Webhooks | Razorpay payments, email delivery receipts | Search shared first, then each ACTIVE dedicated DB |

**Not supported: reverse move (dedicated back into shared).** Ids would collide. Rollback is only possible before the shared rows are deleted (section 3).

## 1. When to use, prerequisites

Use this when a school has bought the dedicated tier and already has data in the shared DB. For a brand-new school with no data, use the platform API register flow instead (phase 5, see 2f).

Before starting, confirm all of the following:

- [ ] A MySQL database `<DB_NAME>` and an application user exist on the target server (to confirm: server host and version, must match the shared DB's MySQL version).
- [ ] The DB user can run Flyway migrations. The school baseline (`V1__school_baseline.sql`) runs `CREATE USER IF NOT EXISTS 'reporting_ro'` and `GRANT SELECT` on `reporting_*` views. So the migrating user needs `CREATE USER` and `GRANT OPTION`, **or** `reporting_ro` must already exist (to confirm: which option the team uses).
- [ ] Network access from the Operion app server to the new DB host, port 3306 (to confirm).
- [ ] Backups taken and verified for **both** `<SHARED_DB>` and `<PLATFORM_DB>` (use the built-in backup in `docs/setup/backup-and-recovery.md`, or a manual `mysqldump`). Note the backup timestamp.
- [ ] Maintenance window agreed with the school. Expected downtime: a few minutes to about 1 hour, depending on row count (to confirm: measure on a rehearsal copy).
- [ ] A rehearsal on a scratch copy has been run once (recommended).
- [ ] You have the platform admin login and `<ORG_ID>`:

```sql
-- Run against <PLATFORM_DB>
SELECT id, name, slug, status FROM organisations WHERE slug = '<SLUG>';
SELECT * FROM organisation_database WHERE organisation_id = <ORG_ID>;  -- expect no rows before the move
```

## 2. Steps

### (a) Announce and freeze the school

Stop writes to the school's data so nothing is written to the shared DB after the copy starts.

- Tell the school admin the window and that sign-in will be unavailable.
- **Freeze control: to confirm.** The platform config and `organisations.status` (VARCHAR(20)) exist, but the allowed status values and a "suspend sign-in" control were not confirmed. Options to choose from: (1) suspend or deactivate the organisation in the platform admin UI, if that blocks tenant sign-in; (2) stop the app for the window (affects all schools; only if no other option). Record which control you used.

```sql
-- Record the freeze in your change log. Do not change organisations.status by SQL unless the team confirms the values.
SELECT id, name, status, updated_at FROM organisations WHERE id = <ORG_ID>;
```

### (b) Create the empty DB and run school Flyway to the same version as shared

The dedicated DB must be at the **same Flyway version** as the shared DB. Do not hand-edit `flyway_schema_history`.

```sql
-- Run as admin on the target MySQL server
CREATE DATABASE `<DB_NAME>` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
-- Create the app user with the same grants the shared DB app user has (to confirm grant list).
```

Get the shared version:

```sql
-- Run against <SHARED_DB>
SELECT MAX(CAST(version AS UNSIGNED)) AS shared_version, COUNT(*) AS migrations
FROM flyway_schema_history WHERE success = 1;
```

Migrate the dedicated DB to that version. Choose one:

- **Option 1 (preferred, to confirm):** point a one-off app instance at `<DB_NAME>` with `tenancy.migrate_on_startup=ALL`, let it start, then stop it. Or use the platform "Test connection" / register flow (phase 5, see 2f).
- **Option 2 (to confirm):** a Flyway migrator run against the school migrations in `src/main/resources/db/migration/school` (classpath path `db/migration/school`).

Then verify the version matches:

```sql
-- Run against <DB_NAME>
SELECT MAX(CAST(version AS UNSIGNED)) AS dedicated_version, COUNT(*) AS migrations
FROM flyway_schema_history WHERE success = 1;
-- dedicated_version must equal shared_version, and migrations must be equal
```

If it does not match, stop. Do not continue until it matches.

### (c) Export the organisation's rows, table by table

**List tenant tables** (every table with `organisation_id`):

```sql
-- Run against <SHARED_DB>
SELECT TABLE_NAME
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = '<SHARED_DB>' AND COLUMN_NAME = 'organisation_id'
ORDER BY TABLE_NAME;
```

**List reference tables** (no `organisation_id`). These are shared reference data. Do **not** copy them blindly. Review each one first: a reference table may hold rows that only this school uses (to confirm).

```sql
-- Run against <SHARED_DB>
SELECT TABLE_NAME
FROM information_schema.TABLES
WHERE TABLE_SCHEMA = '<SHARED_DB>' AND TABLE_TYPE = 'BASE TABLE'
  AND TABLE_NAME NOT IN (
    SELECT TABLE_NAME FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = '<SHARED_DB>' AND COLUMN_NAME = 'organisation_id')
ORDER BY TABLE_NAME;
```

For each reference table, decide with the owner: (1) already seeded identically in the dedicated DB by Flyway (no copy), or (2) school-created rows that must be copied (add a dedicated export step and record it here).

**Export** each tenant table. Use one dump per table, with `--where` on `organisation_id`. Put the password in an option file (0600), not on the command line.

```bash
# ~/.operion-dump.cnf  (chmod 600)
# [client]
# user=<SHARED_DB_USER>
# password=<PASSWORD>
# host=<SHARED_HOST>

ORG_ID=<ORG_ID>
OUT=/srv/operion/exports/org-<ORG_ID>-$(date +%Y%m%d-%H%M)
mkdir -p "$OUT"

# Repeat for every table from the list above (or loop over a file of table names)
mysqldump --defaults-extra-file=~/.operion-dump.cnf \
  --single-transaction --no-tablespaces --set-gtid-purged=OFF \
  --no-create-info --skip-triggers \
  --where="organisation_id=${ORG_ID}" \
  <SHARED_DB> <TABLE_NAME> > "$OUT/<TABLE_NAME>.sql"
```

Notes:

- `mysqldump --where` fails for a table without `organisation_id`. Only run it on tables from the tenant list.
- Dump the whole set inside one consistent snapshot if possible. With `--single-transaction` each table is a snapshot, so the freeze in (a) must hold for the whole export.
- Record row counts from the same run (step e).

**Load order and FKs:** the import runs with foreign key checks off, so table order does not matter for loading. Ids are global auto-increment in the shared DB, so copied rows keep their ids and stay unique.

### (d) Import

```bash
# Load all dumps into the dedicated DB in one session with FK checks off
(echo 'SET FOREIGN_KEY_CHECKS=0;'
 for f in "$OUT"/*.sql; do cat "$f"; done
 echo 'SET FOREIGN_KEY_CHECKS=1;') \
| mysql --defaults-extra-file=~/.operion-dump-dedicated.cnf <DB_NAME>
```

- Use a separate option file for the dedicated server (to confirm host and user).
- If the import errors, fix the cause and re-import into an emptied copy. Do not leave partial rows. To empty, drop and recreate `<DB_NAME>` and re-run (b).
- After import, verify the auto-increment counters are above the max id of each table (InnoDB moves them on explicit inserts; check anyway, to confirm).

### (e) Verify row counts

Compare per-table counts for the org between shared and dedicated. Run the query on each side, then diff.

```sql
-- Run on <SHARED_DB> and on <DB_NAME> with the same table list. Repeat per table.
SELECT '<TABLE_NAME>' AS table_name, COUNT(*) AS rows_for_org
FROM <TABLE_NAME> WHERE organisation_id = <ORG_ID>;
```

Generate the full query from the list of tenant tables:

```sql
-- Run against <SHARED_DB>; copy the output and run it on both sides
SELECT GROUP_CONCAT(
  CONCAT('SELECT ''', TABLE_NAME, ''' AS t, COUNT(*) AS n FROM `', TABLE_NAME,
         '` WHERE organisation_id = <ORG_ID>')
  SEPARATOR ' UNION ALL ') AS count_sql
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = '<SHARED_DB>' AND COLUMN_NAME = 'organisation_id';
-- GROUP_CONCAT truncates at group_concat_max_len (default 1024 bytes). Run
-- SET SESSION group_concat_max_len = 1000000; first, or use the table list instead.
```

Counts must be equal for every table. Any difference: stop, do not unfreeze.

Then spot-check with the app after the route is set (step g): log in as the school admin, open the student list, a fee receipt, and an attendance register. Compare with the shared DB view taken before the freeze.

### (f) Create the route row (platform DB)

Set the route: `mode = DEDICATED`, `status = ACTIVE`, the JDBC URL and user for `<DB_NAME>`, and the password.

**Do not hand-write `password_enc` with SQL.** The password is encrypted by the app. Use the platform API instead. It is being built (phase 5); the endpoints are:

| Call | Purpose |
|---|---|
| `GET /api/v1/platform/organisations/<ORG_ID>/database` | Read current route |
| `POST /api/v1/platform/organisations/<ORG_ID>/database/test-connection` | Test DB reachability and credentials |
| `PUT /api/v1/platform/organisations/<ORG_ID>/database` | Register: migrates and activates |
| `POST /api/v1/platform/organisations/<ORG_ID>/database/retry-migration` | Retry a failed migration |
| `DELETE /api/v1/platform/organisations/<ORG_ID>/database` | Switch back to shared. Only allowed when status is not ACTIVE. |

Problem to resolve before the runbook can be used as written: **`PUT register` is refused for organisations that already have data in the shared DB, and that is exactly this case.** No override path exists yet. **To confirm:** how the team will register an existing school (a new admin action, a flag on the request, or an import tool). Until then, the route row cannot be created through the API for this school.

Direct SQL (not for `password_enc`), only if the team confirms it is acceptable and the password is supplied already encrypted by the app:

```sql
-- Run against <PLATFORM_DB>. Only after the team confirms; password_enc must come from the app.
INSERT INTO organisation_database
  (organisation_id, mode, jdbc_url, username, password_enc, status, created_at, updated_at)
VALUES
  (<ORG_ID>, 'DEDICATED', 'jdbc:mysql://<HOST>:3306/<DB_NAME>', '<DB_USER>', '<ENCRYPTED_VALUE_FROM_APP>', 'PROVISIONING', NOW(6), NOW(6));
-- Flip to ACTIVE only after the connection test passes:
UPDATE organisation_database SET status = 'ACTIVE', updated_at = NOW(6) WHERE organisation_id = <ORG_ID>;
```

Start with `PROVISIONING`. Only set `ACTIVE` after the connection test passes.

### (g) Turn on the master switch and clear the cache

Check the switch. It must be `true` for DEDICATED orgs to be served.

```sql
-- Run against <PLATFORM_DB>. Column names and value format to confirm.
SELECT module, name, value, enabled FROM platform_configurations WHERE name IN ('tenancy.dedicated.enabled', 'tenancy.migrate_on_startup', 'tenancy.registry.cache_ttl_seconds');
```

Set it to `true` in **Platform → Configurations → Tenancy** (preferred, so the save evicts the cache). If you must use SQL, the config must be re-read, so either wait the TTL (default 60 s) or restart the app (to confirm which the team uses).

Wait the TTL (default 60 s) or confirm the cache was evicted.

### (h) Unfreeze and smoke test

Reverse the freeze from (a). Then test in this order:

1. School admin login works (served from the dedicated DB).
2. A fee payment link opens and a payment can be started (Razorpay sandbox or the agreed test mode, to confirm).
3. A test email goes out and its delivery receipt is recorded (webhook path: shared first, then dedicated).
4. A write works: create one test record, then delete it (per the team's test data rule, to confirm).
5. Check the app log for errors from the tenancy registry and migrations.

If any step fails, go to section 3 before the school is working on the dedicated DB for long.

### (i) Keep shared rows, then delete them later

- Leave the org's rows in the shared DB untouched for the agreed period (suggested: 2 weeks, to confirm). They are the rollback source.
- After the period, delete them in a **separate, reviewed change**. Do this table by table, child tables first, in a transaction where possible. Do not run it in the same window as the move.

```sql
-- Run against <SHARED_DB> only in the separate reviewed change, after backups are verified.
-- Build the list from section (c) and delete child tables before parents.
DELETE FROM <TABLE_NAME> WHERE organisation_id = <ORG_ID>;
```

Take a backup of `<SHARED_DB>` before running the delete.

## 3. Rollback

**Rollback is only possible before the shared rows are deleted (step i).** After that, the shared DB has no copy.

**Data loss warning:** any data written to the dedicated DB after cutover (step h) is **lost** on rollback unless it is exported and re-imported to shared by hand. Roll back as early as possible.

Rollback steps:

1. Freeze the school again (as in (a)).
2. Switch the route back to shared. **To confirm:** the admin action. The `DELETE` endpoint refuses ACTIVE rows, so the status must first move to a non-ACTIVE value (UNAVAILABLE or similar). Then `DELETE` removes the route row, and routing falls back to `tenancy.default_mode` (SHARED).

   ```sql
   -- Run against <PLATFORM_DB> only if the team confirms this is the path; prefer the admin action.
   UPDATE organisation_database SET status = 'UNAVAILABLE', updated_at = NOW(6) WHERE organisation_id = <ORG_ID>;
   -- Then: DELETE /api/v1/platform/organisations/<ORG_ID>/database
   ```

3. Check the route is gone or not ACTIVE and wait the TTL (default 60 s).
4. Unfreeze and smoke test as in (h).
5. Data written to the dedicated DB after cutover: export it (section (c) queries, against `<DB_NAME>`) and decide with the school whether to re-import to shared. Record what was lost or re-imported.

## 4. Troubleshooting

| Symptom | Likely cause | Check and fix |
|---|---|---|
| School gets HTTP 503 | `tenancy.dedicated.enabled` is `false` | Turn it on (2g). This is the expected behaviour: DEDICATED orgs are never sent to shared. |
| School gets HTTP 503 | Route row status is not ACTIVE (PROVISIONING or UNAVAILABLE) | `SELECT status FROM organisation_database WHERE organisation_id = <ORG_ID>;` Fix the cause, then set ACTIVE (2f) or retry the migration. |
| School gets HTTP 503 | DB unreachable or wrong credentials | Run `test-connection` from the platform API. Check host, port 3306, firewall, user grants. |
| School gets HTTP 503 | Pool cap reached (`tenancy.pool.max_dedicated_pools`, default 20) | Check the platform config value. Raise it or close unused pools (to confirm the pool-release step). |
| Migration fails on `CREATE USER` or `GRANT` | Migrating user lacks `CREATE USER` / `GRANT OPTION` | Grant those to the migrating user, or create `reporting_ro` first and re-run. Then `retry-migration`. |
| Migration fails on other statements | Schema differs from shared | Check `flyway_schema_history` on both sides (2b). Do not edit the history table by hand. |
| DB marked UNAVAILABLE after startup | `tenancy.migrate_on_startup` failed on this DB; app kept running | Read the app log for the migration error. Fix, then `retry-migration`. |
| Webhook (payment or email receipt) not credited | Webhooks search shared first, then each ACTIVE dedicated DB | Check the route is ACTIVE. Check the webhook payload's org id (to confirm how the org is matched). Re-deliver from the gateway after the fix. |
| Reports for the school show nothing | Reporting per dedicated DB is still being built | Known gap, to confirm the state of this work. Do not claim reports work on dedicated DBs. |

## Open items (to confirm)

1. Freeze control: which platform action suspends sign-in for one organisation, and the allowed `organisations.status` values (2a).
2. Migration of an existing school: how to register an org with shared data, since `PUT register` refuses it (2f).
3. Exact `platform_configurations` column values for boolean and choice settings, and whether saving by SQL evicts the cache (2g).
4. Which DB user migrates the dedicated DB, and whether `reporting_ro` is pre-created (1).
5. Grant list for the app user on `<DB_NAME>` (2b).
6. Reference-table review: which shared reference tables hold school-only rows (2c).
7. Rollback admin action and status value to use before `DELETE` (3).
8. Pool release step for the `max_dedicated_pools` cap (4).
9. Reporting on dedicated DBs (not built yet) (4).
10. Retention period for shared rows (2 weeks suggested) (2i).
11. Expected downtime and row-count measurement (1).
12. Encryption key handling for `password_enc` (2f).
