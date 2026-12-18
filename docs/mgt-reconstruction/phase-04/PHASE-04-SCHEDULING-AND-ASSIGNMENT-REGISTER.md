# Scheduling and Assignment Register

## Scheduling

- Existing `service_capacity_slots` remain canonical.
- Existing booking confirmation trigger remains the reservation authority.
- Confirmation increments reserved capacity conditionally in PostgreSQL, preventing oversubscription under concurrent confirmations.
- New reschedule route locks booking and replacement slot; the Phase 4 trigger releases the old slot and reserves the new slot in the same transaction. Failure rolls back both operations. The booking and both capacity slots are locked in a consistent UUID order to reduce reschedule deadlocks.
- Cancellation and transition into service continue to release reserved capacity through the trigger.
- No operating hours, durations, calendars, or capacity are fabricated; an admin must create a valid future slot.

## Assignment

- Existing `service_assignments`, `staff_profiles`, `teams`, `team_members` and fulfilment leg columns are reused.
- Assignment checks active staff/team status, branch, skill/qualification, active team members and current assignments.
- Exactly one staff member or team is assigned per service-assignment record.
- Reassignment cancels prior active assignment of the same type and inserts a new record, preserving history.
- Fulfilment assignment validates branch and fulfilment/driver skill.
- Staff shift calendars and true time-overlap checks remain outstanding because no shift/calendar schema or approved operating model exists.
