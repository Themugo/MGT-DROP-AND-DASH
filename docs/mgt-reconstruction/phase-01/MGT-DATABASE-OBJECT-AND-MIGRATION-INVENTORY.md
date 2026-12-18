# MGT Database Object and Migration Inventory

**Evidence boundary:** Docker, PostgreSQL server/client, `pg_ctl` and `initdb` are unavailable. The database was not started. This is a source-defined SQL inventory, not a live catalog.

| Object | Source-defined count | Evidence |
|---|---:|---|
| Migration files | 1 | `database/migrations/0001_foundation_metadata.sql` |
| Bootstrap files | 2 | `database/bootstrap/000-create-mgt-roles.sh`; `database/bootstrap/001-create-migration-ledger.sql` |
| Tables | 2 | `schema_migrations`, `system_metadata` |
| Explicit primary keys | 2 | `version`, `key` |
| Foreign keys / extra unique / check constraints | 0 / 0 / 0 | None declared |
| Explicit secondary indexes | 0 | None declared |
| Views / materialized views | 0 / 0 | None declared |
| Functions / procedures / triggers | 0 / 0 / 0 | None declared |
| RLS policies | 0 | None declared |
| Extensions / seed files | 0 / 0 | None declared |

## Source-defined tables
`public.schema_migrations`: `version text PRIMARY KEY`, `checksum_sha256 char(64) NOT NULL`, `applied_at timestamptz NOT NULL DEFAULT now()`. Created by bootstrap SQL and defensively by migration runner.

`public.system_metadata`: `key text PRIMARY KEY`, `value text NOT NULL`, `updated_at timestamptz NOT NULL DEFAULT now()`. Created by migration 0001, which upserts `application_identity = mgt-drop-dash`.

Applied/pending/failed migration status, live checksums and actual catalog objects are UNKNOWN because there is no running database.


## Remediation role model (source-defined; live status blocked)
- `mgt_bootstrap`: first-initialization superuser, not used by application requests.
- `mgt_migrator`: non-superuser database owner and controlled migration identity.
- `mgt_app`: non-superuser runtime identity with no database/schema creation privileges.

`database/maintenance/001-transition-existing-volume-roles.sql` provides a non-destructive transition for an existing MGT volume from the original `mgt_app` bootstrap-superuser arrangement. `002-verify-mgt-role-privileges.sql` provides SQL assertions for the expected grants. Neither script has been executed because PostgreSQL is unavailable. The bootstrap files apply only to a fresh empty volume.
