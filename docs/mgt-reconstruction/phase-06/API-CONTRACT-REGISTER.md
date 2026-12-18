# Phase 6 API Contract Register

All `/api/customer/*` routes require an authenticated customer session and enforce `actor.customer_id` ownership. Staff support routes require the existing `customer.support` permission; branch checks apply when a ticket is tied to a branch-scoped booking. JSON error responses use the existing safe API error envelope.

| Method | Endpoint | Purpose / authorization | Database effect |
|---|---|---|---|
| POST | `/api/auth/register` | Existing customer registration | Creates canonical customer/auth user/session |
| POST | `/api/auth/login` | Existing login | Authenticates and creates session |
| POST | `/api/auth/logout` | Existing logout | Revokes current session |
| GET | `/api/auth/me` | Current identity | Read only |
| GET | `/api/customer/overview` | Server-calculated dashboard counts and outstanding balances grouped by currency | Read only; aggregates canonical customer records |
| GET / PUT | `/api/customer/profile` | Read/update own profile and communication preferences | Updates `customers` only |
| POST | `/api/customer/password` | Verify current password and change password | Updates `auth_users`; revokes other sessions |
| GET / POST | `/api/customer/addresses` | List/create own addresses | Reads/inserts `customer_addresses` |
| PUT | `/api/customer/addresses/:id` | Update own address only if not referenced by a booking/quote | Updates `customer_addresses`; preserves historical address references |
| POST | `/api/customer/addresses/:id/default` | Set own default address | Transactionally clears/sets `is_default` |
| GET | `/api/customer/bookings` | List own bookings | Read only |
| GET | `/api/customer/bookings/:id` | Own booking detail and timeline | Reads booking/order/event/invoice relations |
| GET | `/api/customer/bookings/:id/tracking` | Own customer-safe tracking timeline | Read only |
| POST | `/api/customer/bookings` | Existing booking creation, pricing and idempotency validation | Inserts canonical booking |
| POST | `/api/customer/bookings/:id/cancel` | Existing allowed customer cancellation | Updates canonical booking and audit/event history |
| POST | `/api/customer/bookings/:id/reschedule` | Existing capacity-aware reschedule | Transfers canonical capacity reservation |
| GET / POST | `/api/customer/quotes` | List/create own quotation requests | Reads/inserts canonical quotes |
| GET | `/api/customer/quotes/:id` | Own quote, revisions and decisions | Read only |
| POST | `/api/customer/quotes/:id/decision` | Existing customer approval/decline/request-change | Inserts quote approval and updates quote state |
| POST | `/api/customer/pricing/preview` | Existing server-side pricing preview | Read-only calculation |
| GET | `/api/customer/invoices` | Own invoices with paid/outstanding totals | Read only; balance calculated in SQL |
| GET | `/api/customer/invoices/:id` | Own invoice, payments and refunds | Read only |
| GET | `/api/customer/payments` | Own payment and refund history | Read only |
| GET | `/api/customer/payment-capabilities` | Reports mock-test capability only when explicitly enabled | Read only |
| POST | `/api/customer/payments` | Existing idempotent mock-only payment initiation | Inserts canonical payment only in explicit non-production mock mode |
| GET | `/api/customer/notifications` | Own in-app notifications and unread count | Read only |
| POST | `/api/customer/notifications/:id/read` | Mark own in-app notification read | Updates `notifications.read_at` |
| GET / POST | `/api/customer/support` | List/create own support requests | Reads/inserts support ticket/message/event and audit |
| GET | `/api/customer/support/:id` | Own ticket, public messages and status events | Read only; internal messages excluded |
| POST | `/api/customer/support/:id/messages` | Reply to own open ticket | Inserts immutable message/event and updates ticket status/time |
| GET | `/api/ops/support` | Staff inbox; requires `customer.support` | Read only |
| GET | `/api/ops/support/:id` | Staff ticket detail/messages; permission and branch checks | Read only; includes internal notes for authorized staff |
| POST | `/api/ops/support/:id/messages` | Staff response or internal note | Inserts message/event; customer notification for public response |
| PATCH | `/api/ops/support/:id/status` | Controlled support status transition | Updates ticket and appends event/audit/notification |

## Validation and error behaviour

- Invalid identifiers are handled by the existing safe PostgreSQL error mapper.
- Missing authentication returns 401; wrong account type/permission returns 403.
- Records outside customer ownership return 404 to avoid confirming their existence.
- Invalid state transitions, closed support requests, unsupported address edits and non-payable invoices return 409.
- Invalid request values return 400.
- No endpoint accepts client-supplied authoritative invoice balance, payment status, booking price, order status or staff assignment.

## Evidence boundary

This register is source-derived. Live HTTP request/response and database-effect verification remain blocked pending authorized PostgreSQL/runtime restoration.
