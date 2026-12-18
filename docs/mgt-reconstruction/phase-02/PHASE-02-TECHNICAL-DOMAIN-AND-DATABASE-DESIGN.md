# MGT Phase 2 — Technical Domain and Database Design

**Status:** Source-level design and migration draft; not applied to a live database.  
**Owner-approved constraints:** residential + office/commercial cleaning; laundry collection/delivery + branch drop-off; administrator-controlled public rollout without code changes.  
**Database target:** dedicated local PostgreSQL 17 only (`127.0.0.1:55432/mgt_drop_dash`).  
**Last reviewed:** 2026-12-12.

## 1. What the repository currently proves

The source baseline contains a React 18 / TypeScript / Vite 6 shell, PostgreSQL 17 Docker configuration, a fail-closed migration runner, one foundation migration, and isolation/database-target verification scripts. It does not contain a backend HTTP API, authentication implementation, customer portal, service-booking workflow, or operational laundry/cleaning modules. The current execution environment has no Docker, PostgreSQL client, installed dependencies, or npm registry access. Therefore this document and the new migration are source artifacts only. No live database operation has occurred.

## 2. Target bounded contexts

| Context | Owns | Must not own |
|---|---|---|
| Identity and access | Auth subject mapping, staff/customer identities, roles, permissions, scoped grants | Public service pricing or job execution |
| Service catalogue and rollout | Service definitions, variants, capability requirements, readiness, publication state | Booking and payment lifecycles |
| Commercial | Price books, price rules, quotes, revisions, approvals, invoices, payments, refunds | Laundry processing status |
| Booking | Customer request, selected service, requested slot, channel, booking transitions | Physical collection or production progress |
| Laundry operations | Intake, garments/items, measured weight, batches, processing, QC, packaging | Customer payment state |
| Cleaning operations | Residential/commercial scope, site assessment, checklists, recurring occurrences, QA | Driver dispatch state |
| Fulfilment | Collection, delivery, branch handover, onsite arrival/departure, proof and exceptions | Service-job completion |
| Workforce and capacity | Staff skills, teams, branch assignment, service assignments | Customer-facing service publication |
| Communications | Notification intent, channel, retry and delivery state | Source-of-truth booking status |
| Governance | Append-only audit and service-publication history | Editable business state |

The proposed shared commercial reference is `service_orders`, one per accepted booking, with exactly one typed `laundry_jobs` or `cleaning_jobs` record. Payments, invoices, fulfilment legs and staff assignments reference the canonical service order. This remains a proposed model and should receive a final domain review before applying migrations.

## 3. Public rollout is a server-enforced lifecycle

A service has four distinct dimensions:

1. `implementation_status`: planned → in progress → implemented → verified.
2. `readiness_status`: not assessed / blocked / incomplete / ready.
3. `public_visible`: public navigation and catalogue visibility.
4. `quote_request_enabled`: whether the public can request an estimate/site quote.
5. `bookable`: whether a new public booking can be accepted.

`paused` is an emergency or operational stop. Effective dates can stage future publication. A service may be visible and quote-request-enabled without accepting direct bookings. Branch and zone availability independently determine where a service can be fulfilled.

The database draft adds:

- `service_readiness_checks` — required evidence and pass/fail state.
- `branch_service_availability` — branch and fulfilment-mode enablement/capacity.
- `service_zone_availability` — zone and fulfilment-mode enablement.
- `public_service_catalogue` — only verified, ready, visible, quote-enabled or bookable, unpaused services with at least one enabled active branch/zone channel.
- A `services` guard trigger — refuses public visibility/bookability unless implementation is verified, readiness is ready, required checks pass and the service is not paused.
- A `bookings` guard trigger — rejects public bookings and quote requests for inactive/paused/unready services and checks supported fulfilment mode, branch and zone.
- `service_publication_events`, `service_category_events` and `service_readiness_events` — append-only change history.

Internal/staff booking channel is distinct from public booking so authorised staff workflows can assess or test a service that is not public. That bypass must only be exposed through a future authenticated API with permission checks; it is not a public bypass.

