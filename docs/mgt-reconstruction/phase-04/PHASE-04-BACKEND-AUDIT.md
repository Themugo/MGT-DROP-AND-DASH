# Phase 4 Backend Audit

## Baseline

- Starting branch: `main`
- Starting commit: `b945af843464c4a7acbb2676a79fe66d923ba327`
- Phase 3 archive SHA-256: `0ece7b4a9cc61ee3f53635edaa35561336704664fcc4c49fe99aa03036666bb4`
- Starting working tree: clean
- Project identity: MGT Drop & Dash Laundry
- Database target remains the dedicated local PostgreSQL 17 `mgt_drop_dash` target.

## Existing implementation matrix

| Domain | Existing implementation | Finding | Phase 4 action |
|---|---|---|---|
| Booking | `bookings`, `booking_events`, customer booking routes, staff confirmation, canonical `service_orders` | Existing but missing authoritative price enforcement, idempotency, quote conversion and rescheduling | Reused existing tables; added server pricing input, customer idempotency key, approved quote conversion and rescheduling |
| Pricing | `price_books`, `price_rules`, quote revisions and admin price configuration | Configuration existed; no central booking-time calculator | Added decimal-safe integer-cent pricing engine and preview endpoint |
| Scheduling | `service_capacity_slots`, capacity guard trigger and admin slot management | Capacity reservation already atomic at confirmation; reschedule unsupported | Preserved confirmation trigger and extended it to atomic reservation transfer |
| Assignments | `staff_profiles`, `teams`, `team_members`, `service_assignments`, `fulfilment_legs.assigned_staff_id` | Structures existed; assignment API absent | Added scoped staff/team assignment and fulfilment assignment routes |
| Lifecycle | Status checks and transition trigger for bookings, orders, typed jobs and fulfilment; booking events | Service-order event history/API absent | Added append-only order event history and controlled transition route; synchronized booking lifecycle |
| Payments | Existing invoices, payments, refunds tables | No secure callback contract or payment API | Added idempotent payment initiation, opt-in signed mock callback inbox, settlement and refund request/approval routes |
| Notifications | Existing notifications table | No idempotency or delivery processing | Added event/idempotency metadata, persistent in-app outbox and in-app delivery worker |
| Audit | Existing `audit_events` and application `audit()` helper | Core audit mechanism existed | Reused it for Phase 4 actions |

## Constraints discovered

- The environment contains no `node_modules`, PostgreSQL client/server, Docker or Podman executable.
- The archive has no `package-lock.json`.
- No authorized live database connection or provider credentials are available in this execution environment.
- Existing DB-level RLS gap remains. It was not partially enabled because the transaction principal contract is not yet implemented and tested.
