# 07 — Business account management

Status: **IMPLEMENTED — RUNTIME VERIFICATION PENDING** (see [22-FINAL-ACCEPTANCE.md](22-FINAL-ACCEPTANCE.md)). Date: 2026-12-19 (Africa/Nairobi). Branch `main`, start `626ec06`.

Business customers use the existing `customers.customer_type='business'` and `business_name` (no second identity table).

* Registration offers Personal or Business; Business requires a business name (server-enforced).
* `customers.billing_details` (0009, jsonb, object only, size-limited) stores KRA PIN (validated `A123456789Z` and upper-cased),
  accounts contact, billing email and phone, billing address and purchase-order reference. They appear on invoice and quotation documents.
* Personal accounts cannot set business fields (409), and a customer cannot change its own `customer_type` (column guard).

## Not implemented: multiple users per business
The schema has exactly one `auth_users` row per customer and no membership or role model for customers. The prompt's
per-member permissions (view bookings, view invoices, manage locations…) therefore cannot be enforced, and adding them is a
new identity feature, not a reconciliation. The profile API reports `multi_user_membership:false` with an explanation, and
the UI shows it. Logged as decision D1 in [21-BLOCKERS-REGISTER.md](21-BLOCKERS-REGISTER.md).
