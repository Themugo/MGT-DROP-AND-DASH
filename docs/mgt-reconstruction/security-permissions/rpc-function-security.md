# RPC and SQL function security

MGT exposes **no RPC endpoints**. There is no PostgREST, Supabase or direct database access from the browser. All data access goes through `server/index.mjs` as `mgt_app`. "RPC/SQL function security" here therefore means the PostgreSQL routines that `mgt_app` could invoke directly or that run on its behalf.

## Baseline (0001–0006)

18 routines, all trigger functions. **All 18 were executable by PUBLIC, and none pinned `search_path`** ([`evidence/baseline-inventory.json`](evidence/baseline-inventory.json)). Trigger functions cannot be called as ordinary functions, so the direct-invocation risk was low. The real risk was **search-path hijacking**: an unpinned routine resolves unqualified names using the caller's `search_path`. The baseline suite failed "No routine is executable by PUBLIC" and "Every routine pins search_path".

## Changes in 0007

1. `REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC` and `FROM mgt_app`. Triggers still fire, because PostgreSQL checks EXECUTE on a trigger function only when the trigger is created, not when it fires.
2. `ALTER DEFAULT PRIVILEGES FOR ROLE mgt_migrator IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC`, so future routines start closed.
3. `SET search_path = pg_catalog, public` on all 18 existing routines and on every new 0007 routine (33 in total).
4. EXECUTE granted to `mgt_app` only on the 8 read-only context helpers that RLS policies call: `mgt_ctx`, `mgt_ctx_uuid`, `mgt_ctx_customer_id`, `mgt_ctx_user_id`, `mgt_ctx_staff_id`, `mgt_ctx_staff_global`, `mgt_ctx_branch_ids` and `mgt_staff_branch_visible`. They are `STABLE`, `SECURITY INVOKER`, take no table access and only read settings.
5. **One reviewed SECURITY DEFINER routine: `mgt_manage_booking_capacity()`.** It is the existing capacity bookkeeping trigger on `bookings`. Under RLS a customer context must not hold UPDATE on `service_capacity_slots` (finding B-08), but booking or cancelling must still reserve or release a slot. The function:
   - is a trigger function, so it cannot be invoked directly (tested: "Direct invocation of the privileged capacity routine is refused");
   - uses only the NEW and OLD values of the booking row being changed;
   - uses fully qualified table names;
   - has a pinned `search_path`;
   - is owned by `mgt_migrator`, which is not superuser and has no BYPASSRLS.

   No other SECURITY DEFINER routine exists. The test "SECURITY DEFINER routines are only the reviewed allow-list" enforces this, and so does the static verifier.

## Routine inventory after 0007 (generated)

| Routine | Returns | Definer | search_path | mgt_app EXECUTE | PUBLIC EXECUTE | Baseline (PUBLIC / pinned) | Used by |
|---|---|---|---|---|---|---|---|
| mgt_audit_security_change() | trigger | invoker | pinned | no | no | new in 0007 | auth_users, staff_profiles, staff_role_permissions, staff_user_roles |
| mgt_ctx() | text | invoker | pinned | yes | no | new in 0007 | RLS policies |
| mgt_ctx_branch_ids() | uuid[] | invoker | pinned | yes | no | new in 0007 | RLS policies |
| mgt_ctx_customer_id() | uuid | invoker | pinned | yes | no | new in 0007 | RLS policies |
| mgt_ctx_staff_global() | boolean | invoker | pinned | yes | no | new in 0007 | RLS policies |
| mgt_ctx_staff_id() | uuid | invoker | pinned | yes | no | new in 0007 | RLS policies |
| mgt_ctx_user_id() | uuid | invoker | pinned | yes | no | new in 0007 | RLS policies |
| mgt_ctx_uuid(setting_name text) | uuid | invoker | pinned | yes | no | new in 0007 | RLS policies |
| mgt_guard_booking_service() | trigger | invoker | pinned | no | no | yes / no | bookings |
| mgt_guard_context_columns() | trigger | invoker | pinned | no | no | new in 0007 | 8 tables |
| mgt_guard_initial_status() | trigger | invoker | pinned | no | no | yes / no | 6 tables |
| mgt_guard_invoice_integrity() | trigger | invoker | pinned | no | no | new in 0007 | invoices |
| mgt_guard_payment_integrity() | trigger | invoker | pinned | no | no | new in 0007 | payments |
| mgt_guard_payment_transition() | trigger | invoker | pinned | no | no | yes / no | payments |
| mgt_guard_provider_event_integrity() | trigger | invoker | pinned | no | no | new in 0007 | payment_provider_events |
| mgt_guard_public_quote_service() | trigger | invoker | pinned | no | no | yes / no | quotes |
| mgt_guard_public_service_state() | trigger | invoker | pinned | no | no | yes / no | services |
| mgt_guard_refund_integrity() | trigger | invoker | pinned | no | no | new in 0007 | refunds |
| mgt_guard_service_order_family() | trigger | invoker | pinned | no | no | yes / no | service_orders |
| mgt_guard_status_transition() | trigger | invoker | pinned | no | no | yes / no | 6 tables |
| mgt_guard_support_ticket_transition() | trigger | invoker | pinned | no | no | yes / no | support_tickets |
| mgt_guard_typed_service_family() | trigger | invoker | pinned | no | no | yes / no | 4 tables |
| mgt_manage_booking_capacity() | trigger | DEFINER | pinned | no | no | yes / no | bookings |
| mgt_prevent_audit_mutation() | trigger | invoker | pinned | no | no | yes / no | 4 tables |
| mgt_prevent_owner_reassignment() | trigger | invoker | pinned | no | no | new in 0007 | 13 tables |
| mgt_prevent_phase4_event_mutation() | trigger | invoker | pinned | no | no | yes / no | service_order_events |
| mgt_prevent_readiness_check_delete() | trigger | invoker | pinned | no | no | yes / no | service_readiness_checks |
| mgt_prevent_support_history_mutation() | trigger | invoker | pinned | no | no | yes / no | support_messages, support_ticket_events |
| mgt_record_booking_status_event() | trigger | invoker | pinned | no | no | yes / no | bookings |
| mgt_record_service_category_event() | trigger | invoker | pinned | no | no | yes / no | service_categories |
| mgt_record_service_publication_event() | trigger | invoker | pinned | no | no | yes / no | services |
| mgt_staff_branch_visible(target_branch uuid) | boolean | invoker | pinned | yes | no | new in 0007 | RLS policies |
| mgt_sync_service_readiness() | trigger | invoker | pinned | no | no | yes / no | service_readiness_checks |

## Tests (`rpc-functions` group, 7/7 PASS)

- No routine is executable by PUBLIC.
- Every routine pins `search_path`.
- SECURITY DEFINER routines are only the reviewed allow-list.
- Direct invocation of a trigger routine is refused.
- Direct invocation of the privileged capacity routine is refused.
- A customer context cannot change capacity slots directly.
- The status-transition trigger cannot be bypassed by a direct UPDATE (system context included).

## Residual

The context helpers are callable by `mgt_app`, and `mgt_app` sets its own context. That is inherent to a single runtime role (see `outstanding-security-risks.md`, R-01).
