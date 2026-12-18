# Security and Test Report

## Implemented controls

- Customer ownership enforced for addresses, bookings, quotes, invoices and payment initiation.
- Staff permissions and branch scope enforced for order assignments, lifecycle, fulfilment and finance routes.
- Prices are recalculated server-side; client totals are ignored.
- Booking and payment writes accept idempotency keys.
- Capacity changes use PostgreSQL row updates in a transaction and a trigger.
- Payment callback HMAC is checked against raw request bytes using constant-time comparison.
- Provider event IDs and payload hashes prevent duplicate or altered-event replay.
- Payment state transitions are guarded by a database trigger.
- Order event history is append-only.
- Audit events are written for operational and financial actions.
- Mock payment requires explicit opt-in and is blocked in production.

## Known security gaps

- PostgreSQL RLS remains absent. The current trusted Node service enforces customer and branch authorization; the runtime role retains broad business-schema DML grants from the existing architecture. Do not claim database-level isolation.
- No adversarial live database role test was possible.
- No live callback, provider credential or external notification integration was available.
- No rate-limiting policy was added for every write route; existing login throttling remains the only explicit in-memory rate limiter.

## Source-level tests

- `node --test tests/*.test.mjs`: 7/7 passed.
- `npm run verify:phase4`: 32/32 passed.
- Existing regression checks: isolation 9/9, foundation 20/20, DB-target 20 assertions, Phase 2C checks passed, Phase 3 18/18.
- `node --check` passed for modified JavaScript modules/scripts.

## Not executed

- PostgreSQL migration apply/catalog validation.
- Concurrency integration test against PostgreSQL.
- Financial before/after record comparison.
- Browser tests.
- React/Vite build (blocked by absent dependencies).
- Live provider callback or external notification tests.
