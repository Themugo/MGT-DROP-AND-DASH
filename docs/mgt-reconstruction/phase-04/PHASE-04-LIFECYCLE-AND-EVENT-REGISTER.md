# Lifecycle and Event Register

- Existing booking status trigger and `booking_events` retained.
- Existing service-order state transition guard retained.
- Added `service_order_events` as append-only history while `service_orders.status` remains canonical current state.
- New order status route authenticates and authorizes branch-scoped staff, locks the order, validates the allowed transition, updates the order, inserts an event, records audit and enqueues customer notification in one transaction.
- Booking transitions to `in_service`, `fulfilled` or `cancelled` are synchronized when corresponding service-order transitions occur.
- Typed laundry/cleaning job and fulfilment leg state machines remain separate; the platform does not force their workflows into one state sequence.

- Order transition to ready/completed is gated by the typed laundry/cleaning job state; final completion additionally requires every fulfilment leg to be completed.
