# Phase 8 final acceptance

**Classification: IMPLEMENTED — RUNTIME VERIFICATION BLOCKED**

Every Phase 8 control is implemented and was tested at runtime against a disposable PostgreSQL 17 target. The classification is not SECURITY ACCEPTED, because acceptance requires runtime evidence on the real target. Migration 0007 and the Phase 8 API have **not** been applied to Jimmy's persistent MGT database, and production configuration has not been verified. Phase 9 was not started.

## Three separate states

### A. Implemented (in source, committed)

- Request-scoped database identity: one transaction per request, transaction-local `mgt.*` context, fail-closed.
- RLS on 65 tables with 198 policies. Least-privilege grants: no DELETE or TRUNCATE for the runtime, read-only RBAC catalogue.
- Routine lockdown: no PUBLIC EXECUTE, `search_path` pinned on 33 routines, one reviewed SECURITY DEFINER routine.
- Customer isolation at the API and database layers, including column allow-lists and owner-reassignment guards.
- Branch ceiling through the booking → order → financial and operational chain.
- Staff RBAC on the canonical catalogue, plus the new canonical code `refund.approve`.
- Financial integrity triggers: immutable money columns, over-refund prevention in every context, refund state machine, provider inbox append-only.
- Refund maker-checker in both the API and the database. Duplicate pending payment reuse.
- Sessions: idle timeout, constant-work login, rate limits, revoke on password change (pre-existing, kept).
- Audit: actor roles, branch, outcome and correlation. Failed login, logout and access denial. Database-trigger audit of role, permission and account-status changes. Audit unreadable by customers and staff.
- Frontend: shared API client, session-expiry handling, refund approval gated by permission, refusal messages with a reference.
- Rollback script, static verifier, 123-check adversarial suite and 5-check browser suite.

### B. Tested (runtime evidence on the disposable target)

- Integration suite: 123/123 (baseline 81/42). Browser suite: 5/5.
- Existing verifiers all pass except two pre-existing, environment-caused checks (verify:phase4 31/32 and verify:phase5 13/14; identical on the baseline commit). `verify:phase8` 25/25. Unit tests 16/16. Strict build succeeds.
- Migration: upgrade, fresh install, rollback and re-apply, with identical postures.
- Backup and restore: 67/67 tables with identical counts and hashes, identical posture, RLS active on the restore.

### C. Production-accepted

- **None.** Nothing in this phase is accepted for production yet. Blockers:
  1. R-00: deploy to the persistent target, following `migration-report.md`.
  2. Verify production configuration: `NODE_ENV=production`, HTTPS, `Secure` cookie, mock payments off.
  3. Decide on R-01 (single runtime role sets its own context) for the production threat model.

## Gate checklist

| Gate | Status |
|---|---|
| Baseline audit with classified findings | Done (`security-baseline-audit.md`: 3 critical, 6 high, 6 medium, 3 low, 6 informational) |
| Customer isolation | Implemented and tested |
| Staff RBAC (canonical codes, no parallel framework) | Implemented and tested |
| Branch isolation | Implemented and tested |
| Auth and session security | Implemented and tested |
| Payment and refund boundaries (no live processing) | Implemented and tested |
| PostgreSQL RLS (not just written: active and exercised) | Active and tested on disposable; **not active on persistent** |
| RPC / SQL function permissions | Implemented and tested |
| Audit logging | Implemented and tested |
| API authorization | Implemented and tested |
| Frontend route and action protection (not treated as authorization) | Implemented and tested in Chrome |
| Automated security regression | `npm run test:security`, `npm run verify:phase8`, `tests/security/phase8-browser.e2e.mjs` |
| Migrations 0001–0006 unchanged | Verified |
| No destructive database or Docker actions; no Topline assets | Verified (`verify:isolation` 9/9; disposable volume only) |
| Persistent target migrated | **Blocked**: not reachable, needs authorization |
| Production acceptance | **Not claimed** |

## Commits (on top of the reconstructed baseline)

```
7ade744 baseline: verified runtime build 2026-12-18 (reconstructed history; original e7a0ef9 not present in pack)
c5d0eae audit: establish MGT security baseline
2716d20 security: implement database RLS and RPC controls
ae54289 security: enforce customer ownership, staff RBAC, branch and financial boundaries in the API
8782e6e security: handle session expiry and permission-aware actions in portals
29e414a test: add Phase 8 security regression suite
20ebf45 security: load canonical permissions after sign-in
90ddc36 test: add Phase 8 browser security checks and backup/restore evidence
```

The final documentation commit and the archive checksums are recorded in the delivery note that accompanies the archive.
