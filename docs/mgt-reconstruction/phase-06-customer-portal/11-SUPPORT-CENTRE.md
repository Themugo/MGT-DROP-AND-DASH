# 11 — Support centre

Status: **IMPLEMENTED — RUNTIME VERIFICATION PENDING** (see [22-FINAL-ACCEPTANCE.md](22-FINAL-ACCEPTANCE.md)). Date: 2026-12-19 (Africa/Nairobi). Branch `main`, start `626ec06`.

* Dashboard tabs: **Requests** (status badge, booking reference, last update, "MGT has replied" marker) and **Complaints and rework**.
* New request: category (Booking assistance, Collection and delivery, Laundry service issue, Cleaning service issue, Payment and
  invoice, Refund question, Quotation, Rescheduling, Cancellation, Account access, General enquiry), optional booking, invoice link
  carried from the invoice page, subject and message. Complaints and rework use their own form so they are investigated formally.
* Priority is never chosen by or shown to the customer; the server sets it (high for damage and missing items).
* Conversation: customer and staff messages with timestamps; `is_internal` notes are filtered in SQL and never returned.
  Replies are refused once a ticket is resolved or closed.
* Staff are notified through the existing support notification path.
* **Attachments are not supported**: there is no file storage or malware scanning, so the form says photos are not yet
  accepted and staff may ask for them (blocker B5).

Evidence: API group `support` (7); browser "Support conversation shows staff replies but never internal notes; reply works".
