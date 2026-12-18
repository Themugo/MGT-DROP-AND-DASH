# Phase 3 — Foreign-Key and Contract Register

## Added ownership constraints

| Constraint | Child relationship | Parent relationship | Integrity guarantee |
|---|---|---|---|
| `quotes_address_customer_fk` | quote address/customer | customer address id/customer | Quote cannot reference another customer's address |
| `bookings_address_customer_fk` | booking address/customer | customer address id/customer | Booking cannot reference another customer's address |
| `bookings_quote_customer_service_fk` | quote/customer/service | quote id/customer/service | Booking consumes only its own customer's quote for the same service |
| `service_orders_booking_customer_fk` | booking/customer | booking id/customer | Order owner matches booking owner |
| `invoices_order_customer_fk` | service order/customer | order id/customer | Invoice owner matches order owner |
| `payments_order_customer_fk` | service order/customer | order id/customer | Payment owner matches order owner |
| `payments_invoice_customer_fk` | invoice/customer | invoice id/customer | Payment cannot point to another customer's invoice |
| `customer_reviews_order_customer_fk` | order/customer | order id/customer | Review belongs to the order's customer |
| `complaints_order_customer_fk` | order/customer | order id/customer | Complaint belongs to the order's customer |
| `rework_tasks_complaint_order_fk` | complaint/order | complaint id/order id | Complaint-linked rework stays on that order |

All ten constraints are added `NOT VALID` and then validated in the same migration transaction. A validation failure aborts the migration. No row is deleted, reassigned or rewritten.

## Existing application contracts

- Authentication resolves `auth_sessions` to `auth_users`, then to the customer or staff profile.
- Staff permission grants come from `staff_user_roles`, `staff_roles`, `staff_role_permissions` and `staff_permissions`.
- Customer access is scoped by `customer_id` in API query paths.
- Branch access is checked against staff role assignments and branch scope in the API.
- Business writes use parameterized SQL and explicit transactions.
- Audit-sensitive transactions set transaction-local `mgt.actor_id` and `mgt.change_reason`.
- Booking-to-service-order conversion is transactionally performed by the API; `bookings` and `service_orders` already enforce one service order per booking.
- The baseline contains trigger functions, not a documented application-facing RPC API.

## Security contract gap

No RLS policies are present in the baseline. Do not describe application authorization as database-enforced row security. A separate design and test gate is required before enabling RLS with the shared `mgt_app` connection.
