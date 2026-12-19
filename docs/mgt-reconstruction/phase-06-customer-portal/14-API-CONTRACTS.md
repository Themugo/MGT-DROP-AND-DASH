# 14 — API contracts

Status: **IMPLEMENTED — RUNTIME VERIFICATION PENDING** (see [22-FINAL-ACCEPTANCE.md](22-FINAL-ACCEPTANCE.md)). Date: 2026-12-19 (Africa/Nairobi). Branch `main`, start `626ec06`.

All customer routes require a customer session (`401` otherwise, which the frontend turns into the session-expired flow) and take
the customer id from the session. Errors are `{"error":{"code","message","request_id"}}`; no SQL or stack traces are returned.
State-changing requests must be same-origin (cross-origin refused). Money is returned as decimal strings.

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/customer/overview` | Dashboard counts, balances, upcoming |
| GET | `/api/customer/activity` | Recent activity (25) |
| GET | `/api/customer/profile` | Profile, sign-in facts, business note |
| PUT | `/api/customer/profile` | Name, preferences, business name, billing details |
| POST | `/api/customer/password` | Change password |
| POST | `/api/auth/password-reset/request` | Generic reset request |
| POST | `/api/auth/password-reset/confirm` | Use reset token once |
| GET | `/api/customer/sessions` | Active sessions |
| POST | `/api/customer/sessions/revoke-others` | Sign out other devices |
| POST | `/api/customer/sessions/:id/revoke` | Sign out one device |
| POST | `/api/customer/account/closure-request` | Closure request ticket |
| GET/POST | `/api/customer/addresses` | List / add |
| PUT | `/api/customer/addresses/:id` | Edit unused address |
| POST | `/api/customer/addresses/:id/default` | Set default |
| POST | `/api/customer/addresses/:id/archive` | Remove (archive) |
| GET | `/api/customer/bookings?status&page&page_size` | List with canonical filters |
| GET | `/api/customer/bookings/:id` | Detail, actions, documents |
| GET | `/api/customer/bookings/:id/tracking` | Tracking |
| GET | `/api/customer/bookings/:id/cancellation` | Cancellation preview |
| POST | `/api/customer/bookings/:id/cancel` | Cancel |
| PATCH | `/api/customer/bookings/:id` | Modify notes/address |
| POST | `/api/customer/bookings/:id/reschedule` | Reschedule (existing) |
| POST | `/api/customer/bookings/:id/review` | Rate completed service |
| GET | `/api/customer/quotes, /quotes/:id` | Quotations (existing) |
| POST | `/api/customer/quotes/:id/decision` | approved / declined / requested_change (existing) |
| GET | `/api/customer/invoices, /invoices/:id` | Invoices |
| GET | `/api/customer/payments, /payments/:id` | Payments, refunds |
| POST | `/api/customer/payments` | Mock payment initiation (test only) |
| GET | `/api/customer/payment-capabilities` | Which payment mode is available |
| GET | `/api/customer/documents/(invoice|receipt|quote|booking)/:id` | HTML documents |
| GET/POST | `/api/customer/support` | Tickets |
| GET | `/api/customer/support/:id` | Conversation + complaint history |
| POST | `/api/customer/support/:id/messages` | Reply |
| GET/POST | `/api/customer/complaints` | Complaints and rework |
| GET | `/api/customer/notifications?unread&page&page_size` | Notifications |
| POST | `/api/customer/notifications/:id/read` | Mark read |
| POST | `/api/customer/notifications/read-all` | Mark all read |
| GET | `/api/ops/complaints` | Staff list (customer.support, branch scope) |
| PATCH | `/api/ops/complaints/:id` | Staff decision |

Pagination: `page` (from 1) and `page_size` (1–100). Rate limits: password reset (above), password change 8 per 15 min,
registration 20 per hour per IP, login (existing). Unknown or another customer's ids return 404 (no existence leak).
