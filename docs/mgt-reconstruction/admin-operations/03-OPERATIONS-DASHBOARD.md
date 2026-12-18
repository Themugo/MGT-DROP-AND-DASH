# Operations Dashboard

Added `GET /api/ops/dashboard`.

Server aggregates include bookings today, new requests, awaiting confirmation, confirmed bookings, active orders, laundry/cleaning workload, quality queue, rework, ready-for-release, pending collections/deliveries, overdue and failed fulfilment, unassigned orders, open support and stale orders.

Counts use the canonical tables and Africa/Nairobi day boundary. Branch-scoped users are restricted to their assigned branches. Response fields are removed when the actor lacks the relevant permission. Metrics are not seeded or fabricated.

Dashboard metrics are a snapshot at request time; no realtime subscription is claimed.
