# 03 — Customer dashboard

Status: **IMPLEMENTED — RUNTIME VERIFICATION PENDING** (see [22-FINAL-ACCEPTANCE.md](22-FINAL-ACCEPTANCE.md)). Date: 2026-12-19 (Africa/Nairobi). Branch `main`, start `626ec06`.

Source: `GET /api/customer/overview` and `GET /api/customer/activity`; UI `src/portal/Overview.tsx`.

| Requirement | Implementation |
|---|---|
| Greeting, preferred name, account type | First word of `display_name`; kicker shows "Personal account" or "Business account · <business name>". No email or phone on the dashboard. |
| Quick actions | Book a Service, Track a Booking, View Payments, Request Support, Request a quotation. |
| Active bookings | `bookings.status` in draft…in_service (cancelled, declined, no_show, fulfilled, closed excluded). |
| Pending quotations | quotes in draft/issued/awaiting_approval; separate "awaiting you" count drives a call-out. |
| Services in progress | Orders in scheduled…on_hold, **or** still `accepted` but whose laundry/cleaning job has recorded real work (operations move the job before the order; found in browser testing). |
| Completed services | bookings fulfilled/closed. |
| Outstanding invoices / balance | Server-computed per currency: invoice total minus succeeded payments; void, draft and refunded invoices carry 0. |
| Unresolved support | tickets not resolved/closed. |
| Upcoming services | Confirmed/in-service bookings from 12 h ago onward, with location and server capabilities. |
| Recent activity | Union of booking, order, job/leg progress, invoice, payment, quote and support events, newest first, each linked to its record. |

Evidence: API checks "Overview counts come from records (cancelled not active)…", "Recent activity is the customer's own…",
"Business account sees its own business name…"; browser check 1 asserts 4 active, 2 in progress, KES 600.00 outstanding
(from an admin-configured 150/kg rate × 4 kg) and the quick actions. Screenshot `evidence/screenshots/desktop-1440-overview.png`.
