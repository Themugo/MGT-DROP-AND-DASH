# RBAC and Branch Isolation

The portal uses the existing permission catalogue and role mappings. UI sections are role-filtered for usability; backend checks remain authoritative.

- Dashboard metrics are filtered by effective permissions.
- Booking register and queues retain branch scoping.
- Workforce roster/teams/assignments require `staff.manage` and branch scope unless global.
- Finance records require `finance.read`; refund mutations require `finance.manage`.
- Reports require `reports.read`; finance report sections require `finance.read`.
- Report export audit requires report permission and finance permission when finance content is included.

No permission seeds or role mappings were changed. No RLS implementation is claimed.
