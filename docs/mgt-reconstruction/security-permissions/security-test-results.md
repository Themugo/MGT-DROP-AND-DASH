# Security test results

All results below were produced in this environment on 2026-12-18. None are estimated. Raw outputs are in [`evidence/`](evidence/).

**Runtime target:** a disposable PostgreSQL 17.12 container (`mgt-phase8-disposable-pg`, its own volume `mgt_phase8_disposable_pgdata`), on 127.0.0.1:55432 with database `mgt_drop_dash` and roles `mgt_bootstrap`, `mgt_migrator` and `mgt_app` created by the project's own bootstrap script. Node 22.23.5. The API was started with `NODE_ENV=development MGT_ENABLE_MOCK_PAYMENTS=true`. The disposable target carries `system_metadata.disposable_security_test_target='true'`, and the integration and browser suites refuse to run without that marker.

## 1. Phase 8 adversarial integration suite

`tests/security/phase8-security.integration.mjs` (`npm run test:security`). It drives the real API over HTTP and connects to PostgreSQL directly as `mgt_app` to test RLS, using the same `set_config` calls as the API.

| Run | Code | Passed | Failed |
|---|---|---|---|
| Baseline | unmodified `7ade744`, migrations 0001–0006 | 81 | 42 |
| Post-change (final) | Phase 8 build, migrations 0001–0007 | **123** | **0** |

Post-change by group: setup 5/5, customer-isolation 18/18, staff-rbac 11/11, branch-isolation 15/15, financial 17/17, session 7/7, audit 10/10, database-rls 28/28, rpc-functions 7/7, workflow-regression 5/5.

Raw output: [`evidence/phase8-security-run.txt`](evidence/phase8-security-run.txt) and [`evidence/phase8-security-results.json`](evidence/phase8-security-results.json). Baseline: [`evidence/baseline-security-run.txt`](evidence/baseline-security-run.txt) and [`evidence/baseline-security-results.json`](evidence/baseline-security-results.json).

### Getting from 79/44 to 123/0, without weakening any test

- **Run 2 (79/44):** booking confirmation returned 403 because `INSERT … ON CONFLICT DO NOTHING` into `notifications` needs SELECT visibility under RLS. Fixed in `enqueueNotification` with a savepoint-guarded plain insert. Most other failures cascaded from the broken fixture.
- **Run 3 (116/7):**
  - Customer support-ticket creation fanned out staff notifications from the customer context, which RLS correctly refused. That step now runs as an explicit system step.
  - The idle-timeout test aged **every** session of the supervisor, including the one the later laundry-workflow test reused. This was a test-scoping defect: both session tests now age only the newly created session.
- **Run 4:** 123/0. The concurrent `Promise.all` queries on the single request client were then serialised (a pg@9 deprecation), and **run 5** was 123/0 again.
- **Final run:** 123/0.

No assertion was removed, loosened or skipped. The only test edits narrowed two fixture UPDATEs to the session under test, plus the corrections to the first baseline version listed in `security-baseline-audit.md`.

## 2. Browser security checks

`tests/security/phase8-browser.e2e.mjs` runs headless Google Chrome through playwright-core against `vite preview` of the production build. **5/5 passed** in the final run ([`evidence/browser/`](evidence/browser/)). The first run found a real frontend defect: permissions were missing after form sign-in. It was fixed in `20ebf45`. Details are in `frontend-security-report.md`.

## 3. Static verifiers and unit tests (final run)

| Command | Result |
|---|---|
| `npm run verify:foundation` | 20/20 |
| `npm run verify:isolation` | 9/9 |
| `npm run verify:phase2` | PASS |
| `npm run verify:phase3` | 18/18 |
| `npm run verify:phase4` | **31/32**. The 1 failure is pre-existing and environmental (below) |
| `npm run verify:phase5` | **13/14**. The 1 failure is pre-existing and environmental (below) |
| `npm run verify:phase6` | 22/22 |
| `npm run verify:admin-operations` | 29/29 |
| `npm run verify:phase8` (new) | 25/25 |
| `npm test` (node:test) | 16/16 |
| `npm run build` (`tsc -b` strict, then `vite build`) | success |

**verify:phase4 and verify:phase5.** Each has one check that runs `git show <commit>:database/migrations/…` against commits `b945af84…` and `24ee34ee…` from the original development history. That history was **not included** in the uploaded pack: it had no `.git`, and Phase 8 history starts at the reconstructed baseline `7ade744`. Running both verifiers on a clean worktree of the **baseline** commit gives the same 31/32 and 13/14, which proves the failures pre-date Phase 8. Migrations 0001–0006 are byte-identical to the baseline (`verify:phase8` check 1). The tests were not edited to hide these failures.

## 4. Migration lifecycle and backup/restore

- Fresh install 0001→0007 gives the same posture as the upgraded database.
- Rollback gives the 0006 posture. Re-applying 0007 gives the same posture as the first apply.
- Backup and restore give identical row counts and content hashes for 67/67 tables, and an identical security posture.

See `migration-report.md`.

## 5. What these tests do NOT prove

- Behaviour on Jimmy's **persistent** database. 0007 is not applied there.
- Production configuration: TLS, `Secure` cookies, reverse proxy, `NODE_ENV=production`, secrets management.
- Load or concurrency beyond the suite's sequential requests. The refund approval and payment reuse rely on row locks and atomic updates, but no contention test was run.
- Timing-attack resistance. Constant-work login was verified by reading the source, not by measurement.
