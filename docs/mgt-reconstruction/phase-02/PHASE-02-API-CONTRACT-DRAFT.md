# MGT Phase 2 — API Contract Draft

**Status:** Partially implemented at source level in `server/index.mjs` and `src/App.tsx`; this is not runtime-verified or production-certified. The table below remains the target contract; the implementation note at the end distinguishes routes actually present from remaining work.

## Public catalogue and booking

| Method | Route | Purpose | Required server rule |
|---|---|---|---|
| GET | `/api/public/service-categories` | Public tabs/categories | Return only categories with publicly visible services that accept quotes or bookings |
| GET | `/api/public/services` | Public catalogue | Read from `public_service_catalogue`; distinguish quote-request and direct-booking availability; filter by segment and coverage |
| GET | `/api/public/services/:code` | Service details | Reject unpublished, paused, expired or unavailable service |
| POST | `/api/public/quotes` | Request estimate/site quote | Validate customer, service, coverage and pricing policy |
| POST | `/api/public/bookings` | Create booking request | Public channel only; DB guard must reject inactive service or unavailable mode |
| GET | `/api/customer/bookings` | Customer's bookings | Enforce authenticated customer ownership |
| POST | `/api/customer/quotes/:id/decision` | Approve/decline quote revision | Decision must identify exact revision and actor |

## Administrator and operations

| Method | Route | Purpose | Required permission |
|---|---|---|---|
| GET | `/api/admin/service-rollout` | List all services and readiness | `service.rollout.read` |
| PATCH | `/api/admin/services/:id/configuration` | Update scope, description, capability config | `service.catalogue.manage` |
| PATCH | `/api/admin/services/:id/readiness` | Record readiness checks/evidence | `service.readiness.manage` |
| POST | `/api/admin/services/:id/publish` | Publish public tab/service | `service.rollout.activate` |
| POST | `/api/admin/services/:id/pause` | Emergency pause | `service.rollout.activate` |
| POST | `/api/admin/services/:id/resume` | Resume after readiness recheck | `service.rollout.activate` |
| PATCH | `/api/admin/categories/:id/visibility` | Enable/disable category tab | `service.rollout.activate` |
| PATCH | `/api/admin/branches/:id/services` | Branch and fulfilment availability | `branch.manage` |
| PATCH | `/api/admin/zones/:id/services` | Service-zone availability | `zone.manage` |
| GET | `/api/admin/service-publication-events` | View rollout audit | `audit.read` |
| GET | `/api/operations/laundry/jobs` | Laundry work queue | `laundry.manage` |
| GET | `/api/operations/cleaning/jobs` | Cleaning work queue | `cleaning.manage` |
| GET | `/api/operations/fulfilment/legs` | Dispatch queue | `fulfilment.manage` |

## Required API behaviour

- Use a trusted server-side PostgreSQL connection as `mgt_app`; never connect from the browser.
- Authenticate every private route and derive actor identity from the verified session, never from request JSON.
- Enforce role, permission, customer ownership and branch scope server-side.
- The public booking endpoint must hard-code `booking_channel='public'`; never accept a caller-provided staff/internal channel.
- For activation/readiness/category changes, set transaction-local `mgt.actor_id` and `mgt.change_reason` before the write so database audit triggers can attribute the change.
- Perform service availability, quote/booking creation, capacity reservation and state changes transactionally.
- Use idempotency keys for booking/payment/notification retry paths.
- Return structured validation errors without exposing SQL, secrets or internal records.
- Do not expose `mgt_app` credentials or database URLs to the browser.


## Source implementation checkpoint — 2026-12-12

The following route groups now exist in source (subject to database migration and runtime verification):

- Auth: `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`.
- Public: `GET /api/public/services`, `GET /api/public/branches`, `GET /api/public/zones`, `GET /api/public/capacity-slots`.
- Customer: profile and address GET/PUT/POST; own bookings GET/POST/cancel; own quotes GET/POST/decision.
- Admin: services/readiness/implementation/rollout; branches and branch-service availability; zones and zone-service availability; pricing books/rules; capacity slots; booking and quote queues; quote revision.
- Operations: role-gated laundry, cleaning and fulfilment queues/status updates.
- Booking conversion: staff confirmation with a locked capacity slot creates a canonical service order, typed laundry/cleaning job and separate fulfilment legs.

The routes not yet complete include category visibility administration, service/category CRUD, staff invitation/provisioning and role assignment, password reset and email verification delivery, customer invoice/payment/refund access, notification delivery worker, complete item/batch/checklist/recurrence/contract operations, driver assignment/routing/proof capture, full finance/ledger operations, and audit-log browsing.

## Known implementation constraints

- The API is local-only and refuses to start unless the runtime connection is `mgt_app@127.0.0.1:55432/mgt_drop_dash` on PostgreSQL 17. A production database endpoint has not been authorised.
- Customer registration currently creates an active local account without an email verification delivery path. This must be corrected before public production registration is enabled.
- Password-reset token storage exists but there is no complete reset workflow or outbound delivery.
- In-memory login throttling is not a distributed production rate limiter.
- The API currently uses Node's built-in HTTP server and `pg`; no additional framework has been added.
- Do not expose the API publicly until runtime migrations, session/security review, browser tests, full domain workflows and deployment controls pass.
