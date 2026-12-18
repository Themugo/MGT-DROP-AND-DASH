# Security report

## Preserved controls

- Public catalogue reads only the existing `public_service_catalogue` view.
- Service detail resolution uses the published service response; unpublished service IDs/codes are not fetched through a new public detail API.
- Booking and quotation entry points require the existing customer authentication and backend authorization.
- Price calculation remains server-side and authenticated.
- Customer-owned addresses, quotes and bookings continue to be validated by existing backend handlers.
- No public price endpoint, new customer identity or new write API was introduced.

## Not independently certified

No live PostgreSQL instance, browser runtime or dependency installation was available in this execution environment. Consequently, direct-object-reference attacks, request tampering, authenticated API authorization and actual booking/quote transactions were not re-executed in a live environment. Phase 4 security/runtime blockers remain open. Do not interpret this source integration as a new security certification.
