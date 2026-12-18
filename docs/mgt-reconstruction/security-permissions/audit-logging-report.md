# Audit logging report

## Record shape

`public.audit_events` was created in 0002 and is append-only through the pre-existing `audit_events_immutable` trigger (`mgt_prevent_audit_mutation`). Migration 0007 added these columns without rewriting any row:

| Column | Meaning |
|---|---|
| `actor_roles text[]` | Role codes the actor held when the event was recorded. |
| `branch_id uuid` | The branch the action concerned, when known (booking confirmation, refund, role grant and so on). |
| `outcome text` | `success`, `denied` (authorization refusal) or `failed` (for example a failed login). Has a CHECK constraint. |

Existing columns used throughout: `actor_type`, `actor_reference`, `action`, `entity_type`, `entity_id`, `before_state`, `after_state`, `reason` and `correlation_id`. `correlation_id` is the request id, which is also returned to the client as the `x-request-id` header and as `error.request_id`.

Indexes: `(action, created_at DESC)`, and `(correlation_id)` where it is not null.

## Writers

1. **API business events.** `audit(client, actor, action, …)` writes inside the request transaction, so the event commits or rolls back with the change it describes. There are 40+ distinct actions, including booking.confirmed, refund.requested, refund.approved, invoice.issued, payment.initiated, service_order.assigned, report.exported, pricing.*, branch.*, zone.* and customer.*.
2. **Security events that must survive a rollback.** `securityAudit({...})` writes on a **separate connection** in system context:
   - `auth.login_failed` (reason `unknown_account`, `account_inactive` or `invalid_password`; **the password is never stored**, tested);
   - `security.access_denied` for every 403, and for every 401 where a session cookie was presented, with the method, path, status and request id.
3. **Session events.** `auth.login` and `auth.logout`. Logout uses `RETURNING id, user_id` so the revoked session is identified.
4. **Database triggers (0007, `mgt_audit_security_change`).** These record changes even when they are made directly in SQL outside the API:
   - `staff.role_granted`, `staff.role_revoked` and `staff.role_changed` on `staff_user_roles`;
   - `rbac.permission_granted`, `rbac.permission_revoked` and `rbac.permission_changed` on `staff_role_permissions`;
   - `staff.status_changed` and `staff.branch_changed` on `staff_profiles`;
   - `auth.account_status_changed` on `auth_users.status`.

   Each records the database role, the request context and `mgt.change_reason`.

## Protection of the audit trail

| Threat | Control | Evidence |
|---|---|---|
| Runtime UPDATE or DELETE or TRUNCATE of audit rows | No UPDATE, DELETE or TRUNCATE grant for `mgt_app`, plus the immutability trigger | "Runtime role cannot UPDATE/DELETE/TRUNCATE audit records" (PASS). Restored copy: `DELETE FROM audit_events` as `mgt_app` gives "permission denied". |
| Customer or staff reading audit data | RLS: SELECT only in system context. Other contexts may only INSERT (`p_append`). | "Customer context cannot read audit records" (baseline read 69 rows, now 0) |
| Secrets in audit | Passwords and tokens are never passed to `audit()`. The failed-login test asserts the password string is absent. | "Failed login is audited without the password" |

## Observed volume (disposable DB after the test runs)

The audit trail held, among other actions: `security.access_denied` (denied) 141, `auth.login` 124, `staff.role_granted` 80 (fixture role grants, written by the trigger), `auth.login_failed` (failed) 45, `staff.status_changed` 5, `auth.logout` 5, `refund.requested` 4 and `refund.approved` 4. Every action listed in this report was present.

Tested (`audit` group, 10/10 PASS):
- failed login audited;
- logout audited;
- access denial audited with request correlation;
- refund approval audit carries the actor's roles, branch and correlation id;
- role grants audited by the database;
- staff suspension audited by the database;
- the immutability checks above.

## Gaps (see `outstanding-security-risks.md`)

- No API endpoint exposes audit records, even though `audit.read` exists. Review is database-side.
- Audit is not shipped to external, tamper-evident storage. The table owner (`mgt_migrator`) could still alter history. This is accepted for this phase, and production should add log shipping.
- Audit retention and privacy minimisation (for example the `before_state` and `after_state` JSON on customer profile updates) are not yet defined.
