# Staff RBAC permission matrix

Source of truth: the canonical catalogue tables `staff_roles`, `staff_permissions`, `staff_role_permissions` and `staff_user_roles`, created in 0002 and 0003. Phase 8 did **not** add a parallel RBAC framework. It added one permission code to the existing catalogue (`refund.approve`, migration 0007, section 2). It also made the catalogue read-only for the runtime role.

The matrix below was read from the disposable database after 0007 (22 permission codes, 14 roles).

## Role → permission codes

| Role | Permission codes |
|---|---|
| SUPER_ADMIN | audit.read, booking.manage, booking.read.all, booking.read.branch, branch.manage, cleaning.manage, customer.self.manage, customer.self.read, customer.support, finance.manage, finance.read, fulfilment.manage, laundry.manage, pricing.manage, **refund.approve**, reports.read, service.catalogue.manage, service.readiness.manage, service.rollout.activate, service.rollout.read, staff.manage, zone.manage |
| BUSINESS_ADMIN | audit.read, booking.manage, booking.read.all, branch.manage, cleaning.manage, customer.support, finance.manage, finance.read, fulfilment.manage, laundry.manage, pricing.manage, **refund.approve**, reports.read, service.catalogue.manage, service.readiness.manage, service.rollout.activate, service.rollout.read, staff.manage, zone.manage |
| OPERATIONS_MANAGER | booking.manage, booking.read.all, cleaning.manage, customer.support, fulfilment.manage, laundry.manage, reports.read, service.readiness.manage, service.rollout.read, staff.manage |
| BRANCH_MANAGER | booking.manage, booking.read.branch, cleaning.manage, customer.support, fulfilment.manage, laundry.manage, reports.read, service.readiness.manage, service.rollout.read, staff.manage |
| FINANCE_OFFICER | finance.manage, finance.read, **refund.approve**, reports.read |
| CASHIER | finance.read |
| CUSTOMER_SUPPORT | booking.manage, booking.read.branch, customer.support |
| LAUNDRY_SUPERVISOR | booking.read.branch, laundry.manage, reports.read |
| LAUNDRY_OPERATOR | laundry.manage |
| CLEANING_SUPERVISOR | booking.read.branch, cleaning.manage, reports.read |
| CLEANING_STAFF | cleaning.manage |
| DRIVER | fulfilment.manage |
| CUSTOMER | customer.self.manage, customer.self.read (a catalogue entry only; customers authenticate as `account_type='customer'`, not through staff roles) |

## Scope model

- A role assignment (`staff_user_roles.branch_id`) is **branch-scoped** when it has a branch, and **global** when it has none.
- `actor.permissions` is the union across all assignments. `actor.global_permissions` comes only from assignments with no branch.
- Configuration actions (branches, zones, pricing, catalogue, readiness, rollout and notification dispatch) use `requireGlobalPermission`. A branch-scoped grant of the same code is refused with `global_scope_required`.
- Branch-scoped reads and writes use `ensureBranchAccess`, `ensureFinanceBranchAccess` and the SQL branch filters. Since Phase 8, PostgreSQL RLS enforces the same ceiling through `mgt.staff_scope` and `mgt.branch_ids` (see `branch-isolation-report.md`).

## Action → required authority (enforced server-side)

| Action | API | Required | Enforced in |
|---|---|---|---|
| Request a refund | `POST /api/admin/payments/:id/refunds` | finance.manage, plus a branch match unless finance.manage is global | API, RLS (refunds → payments → service_orders → bookings branch chain), `mgt_guard_refund_integrity` |
| Approve a refund | `POST /api/admin/refunds/:id/approve` | finance.manage **and** refund.approve, approver ≠ requester | API (`maker_checker_violation`) and DB (`mgt_guard_refund_integrity`, `refunds_approver_differs_chk`) |
| Issue an invoice | `POST /api/admin/invoices` | finance.manage | API, RLS, `mgt_guard_invoice_integrity` |
| View finance | `GET /api/admin/finance` | finance.read (branch-scoped rows unless global) | API, RLS |
| Export audit for reports | `POST /api/admin/reports/export-audit` | reports.read, and finance.read when finance is included | API |
| Confirm a booking | `POST /api/admin/bookings/:id/confirm` | booking.manage, plus a branch match | API, RLS |
| Assign staff to an order | `POST /api/ops/orders/assign` | staff.manage, plus a branch match for the order and the staff | API, RLS |
| Assign a driver | `POST /api/ops/fulfilment/:id/assign` | fulfilment.manage **and** staff.manage | API |
| Move a laundry or cleaning job | `PATCH /api/ops/:family/:id/status` | laundry.manage / cleaning.manage, and the operator must be the assignee unless they have staff.manage or booking.read.all | API, RLS, `mgt_guard_status_transition` |
| Record a quality decision | `POST /api/ops/orders/:id/quality` | family permission **and** a supervisor or manager role (role allow-list, unchanged) | API |
| Grant a role | (no API) | No API endpoint grants roles. `staff_user_roles` INSERT passes RLS only in the server-only `system` context (used by the one-time `bootstrap:admin` script). No customer, staff, auth or integration context can grant a role. The catalogue is not writable by `mgt_app`. | DB grants, RLS (`p_system_all` only), audit trigger |
| Change a role's permissions | (no API) | Not possible for `mgt_app`. Migrator only. | DB grants |

## Enforcement evidence (post-change suite, all PASS)

`staff-rbac` group (11 checks), including:
- staff with no role refused;
- suspended staff refused, and sessions refused after suspension;
- cashier cannot request refunds;
- operator cannot record quality decisions or assign staff;
- driver cannot assign drivers;
- role or permission fields in the request body have no effect;
- an operator can only move jobs assigned to them;
- a non-assignee cannot accept an assignment.

The `financial` group covers the maker-checker and cashier-approval checks. In the `database-rls` group, the runtime cannot grant itself roles or modify the permission catalogue.

## Notes and residuals

- Quality decisions still use a role allow-list (`qualityRoles`) on top of the family permission. There is no dedicated permission code. Phase 8 kept this behaviour rather than add a new code without a business decision (see `outstanding-security-risks.md`, R-07).
- `audit.read` has no API consumer. Audit review happens in the database only.
- The frontend hides actions using the same permission codes from `/api/auth/me` (see `frontend-security-report.md`). That is convenience only, not authorization.
