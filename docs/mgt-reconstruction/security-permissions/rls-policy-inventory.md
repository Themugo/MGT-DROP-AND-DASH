# RLS policy inventory

Generated from the live catalogue of the disposable PostgreSQL 17 target after migration 0007, using `npm run security:inventory -- --json` ([`evidence/post-phase8-inventory.json`](evidence/post-phase8-inventory.json)). The fresh-install check produced the same posture, and so did the upgrade of a populated database (see `migration-report.md`).

**Writing policies does not make RLS active. Here, RLS is active on the disposable target and was tested.** The policies below were exercised by 28 `database-rls` checks that run as `mgt_app` (not as the owner), plus every API check. Nothing in this inventory is active on Jimmy's persistent database yet, because 0007 has not been applied there.

## Identity context

The API sets these values with `set_config(name, value, true)`, which makes them **transaction-local**. They are set at the start of every request transaction (`applyContext` in `server/index.mjs`) and disappear at COMMIT or ROLLBACK, so a pooled connection never inherits an identity. This is tested: "Identity context is transaction-local (no leakage across pooled connections)".

| Setting | Source | Read by |
|---|---|---|
| `mgt.context` | Route class: `auth` (`/api/auth/*`), `integration` (`/api/integrations/*`), otherwise `customer` / `staff` / `anonymous` from the session. `system` is used only for server-internal steps (outbox processing, staff fan-out, security audit, the bootstrap script). | `mgt_ctx()` (missing means `none`) |
| `mgt.user_id`, `mgt.customer_id`, `mgt.staff_id` | Resolved from the session (`auth_sessions` → `auth_users`) | `mgt_ctx_user_id()`, `mgt_ctx_customer_id()`, `mgt_ctx_staff_id()` |
| `mgt.staff_scope` | `global` when any of the staff member's role assignments has a NULL branch | `mgt_ctx_staff_global()` |
| `mgt.branch_ids` | Branches from `staff_user_roles` and `staff_profiles` | `mgt_ctx_branch_ids()`, `mgt_staff_branch_visible()` |
| `mgt.request_id` | Per-request UUID (also the `x-request-id` header) | Audit triggers |

**Fail closed.** With no context every policy is false. An empty identity setting resolves to NULL, which matches nothing. A malformed UUID setting makes the cast in `mgt_ctx_uuid` raise an error, so the statement fails rather than matching anything. The API only writes UUIDs that it resolved from the database.

**ENABLE without FORCE.** Every table is owned by `mgt_migrator`, which the runtime never uses: the API refuses to start unless it is connected as `mgt_app`, and `mgt_app` is not superuser, not the owner and has no BYPASSRLS. So RLS always applies to the runtime. The migrator keeps owner access for reviewed migrations and `pg_dump` backups. `schema_migrations` and `system_metadata` stay without RLS because `mgt_app` has no privileges on them at all.

## Policy families

| Family | Policies | Meaning |
|---|---|---|
| System | `p_system_all` on all 65 tables | Server-internal steps only. Never selected by a client request. |
| Reference / configuration (12 tables) | `p_reference_read`, `p_staff_write`, `p_customer_lock` | Readable in every established context. Writable only in staff context; the API also requires global configuration permissions. Customers may lock rows (needed for `SELECT … FOR SHARE` during booking) but `WITH CHECK (false)` blocks any change. |
| Branch chain | `p_staff_branch` | `bookings` and `quotes` use `mgt_staff_branch_visible(branch_id)`. `service_orders` require a visible booking. Order-linked tables require a visible order (nested RLS). |
| Staff-wide operational | `p_staff_all` | Batches, schedules, contracts, inventory, equipment, readiness/publication events, teams and scope changes. Staff only; the API applies the branch filters. |
| Customer-owned | `p_customer_own`, `p_customer_request`, `p_customer_change`, `p_customer_decide`, `p_customer_post`, `p_customer_record`, `p_customer_open`, `p_customer_enqueue`, `p_customer_read_state` | Restricted to `customer_id = mgt_ctx_customer_id()`. Column changes are limited further by `zz_*_customer_columns` triggers. |
| Staff identity / RBAC | `p_staff_auth_read`, `p_staff_lock` | Readable in staff and auth contexts. Writes only in system context. |
| Authentication | `p_auth`, `p_self`, `p_self_password`, `p_self_revoke`, `p_self_consume`, `p_self_consume_read`, `p_auth_register` | Session resolution and login in auth context. A customer may read their own account, change their own password and revoke their own sessions. |
| Integration | `p_integration` | Provider callback inbox and the payment it settles. |
| Audit | `p_append` | Append in customer, staff, auth and integration contexts. Read only in system context. |

## Table-by-table inventory (generated)

