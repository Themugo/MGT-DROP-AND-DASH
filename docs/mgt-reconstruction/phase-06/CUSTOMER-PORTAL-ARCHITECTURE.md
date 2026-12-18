# Customer Portal Architecture

## Ownership of truth

The customer portal is a presentation and command surface over existing MGT records. PostgreSQL remains authoritative for customer identity, bookings, quotations, service orders, invoices, payments, refunds, notifications and event history. The React client does not calculate authoritative prices, balances or operational statuses.

## Frontend

- `src/CustomerPortal.tsx`: customer dashboard and dedicated portal sections.
- `src/CustomerSupportInbox.tsx`: staff-side support inbox.
- `src/App.tsx`: existing public website/auth/request workflows; mounts the customer portal and existing booking/quote request forms.
- `src/styles.css`: responsive customer workspace, detail, timeline, form, message and inbox styles.

## Backend

`server/index.mjs` retains existing customer and operational APIs and adds customer record-detail, tracking, address maintenance/default, invoice/payment history, notification read-state, password-change and support routes. All customer reads/writes scope by `actor.customer_id`. Staff support routes require the existing `customer.support` permission and apply branch checks when a ticket is linked to a booking.

## Database

Migration `0006_customer_portal.sql` adds `notifications.read_at`, `support_tickets`, `support_messages` and `support_ticket_events`, plus ownership-aware composite constraints, indexes, append-only history triggers and least-privilege grants. Existing customer and financial tables are reused.

## Security boundary

The current application uses trusted Node backend authorization with shared restricted role `mgt_app`; it does not have PostgreSQL RLS. Phase 6 does not claim RLS. Customer ownership is enforced in backend queries and support ticket references are additionally protected by composite foreign keys.

## Payment boundary

Payment history reads canonical payments/refunds. Payment initiation is exposed only when the existing non-production mock flag is enabled. `live_providers_enabled` is always false in the Phase 6 capability response. No live provider is enabled.
