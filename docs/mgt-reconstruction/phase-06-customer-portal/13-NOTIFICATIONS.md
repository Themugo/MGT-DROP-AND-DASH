# 13 — Notifications

Status: **IMPLEMENTED — RUNTIME VERIFICATION PENDING** (see [22-FINAL-ACCEPTANCE.md](22-FINAL-ACCEPTANCE.md)). Date: 2026-12-19 (Africa/Nairobi). Branch `main`, start `626ec06`.

In-app notifications use the existing `notifications` table with `idempotency_key`, so a repeated event never creates a second
notification. Phase 6 adds templates for booking updates, laundry milestones (awaiting approval, processing, ready, released),
cleaning team assigned / in progress / completed, complaint status changes and support-staff alerts.

Customer centre: list with All / Unread, pagination, mark one read, mark all read, and a View link that opens the related
booking, tracking page, quotation, invoice or ticket. Payload values are passed through a customer-safe allow-list.

Preferences for email, SMS and WhatsApp are stored, but **no email, SMS or WhatsApp provider is configured**, so nothing is
sent outside the portal and the UI says so. No message is claimed as sent (blocker B2).

Evidence: API "Notifications are scoped, linkable and can be marked read", "Laundry customer notifications for real milestones
(no duplicates)", "Complaint status change notified the customer"; browser "Notifications: unread badge, open related record, mark all read".