`mgt_app` grants: S=SELECT, I=INSERT, U=UPDATE, D=DELETE, T=TRUNCATE. No table grants D or T.

| Table | RLS | mgt_app grants | Policies |
|---|---|---|---|
| api_idempotency_keys | on | S | p_system_all (ALL) |
| audit_events | on | SI | p_append (INSERT), p_system_all (ALL) |
| auth_password_reset_tokens | on | SIU | p_auth (ALL), p_self_consume (UPDATE), p_self_consume_read (SELECT), p_system_all (ALL) |
| auth_sessions | on | SIU | p_auth (ALL), p_self (SELECT), p_self_revoke (UPDATE), p_system_all (ALL) |
| auth_users | on | SIU | p_auth (ALL), p_self (SELECT), p_self_password (UPDATE), p_system_all (ALL) |
| booking_events | on | SIU | p_customer_own (SELECT), p_customer_record (INSERT), p_staff_branch (ALL), p_system_all (ALL) |
| bookings | on | SIU | p_customer_change (UPDATE), p_customer_own (SELECT), p_customer_request (INSERT), p_staff_branch (ALL), p_system_all (ALL) |
| branch_service_availability | on | SIU | p_customer_lock (UPDATE), p_reference_read (SELECT), p_staff_write (ALL), p_system_all (ALL) |
| branches | on | SIU | p_customer_lock (UPDATE), p_reference_read (SELECT), p_staff_write (ALL), p_system_all (ALL) |
| cleaning_checklist_items | on | SIU | p_customer_lock (UPDATE), p_reference_read (SELECT), p_staff_write (ALL), p_system_all (ALL) |
| cleaning_checklist_responses | on | SIU | p_staff_branch (ALL), p_system_all (ALL) |
| cleaning_checklist_templates | on | SIU | p_customer_lock (UPDATE), p_reference_read (SELECT), p_staff_write (ALL), p_system_all (ALL) |
| cleaning_contracts | on | SIU | p_staff_all (ALL), p_system_all (ALL) |
| cleaning_jobs | on | SIU | p_staff_branch (ALL), p_system_all (ALL) |
| cleaning_occurrences | on | SIU | p_staff_branch (ALL), p_system_all (ALL) |
| cleaning_recurring_schedules | on | SIU | p_staff_all (ALL), p_system_all (ALL) |
| complaints | on | SIU | p_staff_branch (ALL), p_system_all (ALL) |
| consumable_items | on | SIU | p_staff_all (ALL), p_system_all (ALL) |
| customer_addresses | on | SIU | p_customer_own (ALL), p_staff_read (SELECT), p_system_all (ALL) |
| customer_reviews | on | SIU | p_staff_branch (ALL), p_system_all (ALL) |
| customers | on | SIU | p_auth_register (ALL), p_customer_own (SELECT), p_customer_update_own (UPDATE), p_staff_read (SELECT), p_system_all (ALL) |
| equipment_assets | on | SIU | p_staff_all (ALL), p_system_all (ALL) |
| equipment_assignments | on | SIU | p_staff_branch (ALL), p_system_all (ALL) |
| fulfilment_legs | on | SIU | p_customer_own (SELECT), p_staff_branch (ALL), p_system_all (ALL) |
| inventory_movements | on | SIU | p_staff_all (ALL), p_system_all (ALL) |
| invoices | on | SIU | p_customer_lock (UPDATE), p_customer_own (SELECT), p_integration (ALL), p_staff_branch (ALL), p_system_all (ALL) |
| laundry_batch_items | on | SIU | p_staff_all (ALL), p_system_all (ALL) |
| laundry_batches | on | SIU | p_staff_all (ALL), p_system_all (ALL) |
| laundry_items | on | SIU | p_staff_branch (ALL), p_system_all (ALL) |
| laundry_jobs | on | SIU | p_staff_branch (ALL), p_system_all (ALL) |
| notifications | on | SIU | p_customer_enqueue (INSERT), p_customer_own (SELECT), p_customer_read_state (UPDATE), p_staff_dispatch (UPDATE), p_staff_enqueue (INSERT), p_staff_own (SELECT), p_system_all (ALL) |
| payment_provider_events | on | SI | p_integration (ALL), p_system_all (ALL) |
| payments | on | SIU | p_customer_initiate (INSERT), p_customer_own (SELECT), p_integration (ALL), p_staff_branch (ALL), p_system_all (ALL) |
| price_books | on | SIU | p_customer_lock (UPDATE), p_reference_read (SELECT), p_staff_write (ALL), p_system_all (ALL) |
| price_rules | on | SIU | p_customer_lock (UPDATE), p_reference_read (SELECT), p_staff_write (ALL), p_system_all (ALL) |
| quality_inspections | on | SIU | p_staff_branch (ALL), p_system_all (ALL) |
| quote_approvals | on | SIU | p_customer_decide (INSERT), p_customer_own (SELECT), p_staff_branch (ALL), p_system_all (ALL) |
| quote_revisions | on | SIU | p_customer_own (SELECT), p_staff_branch (ALL), p_system_all (ALL) |
| quotes | on | SIU | p_customer_decide (UPDATE), p_customer_own (SELECT), p_customer_request (INSERT), p_staff_branch (ALL), p_system_all (ALL) |
| refunds | on | SIU | p_customer_own (SELECT), p_staff_branch (ALL), p_system_all (ALL) |
| rework_tasks | on | SIU | p_staff_branch (ALL), p_system_all (ALL) |
| schema_migrations | off | — | — |
| scope_change_requests | on | SIU | p_staff_all (ALL), p_system_all (ALL) |
| service_assignments | on | SIU | p_staff_branch (ALL), p_system_all (ALL) |
| service_capacity_slots | on | SIU | p_customer_lock (UPDATE), p_reference_read (SELECT), p_staff_write (ALL), p_system_all (ALL) |
| service_categories | on | SIU | p_customer_lock (UPDATE), p_reference_read (SELECT), p_staff_write (ALL), p_system_all (ALL) |
| service_category_events | on | SI | p_staff_all (ALL), p_system_all (ALL) |
| service_order_events | on | SI | p_customer_own (SELECT), p_staff_branch (ALL), p_system_all (ALL) |
| service_orders | on | SIU | p_customer_own (SELECT), p_integration_read (SELECT), p_staff_branch (ALL), p_system_all (ALL) |
| service_publication_events | on | SI | p_staff_all (ALL), p_system_all (ALL) |
| service_readiness_checks | on | SIU | p_staff_all (ALL), p_system_all (ALL) |
| service_readiness_events | on | SI | p_staff_all (ALL), p_system_all (ALL) |
| service_variants | on | SIU | p_customer_lock (UPDATE), p_reference_read (SELECT), p_staff_write (ALL), p_system_all (ALL) |
| service_zone_availability | on | SIU | p_customer_lock (UPDATE), p_reference_read (SELECT), p_staff_write (ALL), p_system_all (ALL) |
| service_zones | on | SIU | p_customer_lock (UPDATE), p_reference_read (SELECT), p_staff_write (ALL), p_system_all (ALL) |
| services | on | SIU | p_customer_lock (UPDATE), p_reference_read (SELECT), p_staff_write (ALL), p_system_all (ALL) |
| staff_permissions | on | S | p_staff_auth_read (SELECT), p_system_all (ALL) |
| staff_profiles | on | SIU | p_staff_auth_read (SELECT), p_staff_lock (UPDATE), p_system_all (ALL) |
| staff_role_permissions | on | S | p_staff_auth_read (SELECT), p_system_all (ALL) |
| staff_roles | on | S | p_staff_auth_read (SELECT), p_system_all (ALL) |
| staff_user_roles | on | SI | p_staff_auth_read (SELECT), p_system_all (ALL) |
| support_messages | on | SI | p_customer_own (SELECT), p_customer_post (INSERT), p_staff_branch (ALL), p_system_all (ALL) |
| support_ticket_events | on | SI | p_customer_own (SELECT), p_customer_record (INSERT), p_staff_branch (ALL), p_system_all (ALL) |
| support_tickets | on | SIU | p_customer_change (UPDATE), p_customer_open (INSERT), p_customer_own (SELECT), p_staff_branch (ALL), p_system_all (ALL) |
| system_metadata | off | — | — |
| team_members | on | SIU | p_staff_all (ALL), p_system_all (ALL) |
| teams | on | SIU | p_staff_all (ALL), p_system_all (ALL) |

Counts: 67 tables, 65 with RLS on, 198 policies, 0 tables with DELETE or TRUNCATE for `mgt_app`. Views `public_service_catalogue` and `public_service_categories` are owned by `mgt_migrator` and remain SELECT-only for `mgt_app`. They are owner-executed views over reference data, which is public by design.

## Notable implementation detail found during testing

Under RLS, `INSERT … ON CONFLICT DO NOTHING` requires the inserting context to be able to **SELECT** the conflicting row. Staff and customer contexts deliberately cannot see other recipients' notifications, so the first post-0007 run failed booking confirmation with "new row violates row-level security policy for table notifications". The fix did not widen read access. `enqueueNotification` now does a savepoint-guarded plain INSERT and treats a unique-key violation (23505) as the idempotent no-op. Staff fan-out from a customer-created support ticket runs as an explicit system step.
