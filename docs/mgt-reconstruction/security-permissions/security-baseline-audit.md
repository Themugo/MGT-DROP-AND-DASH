# Phase 8 security baseline audit

Date: 2026-12-18 (Africa/Nairobi). Baseline commit: `7ade744` (the verified 2026-12-18 build, archive SHA-256 `5627c705…7e633e4d`).

## How the baseline was measured

The baseline was measured, not inferred from code reading alone.

1. The unmodified build was migrated (0001–0006) onto a **disposable** PostgreSQL 17 container (`mgt-phase8-disposable-pg`, volume `mgt_phase8_disposable_pgdata`, bound to 127.0.0.1:55432). Jimmy's persistent Docker volume was not touched and is not reachable from this environment.
2. `scripts/security-db-inventory.mjs --json` captured roles, table RLS and grants, policies, routines, triggers and views: [`evidence/baseline-inventory.json`](evidence/baseline-inventory.json).
3. The adversarial suite `tests/security/phase8-security.integration.mjs` (123 checks, synthetic identities `*@security-test.invalid`) was run against the **unmodified** API and schema: **81 passed, 42 failed**. Evidence: [`evidence/baseline-security-results.json`](evidence/baseline-security-results.json), [`evidence/baseline-security-run.txt`](evidence/baseline-security-run.txt).

Two of the 42 baseline failures were defects in the first version of the test, not in the product. They are listed under "Test defects" and are not counted as findings.

## Baseline catalogue facts

| Measure | Baseline | After Phase 8 |
|---|---|---|
| Tables in `public` | 67 | 67 |
| Tables with RLS enabled | 0 | 65 (ledger and metadata excluded; `mgt_app` has no access to them) |
| Policies | 0 | 198 |
| Tables where `mgt_app` holds DELETE | 56 | 0 |
| Tables where `mgt_app` holds TRUNCATE | 0 | 0 |
| Routines executable by PUBLIC | 18 of 18 | 0 of 33 |
| Routines with pinned `search_path` | 0 of 18 | 33 of 33 |
| SECURITY DEFINER routines | 0 | 1 (reviewed: `mgt_manage_booking_capacity`) |
| `mgt_app` superuser / BYPASSRLS | no / no | no / no |
| `mgt_migrator` superuser / BYPASSRLS | no / no | no / no |

## Findings

Each finding lists the affected component, the existing behaviour, the risk, how it was reproduced, the correction, its status and the evidence. "Suite" means a named check in `tests/security/phase8-security.integration.mjs`. Every correction is verified by the post-change run ([`evidence/phase8-security-results.json`](evidence/phase8-security-results.json), 123/123).

### CRITICAL

**B-01 No database-level isolation (RLS absent on all 67 tables).**
- Component: PostgreSQL schema (0001–0006).
- Behaviour: every row was visible and writable to `mgt_app`. Isolation depended entirely on each handler writing the right `WHERE customer_id=$1` clause.
- Risk: one missed predicate, or a single SQL injection, exposes every customer's bookings, invoices and payments.
- Reproduction: suite checks "No context (anonymous/unset) reads zero customer rows" (baseline read 2 customers, 5 bookings, 2 invoices), "Customer A context sees only own bookings, invoices and payments", and "Branch A staff context cannot see Branch B bookings, orders or invoices".
- Correction: migration 0007 adds RLS with fail-closed, transaction-local identity context. The API carries the authenticated principal into every transaction.
- Status: **Fixed, runtime-tested on the disposable target.**
- Evidence: `rls-policy-inventory.md`, plus 28 `database-rls` checks that pass.

**B-02 Runtime role could escalate its own privileges.**
- Component: grants in 0002 and 0003.
- Behaviour: `mgt_app` could INSERT into `staff_user_roles` and INSERT/UPDATE `staff_role_permissions` and `staff_permissions`.
- Risk: any code path or injection running as `mgt_app` could grant SUPER_ADMIN.
- Reproduction: suite checks "Runtime role cannot grant itself roles (staff_user_roles INSERT) from API contexts" (baseline: role granted) and "Runtime role cannot modify the permission catalogue".
- Correction: 0007 revokes INSERT/UPDATE on the catalogue tables and UPDATE on `staff_user_roles`. No request context (customer, staff, auth or integration) can insert role assignments: RLS allows it only in the server-only `system` context. No API endpoint grants roles. Every change, including one made directly in SQL, is audited by a trigger.
- Status: **Fixed, tested.**

**B-03 Financial records were mutable after the fact.**
- Component: `invoices`, `payments`, `refunds`.
- Behaviour: settled payment amounts, invoice totals and refund amounts could be rewritten, and the database allowed over-refunds.
- Risk: silent revenue manipulation or refund fraud.
- Reproduction: suite checks "Staff context cannot rewrite a settled payment amount", "Staff context cannot change invoice money columns after issue", "Customer context cannot mark own invoice paid (UPDATE)" and "Database rejects a refund over the payment amount even from trusted context" (all modified rows on baseline).
- Correction: 0007 adds `mgt_guard_invoice_integrity`, `mgt_guard_payment_integrity`, `mgt_guard_refund_integrity` and `mgt_guard_provider_event_integrity`, plus a NOT VALID `refunds_approver_differs_chk`.
- Status: **Fixed, tested.**

### HIGH

**B-04 Refund self-approval (no maker-checker).** `POST /api/admin/refunds/:id/approve` only required `finance.manage`, so the requester could approve their own refund. Reproduction: suite check "Maker-checker: requester cannot approve own refund" (baseline 200). Correction: the new canonical permission `refund.approve` is required, `approved_by` must differ from `requested_by` (enforced in the API and in the database), and the state change is atomic (`WHERE status='requested'`). **Fixed, tested** (API, database and browser).

