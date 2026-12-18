# Security and Ownership Report

## Implemented controls

- Customer booking, tracking, quotation, invoice, payment, refund, notification and support reads filter by authenticated `customer_id`.
- Address update/default actions require both address ID and authenticated customer ownership.
- Address edits are rejected when historical bookings or quotations reference the address.
- Ticket associations are validated against the same customer and reinforced by composite foreign keys.
- Customer support message reads exclude `is_internal=true`.
- Notification payloads are allow-listed before customer response.
- Password changes verify the current password and revoke other sessions.
- Support staff actions require existing `customer.support` permission; branch-linked tickets are branch checked.
- Support message/event history is append-only in the database.
- Existing same-origin checks, HttpOnly/SameSite session cookie and parameterized SQL are retained.

## Explicit limitations

- PostgreSQL RLS is not implemented or claimed.
- The shared `mgt_app` role still relies on backend authorization.
- Email change and email/phone verification are not available without an approved verification provider.
- No external notification provider or live payment provider is configured.
- Staff support branch-scope behaviour for unlinked/general tickets needs live role-matrix testing.

## Test evidence

The source verifier covers ownership predicates, internal-message exclusion, notification read ownership and password-session revocation. Live two-customer adversarial tests, role/branch tests and SQL policy/catalog checks are blocked.