Normal activation requires no source-code change or redeployment. Deactivation stops new public demand but does not delete, cancel or hide existing service orders.

## 4. Fulfilment modelling decision

Laundry's collection-and-delivery option is a customer fulfilment mode called `collection_delivery`. It creates separate `collection` and `delivery` fulfilment legs. Branch drop-off and branch pickup are separate handover legs. A cleaning booking uses `onsite`, with arrival/departure legs if operational evidence is required. Fulfilment completion never implies service-job completion or payment settlement.

## 5. Pricing model

The migration supports KES as the default currency and exact `numeric(14,2)` monetary amounts. It seeds no prices, taxes, fees, minimum charges or turnaround promises. Price rules are versioned through price books and effective dates. Supported bases include per kg, item, garment, package, room, area, hourly, team-hour, site quote, hybrid and recurring package. Quotes and quote revisions snapshot the scope and pricing at the time of issue. Customer approval is recorded against a specific quote revision.

A future pricing service must use decimal arithmetic end-to-end, preserve the initial estimate, compute measured/final charges, and require explicit approval before additional chargeable work proceeds.

## 6. Workflow status controls

The migration adds explicit transition guards for bookings, service orders, laundry jobs, cleaning jobs, cleaning occurrences and fulfilment legs. These transitions are intentionally separate. They are a first implementation baseline and require executable PostgreSQL tests before live use. New business exceptions must be added through a new migration, not by silently rewriting an applied migration.

## 7. Roles and permissions

The proposed role catalogue includes super administrator, business administrator, operations manager, branch manager, laundry supervisor, cleaning supervisor, customer support, finance officer, cashier, driver, laundry operator, cleaning staff and customer. The migration seeds permission codes and explicit role-permission mappings. Branch scope is stored on role assignments but must be enforced in the trusted API layer.

**Important security limitation:** the current repository has no authentication or API service. PostgreSQL role `mgt_app` is a trusted server identity, not an end-user identity. The migration grants it access to domain tables but deliberately withholds access to foundation metadata and migration ledger; append-only audit/publication history is insert/select only. This does not by itself implement customer isolation or staff authorization. No browser must connect directly to PostgreSQL. A server-side authentication and authorization layer is mandatory before real use.

## 8. Migration contents

`database/migrations/0002_service_business_domain.sql` introduces 56 logical domain tables, service catalogue seeds (all inactive and unverified), readiness gates, role/permission seeds, price books/rules, customers, quotes, bookings, service orders, typed laundry and cleaning jobs, fulfilment, workforce, finance, notifications, complaints, rework, audit, public catalogue view and database-level guards.

No real price amounts are inserted. No branch, zone, opening hour, tax policy, service-level promise, staff member, customer or live credential is inserted.

## 9. Outstanding implementation requirements

The migration currently defines 56 domain tables, seeds 15 inactive/unverified services and 13 role definitions with explicit permission mappings. It is not a complete production system. The next engineering work must add and test:

- Authenticated Node API/service layer using `mgt_app`, with session security and server-side role/permission checks.
- Admin service-management endpoints for readiness, publication, pause/resume and branch/zone configuration; each activation change must set transaction-local `mgt.actor_id` and `mgt.change_reason` for the database audit trigger.
- Customer-facing catalogue/booking endpoints that only use the public view and cannot set `booking_channel='staff'` or `internal_test`.
- Transactional quote/booking/order creation and state transition commands.
- Full workflow screens for laundry, residential cleaning, commercial cleaning and fulfilment.
- Automated PostgreSQL migration, transition, permission, activation-bypass, price calculation and concurrency tests.
- Browser tests and mobile layout verification.
- Backup/restore and live catalog reconciliation on the authorized Windows/Docker environment.

## 10. Acceptance boundary

This is not Phase 1 acceptance. The migration has not been applied. The UI is explicitly a design preview and does not persist activation changes. No backend API or authentication has been implemented in this pass. Do not deploy or publicly expose this source state.
