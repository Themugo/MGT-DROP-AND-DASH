# Phase 6 Implementation Report

## Source files changed

- `server/index.mjs`: server-calculated customer overview, profile preferences/password, address update/default, booking detail/tracking, quote detail, invoice detail, payment history/capabilities, notification read-state and support customer/staff APIs.
- `server/lib/customer-portal.mjs`: safe tracking labels, support transition rules and notification payload allow-list.
- `src/CustomerPortal.tsx`: customer dashboard and dedicated customer portal sections.
- `src/CustomerSupportInbox.tsx`: staff support inbox.
- `src/App.tsx`: portal integration, refresh coordination, existing booking/quote request workflow retention, staff support inbox integration.
- `src/styles.css`: responsive customer portal and support styling.
- `database/migrations/0006_customer_portal.sql`: additive customer support/read-state schema.
- `tests/customer-portal.test.mjs`: new unit tests.
- `scripts/verify-phase6.mjs`: Phase 6 source verifier.
- `package.json`: `verify:phase6` script.

## Preserved behaviour

- Public website and service catalogue unchanged in design/architecture.
- Existing booking and pricing endpoints retained.
- Existing quote approval and conversion workflow retained.
- Existing invoice/payment/refund ledger reused.
- Existing notification outbox reused.
- Migrations 0001–0005 byte-identical to Phase 5 archive.
- Existing customer UUIDs and records not touched.

## Implementation status

Source implementation and source/unit regression checks are complete. Production build, live migration, API/database integration and browser acceptance remain blocked by the execution environment.
