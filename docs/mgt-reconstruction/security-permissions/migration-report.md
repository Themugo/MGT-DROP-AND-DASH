# Migration report: 0007_phase8_security_controls.sql

## Summary

| Item | Value |
|---|---|
| File | `database/migrations/0007_phase8_security_controls.sql` |
| Kind | Additive security migration. No table created or dropped. No business, customer, financial, staff or audit row updated, deleted or truncated. |
| Historical migrations | 0001–0006 **unchanged** (static verifier: 6/6 checksums match the Phase 8 baseline; `git diff 7ade744 -- database/migrations/000[1-6]*` is empty) |
| Rollback | `database/rollback/0007_phase8_security_controls.rollback.sql` (migrator-only, non-destructive, generated from the measured baseline catalogue) |
| Applied to disposable target | **Yes**: `mgt-phase8-disposable-pg`, PostgreSQL 17.12, through `scripts/migrate.mjs` as `mgt_migrator` |
| Applied to Jimmy's persistent target | **No.** It is not reachable from this environment, and applying it needs his explicit authorization after a verified backup (see "Applying to the persistent target") |

## Contents (by section of the file)

1. **Audit enrichment.** `audit_events` gains `actor_roles`, `branch_id` and `outcome` (with a CHECK), plus two indexes. Existing rows keep their defaults: `'{}'`, NULL and `success`.
2. **Canonical permission `refund.approve`.** Inserted into `staff_permissions` and granted to SUPER_ADMIN, BUSINESS_ADMIN and FINANCE_OFFICER with `ON CONFLICT DO NOTHING`.
3. **Context helpers.** `mgt_ctx*` and `mgt_staff_branch_visible`.
4. **Integrity triggers.** Context-column allow-list, owner reassignment, invoice, payment, refund and provider-event integrity, and security-change audit.
5. **Constraint `refunds_approver_differs_chk`.** Added **NOT VALID**, so historical rows are not re-validated or rewritten.
6. **Privileges.**
   - DELETE, TRUNCATE, REFERENCES and TRIGGER revoked from `mgt_app`.
   - Writes to the RBAC catalogue revoked.
   - UPDATE on role assignments revoked.
   - Writes to idempotency keys revoked.
   - Provider events limited to column-level UPDATE.
   - EXECUTE revoked from PUBLIC and `mgt_app`, and default privileges changed.
   - EXECUTE granted on the context helpers only.
   - `search_path` pinned on all routines.
   - One reviewed SECURITY DEFINER routine.
7. **RLS.** Enabled on 65 tables, with 198 policies.

The migration runner applies the file in one transaction, so any error rolls back the whole file.

## Lifecycle verification (disposable PostgreSQL 17 only)

| Step | Database | Result |
|---|---|---|
| Upgrade a populated database 0006→0007 | `mgt_drop_dash` (disposable) | Applied. The full suite then passed 123/123. |
| Fresh install 0001→0007 | `mgt_phase8_fresh_check` (scratch, dropped afterwards) | All 7 files applied in order, with `ON_ERROR_STOP` and one transaction per file |
| Fresh posture vs upgraded posture | — | **Identical** (`diff` of tables, RLS flags, grants, policies, routines, triggers and constraints) |
| Rollback | scratch | Succeeded. Posture after rollback == posture after 0006, apart from the kept `audit_events_outcome_check` |
| Re-apply after rollback | scratch | Succeeded. Posture == first apply |

Evidence: [`evidence/migration/posture_A_0006.txt`](evidence/migration/posture_A_0006.txt), `posture_B_0007.txt`, `posture_C_rollback.txt`, `posture_D_reapply.txt` and `posture_main.txt`.

The fresh-install check applied the same SQL files with `psql` as `mgt_migrator`, recording checksums in `schema_migrations`. It did not use `scripts/migrate.mjs`, because that runner deliberately accepts only `127.0.0.1:55432/mgt_drop_dash`. The upgrade path did use `scripts/migrate.mjs`.

## Backup and restore test

- `pg_dump -Fc` of the disposable `mgt_drop_dash`, as `mgt_migrator` (the owner, so RLS does not filter the dump): 577,002 bytes, SHA-256 `12deccc0…d715328`, 67 TABLE DATA entries.
- Restored with `pg_restore --exit-on-error` into the scratch database `mgt_phase8_restore_check`: exit 0.
- **Row counts and per-table content hashes are identical** for all 67 tables in `public`, including the migration ledger and system metadata. Each hash is an md5 of every row's text, ordered. 1,799 rows in total.
- **The security posture is identical** after restore (RLS flags, policies, grants, routines, triggers).
- RLS is active on the restored copy: with no context `mgt_app` sees 0 customers, and in system context it sees 17. `DELETE FROM audit_events` as `mgt_app` gives "permission denied".
- The scratch database and the dump file were removed afterwards. Evidence: [`evidence/backup/`](evidence/backup/).

This proves that a migrator `pg_dump` captures RLS-protected data in full. RLS is not FORCEd, and that is one reason why.

## Rollback script behaviour

- Refuses to run unless `current_user = 'mgt_migrator'` **and** 0007 is recorded in `schema_migrations`.
- Drops all policies, disables RLS, drops the 0007 triggers and functions, drops `refunds_approver_differs_chk`, restores the baseline `mgt_app` table grants and routine EXECUTE grants, resets `search_path`, makes capacity bookkeeping SECURITY INVOKER again, and deletes the 0007 ledger row.
- **Keeps** the `audit_events` columns, their CHECK and indexes, and the `refund.approve` catalogue rows. These hold history, and pre-Phase-8 code ignores them.
- It must be paired with reverting `server/index.mjs` to the pre-Phase-8 build. The Phase 8 API depends on the context helpers.

## Applying to the persistent target (NOT done; needs Jimmy's authorization)

Run on Jimmy's machine, in order. Every step must succeed before the next one.

1. Confirm the target is the MGT database: `npm run verify:db-target`, then `npm run db:status` (expect 0001–0006 applied, 0007 pending).
2. Take a backup with the project's existing procedure, or `pg_dump -Fc` as `mgt_migrator`. Record its SHA-256 and test-restore it into a scratch database.
3. Review the SQL in `0007_phase8_security_controls.sql` (about 580 lines).
4. Stop the API, run `npm run db:migrate`, then deploy the Phase 8 `server/index.mjs` and the frontend build together. The pre-Phase-8 API cannot run against 0007: it does not set a context, so RLS would return no rows to it.
5. Run `npm run security:inventory` and compare the output with `evidence/post-phase8-inventory.json`.
6. Smoke test sign-in for one customer and one staff user.

Do **not** run `tests/security/phase8-security.integration.mjs` on the persistent target. It refuses unless the database is marked as disposable, because it creates synthetic users and records.
