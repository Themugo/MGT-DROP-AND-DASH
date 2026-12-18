# Booking and Pricing Register

- Canonical booking, quote, quote revision, order and invoice tables are reused.
- Booking submission supports idempotency by `(customer_id, idempotency_key)`.
- Customer ownership and quote scope are validated server-side.
- Public booking service readiness is still enforced by the existing public catalogue view and database guards.
- Price preview selects active, effective price books and active rules by service, basis, branch preference and customer segment.
- Arithmetic uses BigInt cents; quantity supports up to three decimal places and money up to two decimal places.
- Minimum quantity, minimum charge and configured rounding are honored.
- Booking-time calculation is repeated server-side; frontend preview is never trusted as the persisted total.
- The complete calculation snapshot records price book, rule, basis, unit, quantity, rate, totals and calculation timestamp.
- No tax, fee, surcharge or discount is applied without approved persisted configuration.
- `site_quote`, `hybrid` and `recurring_package` return quote-required until their business rules are approved and implemented.
- An approved customer quote may be converted into a booking only when customer, service, fulfilment, branch and address match the quote.
- Booking confirmation requires a non-null approved total.
