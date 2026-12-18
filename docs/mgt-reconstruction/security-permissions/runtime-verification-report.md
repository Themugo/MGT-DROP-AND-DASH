# Runtime verification report

## Targets

| Target | Reachable here | 0007 applied | Tested |
|---|---|---|---|
| Disposable PostgreSQL 17.12 container `mgt-phase8-disposable-pg` (volume `mgt_phase8_disposable_pgdata`, 127.0.0.1:55432/mgt_drop_dash) | Yes | Yes | Yes. Full integration suite, browser checks, fresh install, rollback, backup and restore |
| Scratch databases `mgt_phase8_fresh_check` and `mgt_phase8_restore_check`, inside the same disposable container | Yes | Fresh install / restore | Yes. Dropped after use |
| **Jimmy's persistent MGT database** (Docker volume on his machine) | **No** | **No** | **No** |

## How the disposable target was built

1. Downloaded PostgreSQL binaries were **not** used. An earlier attempt to run them was blocked by this environment's safety controls, and they were not used again.
2. `dockerd` was started inside this cloud container, and the official `postgres:17-alpine` image was pulled.
3. The container was created with:
   - its own new volume `mgt_phase8_disposable_pgdata` (never the persistent volume name);
   - a port bound only to 127.0.0.1:55432;
   - `no-new-privileges`;
   - the project's own `database/bootstrap` scripts mounted, which created `mgt_bootstrap`, `mgt_migrator` and `mgt_app` with random passwords. The passwords are stored outside the repository, mode 600, and are not part of any deliverable.
4. Migrations 0001–0006 were applied with `scripts/migrate.mjs`, the baseline was measured, and then 0007 was applied with the same runner.
5. The database was marked with `system_metadata.disposable_security_test_target='true'`, so the destructive-fixture suites can run only there.

No destructive Docker command was run against any volume. The persistent volume does not exist in this environment.

## Identity checks at runtime

- The API refuses to start unless it is connected as `mgt_app` to 127.0.0.1:55432/mgt_drop_dash on PostgreSQL 17. The log showed "MGT runtime database identity verified."
- Roles (`evidence/post-phase8-inventory.json`):
  - `mgt_app`: not superuser, no BYPASSRLS, no CREATEROLE or CREATEDB;
  - `mgt_migrator`: not superuser, no BYPASSRLS, owns every table, never used by the API;
  - `mgt_bootstrap`: superuser, used only for container bootstrap and scratch database creation.
- `mgt_migrator` stays separate from application execution. The API rejects any role but `mgt_app`, and the migration runner rejects any role but `mgt_migrator`.

## Verified at runtime on the disposable target

- RLS active: 65 tables, 198 policies, exercised as `mgt_app`. No context gives zero rows.
- Customer isolation, branch isolation, RBAC, financial controls, session controls and audit. The integration suite passed 123/123.
- Frontend session expiry and permission-aware actions in real Chrome: 5/5.
- Migration upgrade, fresh install, rollback and re-apply.
- Backup and restore with identical data and posture.
- Business workflows still work: laundry intake→ready, dispatch, quote and support, reports and export audit, reschedule and cancel.

## Not verified (blocked)

- **Persistent target.** The migration, the API cut-over, and smoke tests on real data. That needs Jimmy's machine, a verified backup and his explicit go-ahead (procedure in `migration-report.md`).
- **Production runtime.** HTTPS termination, `Secure` cookies, `NODE_ENV=production` with mock payments disabled, process supervision, log shipping.

Because the persistent and production targets are unverified, this phase does **not** claim production security acceptance.
