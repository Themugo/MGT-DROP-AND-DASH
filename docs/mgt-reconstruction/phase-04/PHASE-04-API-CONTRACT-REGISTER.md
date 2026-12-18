# Phase 4 API Contract Register

Existing routes were retained. New or materially extended contracts:

| Method | Route | Authorization | Purpose |
|---|---|---|---|
| POST | `/api/customer/pricing/preview` | Authenticated customer | Calculate current effective configured price; no client total accepted |
| POST | `/api/customer/bookings` | Authenticated customer | Existing booking creation extended with pricing input, approved quote conversion and customer idempotency key |
| POST | `/api/customer/bookings/:id/reschedule` | Owning customer | Transfer confirmed booking to an eligible capacity slot |
| POST | `/api/ops/orders/assign` | Staff with `staff.manage` | Assign one qualified staff member or team to an order |
| PATCH | `/api/ops/assignments/:id/:action` | Assigned staff or authorized manager | Accept, decline, complete or cancel assignment |
| POST | `/api/ops/fulfilment/:id/assign` | Staff with `fulfilment.manage` | Assign qualified branch staff to a fulfilment leg |
| PATCH | `/api/ops/orders/:id/status` | Authorized branch staff | Transition canonical service-order lifecycle |
| POST | `/api/admin/invoices` | Staff with `finance.manage` | Idempotently issue invoice from approved order amount |
| GET | `/api/customer/invoices` | Owning customer | List own invoices |
| POST | `/api/customer/payments` | Owning customer | Initiate pending payment; explicit mock opt-in required in non-production |
| POST | `/api/integrations/payments/mock/callback` | HMAC-signed integration callback | Process idempotent mock provider event |
| GET | `/api/admin/finance` | Staff with `finance.read` | Finance records |
| POST | `/api/admin/payments/:id/refunds` | Staff with `finance.manage` | Request a refund within remaining settled amount |
| POST | `/api/admin/refunds/:id/approve` | Staff with `finance.manage` | Approve refund request; does not claim provider execution |
| GET | `/api/customer/notifications` | Owning customer | List own in-app notifications |
| GET | `/api/ops/notifications` | Authenticated staff | List own in-app notifications |
| POST | `/api/admin/notifications/dispatch` | Global staff manager | Process queued in-app messages; external channels fail visibly without provider configuration |

The existing backend uses parameterized SQL transactions rather than callable business RPCs. No parallel RPC layer was added.
