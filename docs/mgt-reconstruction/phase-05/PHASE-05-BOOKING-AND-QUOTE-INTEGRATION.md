# Booking and quotation integration

The public site links into the existing authenticated customer workspace. Selecting a service retains its canonical service ID and configured pricing basis in application state.

- Bookable services open the existing customer booking flow.
- Quote-enabled services open the existing customer quotation flow.
- Unauthenticated visitors are directed to the existing customer registration/sign-in panel.
- Existing address ownership, branch/zone, capacity, price preview, quote approval and booking idempotency controls remain in the existing backend.

The Phase 5 public site does not add a cart, checkout, parallel quote engine or second booking API. Full end-to-end execution remains blocked by the Phase 4 missing PostgreSQL/runtime environment and unavailable React/Vite dependencies.
