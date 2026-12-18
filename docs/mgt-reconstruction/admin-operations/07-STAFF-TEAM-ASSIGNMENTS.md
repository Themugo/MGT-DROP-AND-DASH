# Staff and Team Assignments

Added `GET /api/ops/workforce`, permission-gated by `staff.manage`, returning branch-scoped staff, teams, active team member counts and assignment history.

The UI supports assigning a qualified staff member or compatible team to laundry/cleaning service orders using the existing assignment endpoint. It displays assignment history and provides accept/decline actions for assigned staff; assigned staff or active team members may complete an accepted assignment only after the canonical service-order/job workflow reports the work ready or completed; managers retain oversight. A personal work view exposes only the signed-in staff member's direct/team assignments and their own fulfilment legs. Laundry operators and cleaning staff see only their active assigned jobs; drivers see only fulfilment legs assigned to their staff profile.

Staff and team records are read-only in this workspace. Staff onboarding, editing, role grants, shift calendars and availability planning were not introduced. Existing backend branch, skill, active status and conflict validation remains authoritative.
