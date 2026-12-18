# MGT Database Integrity and Dependency Report

## Current chain
1. Compose defines PostgreSQL 17, database `mgt_drop_dash`, bootstrap role `mgt_bootstrap`, migration role `mgt_migrator`, runtime role `mgt_app`, loopback port `55432`, and dedicated volume `mgt_drop_dash_postgres_data`.
2. The first-run bootstrap script creates restricted roles; the following SQL bootstrap creates `public.schema_migrations` under `mgt_migrator`.
3. `scripts/migrate.mjs` loads `.env` through the npm script, validates the exact endpoint and migration password, checks connected database owner/role attributes/PostgreSQL 17/private server address/internal port, validates ledger ownership and checksums, and applies pending migrations transactionally.
4. Migration `0001_foundation_metadata.sql` creates `public.system_metadata` and writes MGT application identity.

Only one migration exists; no cross-migration dependency graph is present. There are no business tables, foreign keys, business constraints, RLS policies, triggers or database functions. No live integrity query could be executed.

## Important findings
**Initial audit finding — remediated in source, live verification pending:** the original `POSTGRES_USER=mgt_app` arrangement made the runtime identity a bootstrap superuser. The new source configuration separates bootstrap, migration and runtime roles; live role grants still require PostgreSQL verification.

**Initial audit finding — remediated in source, live verification pending:** the runner now checks the exact host-side port `55432`, database, owner, migration role, non-superuser role attributes, PostgreSQL 17, private/loopback server address and Docker internal port `5432`.

**Initial audit finding — remediated in source:** database npm scripts now use Node 22 `--env-file-if-exists=.env` and the URL password must match `MGT_DB_MIGRATION_PASSWORD`.

**MEDIUM — ledger creation duplication:** bootstrap and runner both create the ledger with `IF NOT EXISTS`; both paths now create it as `mgt_migrator`, but ownership and privileges still need live verification.

No business schema should be implemented until the local DB, role model and connection guard are verified.

## Remediation execution update — 2026-12-12

The source configuration now provisions three distinct identities: `mgt_bootstrap` (initialization/admin), `mgt_migrator` (database owner and migration DDL identity), and `mgt_app` (non-superuser runtime identity). The migration ledger is created under `mgt_migrator`. The migration runner now requires the host endpoint `127.0.0.1:55432`, database `mgt_drop_dash`, role `mgt_migrator`, and a PostgreSQL 17 server identity. It checks the connected server address is private/loopback and its internal port is 5432. This distinction is intentional: Docker port publishing forwards host `127.0.0.1:55432` to container `:5432`, so the server-side address/port cannot truthfully be expected to equal the host-side endpoint.

No live database was available in this execution environment. Role grants, migration ledger ownership, live catalog, migration checksums against a running server, and persistence across restart remain **BLOCKED** pending execution with Docker/PostgreSQL.
