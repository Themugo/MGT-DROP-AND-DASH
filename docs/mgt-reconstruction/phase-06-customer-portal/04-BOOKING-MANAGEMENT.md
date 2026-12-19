# 04 — Booking management

Status: **IMPLEMENTED — RUNTIME VERIFICATION PENDING** (see [22-FINAL-ACCEPTANCE.md](22-FINAL-ACCEPTANCE.md)). Date: 2026-12-19 (Africa/Nairobi). Branch `main`, start `626ec06`.

Reuses the Phase 4 booking engine and the Phase 5 public booking flow ("Book a service" opens `/book`). No second engine.

## List
`GET /api/customer/bookings?status=&page=&page_size=` — `status` is a canonical `bookings.status` value or a group
(`all`, `active`, `completed`, `cancelled`). Response includes `total` and `status_counts`. Rows show reference, service,
category, booked date, appointment, location, fulfilment method, amount (approved total, else estimate, else "Quotation pending")
and status plus the service-order state.

**Filter reconciliation.** The prompt's list was mapped to states that exist: Awaiting confirmation = `requested`; Confirmed =
`confirmed`; In progress = `in_service`; Awaiting your approval = `awaiting_approval`; Completed = `fulfilled`/`closed`;
Cancelled = `cancelled`; Rejected = `declined`. "Scheduled", "Ready for collection" and "Out for delivery" are **order or leg**
states, not booking states, so they are shown in the booking row (service state) and in tracking rather than as booking filters.

## Detail
`GET /api/customer/bookings/:id` returns the booking, timeline, legs, tracking, server `actions`, review and document links.
The page shows instructions, address or branch, schedule, order, price basis, quote, invoices with status, documents,
progress summary and support routes (ask, report a problem, request rework).

## Modify
`PATCH /api/customer/bookings/:id` accepts only `customer_notes` and `address_id`. `bookingCapabilities` decides: notes while
the booking is open; address only for collection/on-site bookings before a quote or confirmation, and the new address must be
owned, active and inside service coverage. Each change writes a `booking_events` row, an audit event and a `booking_updated`
notification. Schedule changes use the existing reschedule endpoint (confirmed bookings with reserved capacity). Financial and
status fields cannot be changed (also blocked by the 0007/0009 column allow-list triggers).

## Cancel
`GET /api/customer/bookings/:id/cancellation` previews eligibility and implications: no cancellation fee is configured, so
none is charged or invented; recorded payments are listed and refunds are left to finance; capacity release; the record is kept.
`POST …/cancel` enforces the same rules: allowed before the appointment starts and before any payment; an accepted order and its
open legs are cancelled with it; a paid booking returns `409 cancellation_requires_support`. Nothing is deleted.

Evidence: API group `bookings` (10 checks); browser checks "Bookings list filters…", "Cancelling shows the server preview…",
"Booking instructions can be changed…", "Dialogs close with Escape…".