**B-05 `GET /api/admin/bookings` returned 500 for anonymous, revoked and suspended sessions.** The handler dereferenced `actor` without `requireStaff`. Reproduction: suite checks "Unauthenticated request to admin bookings is 401 (not 500)", "Session of staff suspended after login is rejected" and "Logout revokes the session". Correction: `requireStaff(actor)`. **Fixed, tested.**

**B-06 `mgt_app` held DELETE on 56 tables.** Business, financial and audit-adjacent rows could be deleted by the runtime. Reproduction: suite check "Runtime role cannot DELETE business or financial rows". Correction: 0007 revokes DELETE, TRUNCATE, REFERENCES and TRIGGER from `mgt_app` on all tables. No handler issued a DELETE (verified by grep, and the suite passes). **Fixed, tested.**

**B-07 All 18 routines were executable by PUBLIC and had no pinned `search_path`.** Risk: search-path hijacking of trigger logic and unintended direct invocation. Reproduction: suite checks "No routine is executable by PUBLIC" and "Every routine pins search_path". Correction: 0007 revokes EXECUTE from PUBLIC and `mgt_app`, changes the default privileges and pins `search_path = pg_catalog, public` on all 33 routines. **Fixed, tested.**

**B-08 Customers could change capacity slots and protected booking columns through SQL.** Reproduction: suite checks "Customer context cannot change capacity slots directly", "Customer context cannot change protected booking columns on own booking", "Customer context cannot reassign booking ownership" and "Customer context cannot insert a booking for another customer". Correction: RLS lets customers lock reference rows without changing them (`WITH CHECK (false)`). Column allow-list triggers (`zz_*_customer_columns`) and owner-reassignment guards (`*_owner_guard`) were added. Capacity bookkeeping now runs as a reviewed SECURITY DEFINER trigger. **Fixed, tested.**

**B-09 Duplicate pending payments.** Two initiations for one invoice created two pending payments. Reproduction: suite check "Duplicate pending payment initiation reuses the open payment" (baseline: 2 payments). Correction: an open pending or authorized payment is reused, and the outstanding amount is computed in SQL. **Fixed, tested.**

### MEDIUM

**B-10 No idle session timeout.** Sessions lasted their full lifetime regardless of inactivity. Correction: `MGT_SESSION_IDLE_MINUTES` (default 720) is enforced in SQL, and `last_seen_at` is touched at most once a minute. Suite check "Idle session beyond the idle timeout rejected" and the browser check. **Fixed, tested.**

**B-11 Security events were not audited.** Failed logins, logouts, role grants, staff suspension and access denials left no record. `audit_events` had no actor roles, branch or outcome. Correction: `auth.login_failed`, `auth.logout` and `security.access_denied` are now written (the denial audits on a separate connection so they survive rollback). Database triggers audit `staff_user_roles`, `staff_role_permissions`, `staff_profiles` and `auth_users.status`. New columns: `actor_roles`, `branch_id`, `outcome`. 10 `audit` checks. **Fixed, tested.**

**B-12 Audit records were readable by customers at the database level.** Suite check "Customer context cannot read audit records" (baseline read 69 rows). Correction: audit reads are allowed only in system context, and the API, customer and staff contexts may only append. **Fixed, tested.**

**B-13 Login timing revealed whether an account exists.** Unknown emails skipped scrypt. Correction: scrypt always runs (against a dummy hash for unknown accounts). **Fixed, source-verified.** No timing measurement was taken.

**B-14 The ops support list was filtered by branch in JavaScript after `LIMIT`.** Branch staff could get truncated lists, and rows outside their branch were fetched from the database. Correction: the branch filter moved into SQL. **Fixed, tested** ("Branch A support agent cannot read a Branch B ticket").

**B-15 Error responses leaked constraint names (SQLSTATE 23514).** Correction: a generic message, plus `request_id` for support. **Fixed, source-verified.**

### LOW

- **B-16** Registration and password change had no rate limit. Fixed: 20 registrations per hour per IP, and 8 password changes per 15 minutes. These limits are in-memory and per process (see `outstanding-security-risks.md`).
- **B-17** Quote and booking scope JSON had no size limit. Fixed: capped at 16 KB.
- **B-18** Responses could be sent before the transaction committed. Fixed: responses are deferred until COMMIT succeeds.

### INFORMATIONAL

- **B-19** The management report CSV is built in the browser. Only the export audit (`POST /api/admin/reports/export-audit`) runs on the server. The data shown is already authorised, but the file contents are not generated server-side. Status: accepted residual risk.
- **B-20** There are no file or attachment endpoints, so there is no upload attack surface in this build.
- **B-21** Support tickets with no branch, and bookings with a NULL branch, are visible to branch-scoped support staff. This is a documented design decision, kept by Phase 8.
- **B-22** Global `booking.read.all` bypasses `ensureBranchAccess`. This is intended for global roles and is now also enforced by RLS through `mgt.staff_scope`.
- **B-23** `audit.read` exists in the catalogue but no API endpoint reads audit records. Audit review is database-side only.
- **B-24** The verified 2026-12-18 build changed the 0002 checksum (a seed-order fix recorded in that build's report). The Phase 8 baseline uses the post-fix checksums.

### Test defects in the first baseline run (not product findings)

- "Expired session reuse rejected": the first test version only moved `expires_at`, which conflicted with the session timestamps. The baseline API already checked `s.expires_at > now()` (baseline `server/index.mjs:131`). The test was corrected to set both `created_at` and `expires_at`.
- "Laundry workflow end to end": the first test version requested an invalid `packaging` transition after QC. It was corrected to the valid `ready` transition.
- "Independent finance approver can approve once": this failed on baseline only as a cascade from B-04, because the refund had already been self-approved.
