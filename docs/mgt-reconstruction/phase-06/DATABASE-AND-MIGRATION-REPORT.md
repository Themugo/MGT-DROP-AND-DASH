# Database and Migration Report

## Existing records reused

`customers`, `auth_users`, `auth_sessions`, `customer_addresses`, `quotes`, `quote_revisions`, `quote_approvals`, `bookings`, `booking_events`, `service_orders`, `service_order_events`, `fulfilment_legs`, `invoices`, `payments`, `refunds`, `notifications` and `audit_events` remain canonical.

## Migration 0006

File: `database/migrations/0006_customer_portal.sql`.

Additive changes:

- `notifications.read_at` plus customer unread index.
- `support_tickets` with customer, optional booking/order/invoice associations, category, subject, status, priority, staff assignment and timestamps.
- Ownership-aware composite foreign keys for ticket-to-booking, ticket-to-service-order and ticket-to-invoice references.
- Additional composite candidate indexes to guarantee ticket order/booking and invoice/order/customer consistency.
- `support_messages` with customer/staff/system author, internal-note flag and immutable history.
- `support_ticket_events` with controlled statuses and immutable history.
- Runtime grants limited to SELECT/INSERT/UPDATE on tickets, SELECT/INSERT on messages/events, and SELECT/UPDATE on notifications.

Migrations 0001–0005 were byte-compared with the Phase 5 archive and remain unchanged.

## Execution status

Migration 0006 is authored but **not applied**. Database identity, migration ledger, backup, restore test and PostgreSQL catalog verification are blocked because Docker/PostgreSQL are unavailable. No customer or financial records were touched.

## RLS

No RLS policies are added or claimed. Backend customer ownership checks remain mandatory. Existing shared `mgt_app` runtime architecture still requires a separately designed transaction-local principal contract before RLS can be safely enabled.
