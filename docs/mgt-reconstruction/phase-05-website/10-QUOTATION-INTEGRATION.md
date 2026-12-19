# 10 — Quotation integration

- Entry: "Request a Quote" on cards, "Request a Custom Quote" on quote-only detail pages, `/book?intent=quote`, and from the customer account.
- The same `BookingFlow` runs in quote mode: no price step; the request goes to the existing `POST /api/customer/quotes` with the scope fields.
- Commercial requests capture business name, premises type and a description of the work.
- Confirmation "Quote request received" only after a 201 response. Approved quotes are still booked from the account (`bookApprovedQuote`, unchanged).

## Verified
- Browser: signed-in customer requests a commercial on-site quote with a new covered address.
- API: quote refused (409) for a service that does not accept quotes; refused for an uncovered address.
