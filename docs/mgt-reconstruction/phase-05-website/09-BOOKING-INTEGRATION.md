# 09 — Booking integration

Component: `BookingFlow` in `src/public/BookingFlow.tsx`. Entry points: Book a Service (header, hero, CTA), service cards and detail pages, and the customer account (now opens `/book`).

## Steps
1. **Service details**: home or business, fulfilment mode (only modes the API reports as available), branch (for drop-off), preferred slot from `/api/public/capacity-slots`, family-specific fields (laundry care notes; residential rooms; commercial business name and premises), instructions.
2. **Account**: sign in or register inline; the visitor stays on the booking page.
3. **Address** (collection or on-site): saved addresses or a new one with a zone; coverage is checked against the zones the service is available in.
4. **Price**: basis and quantity, then `POST /api/customer/pricing/preview`. If pricing is not configured or needs a site visit, the flow offers a quote instead.
5. **Review and send**: `POST /api/customer/bookings` with an idempotency key kept for the whole attempt.

Confirmation ("Booking request received" and the booking number) is shown **only after a 201 response**. Nothing is charged; MGT confirms the booking first.

## Fix made during testing
The booking steps were wrapped in a `<form>` that contained the sign-in form. Nested forms are invalid HTML: pressing "Create account" did nothing. The wrapper is now a `<div>` and the send button calls the handler directly. `verify:phase5-website` checks that no form is nested again.

## Verified
Browser: register inside the journey, calculate KES 600.00, submit, see booking number, find it in the account. API: idempotent replay returns the same booking, customers cannot see each other's bookings, uncovered addresses and missing branches are refused.
