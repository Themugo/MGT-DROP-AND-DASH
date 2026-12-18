# Customer data isolation report

## Model

A customer's identity always comes from the session cookie, never from the request.

- `getActor` resolves `auth_sessions` → `auth_users` → `customer_id`, in `auth` context.
- The API copies the resolved `customer_id` into the transaction-local setting `mgt.customer_id`, with `mgt.context='customer'`. It does this inside the same transaction that serves the request (`withRequestContext`, `applyContext` in `server/index.mjs`).
- Any `customer_id` supplied in a body or query string is ignored.

Isolation is now enforced at two independent layers:

1. **API.** Every customer handler filters by `actor.customer_id`. These predicates existed before Phase 8 and were kept.
2. **Database.** RLS policies `p_customer_own`, `p_customer_request`, `p_customer_change` and `p_customer_decide` restrict each customer-owned table to `customer_id = mgt_ctx_customer_id()`. Child tables (booking events, quote revisions, support messages, invoices and payments through orders) are chained through the parent's policy.
   - Column allow-list triggers (`zz_*_customer_columns`, function `mgt_guard_context_columns`) limit what a customer context may change on its own rows. For example, a customer can reschedule or cancel a booking, but cannot change its price, branch or status outside the allowed transitions.
   - `*_owner_guard` triggers (`mgt_prevent_owner_reassignment`) forbid changing `customer_id` on 13 tables in any context.

With no context, or an unknown context, every policy evaluates false, so the database returns **zero rows** (fail closed).

## Customer-owned tables covered

customers, customer_addresses, quotes, quote_revisions, quote_approvals, bookings, booking_events, service_orders, service_order_events, invoices, payments, refunds (read through payments), notifications, support_tickets, support_messages, support_ticket_events, complaints, customer_reviews, cleaning_contracts, cleaning_recurring_schedules, fulfilment_legs, auth_users and auth_sessions (self rows only).

## Adversarial results (synthetic customers A and B, disposable DB)

All PASS in the post-change run ([`evidence/phase8-security-results.json`](evidence/phase8-security-results.json)).

API (`customer-isolation`, 18 checks):
- URL IDOR on booking, tracking, cancel, reschedule, invoice, support ticket and address update.
- Body IDOR: pay B's invoice, link B's booking to own ticket, book with B's address.
- A cannot post into B's ticket or mark B's notification read.
- A `customer_id` supplied in the booking body is ignored.
- `?customer_id=B` filter manipulation returns only own rows.
- Overview aggregates exclude other customers.
- Payment history excludes B.
- No attachment or download endpoint exists to abuse.
- The customer is refused on every staff and admin API tried.

Database (`database-rls`, run as `mgt_app` with the same `set_config` calls the API makes):
- No context: 0 customers, bookings and invoices (baseline: 2 / 5 / 2).
- Customer A context: only own bookings, invoices and payments (baseline: saw B's).
- Customer context cannot mark own invoice paid, change invoice totals, insert a succeeded payment, insert a booking for another customer, reassign booking ownership, modify B's booking, change protected columns on own booking, read staff, role or assignment tables, or read audit records.
- The identity context is transaction-local: after COMMIT, a pooled connection carries no identity (baseline: the setting leaked).

Browser (`tests/security/phase8-browser.e2e.mjs`, 5/5):
- An anonymous visit to `/account` returns to the public site, and the API answers 401.
- A signed-in customer sees no staff navigation. `GET /api/admin/finance`, `GET /api/admin/bookings` and `POST /api/admin/refunds/:id/approve` sent from the page return 403.
- Revoking the session server-side clears the portal at the next action.

## Design decisions kept

- Staff contexts can read customer profiles (`p_staff_read`), because support, bookings and dispatch need names and phone numbers. Branch-scoped staff see customer-owned operational rows only through the branch chain.
- Customer self-registration runs in the narrowly scoped `auth` context.

## Status

**Implemented and runtime-tested on the disposable PostgreSQL 17 target.** Not yet applied to the persistent target (see `runtime-verification-report.md`).
