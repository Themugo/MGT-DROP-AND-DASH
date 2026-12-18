# Dispatch and Fulfilment

The dispatch board uses existing fulfilment legs and exposes leg type, order/booking, customer, service, schedule, assigned staff and exception details.

Fulfilment status changes follow the existing PostgreSQL trigger graph. The status endpoint does not allow a manual `assigned` transition; a scheduled leg becomes assigned only through the qualified staff assignment endpoint. Scheduling/rescheduling requires a future scheduled start. Skipped transitions and changes from completed/cancelled terminal states are rejected. Failure requires a reason. Every transition is audited; customer-visible milestones enqueue customer notifications. Assignment continues to use the existing qualified, same-branch staff validation.

Drivers see and can update only fulfilment legs assigned to their own staff profile; managers must have `staff.manage` to assign a leg. No GPS tracking or proof-of-delivery capture is claimed. Existing proof fields are not yet exposed as a complete capture workflow.
