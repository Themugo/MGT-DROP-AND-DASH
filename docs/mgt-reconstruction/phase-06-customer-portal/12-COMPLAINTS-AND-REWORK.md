# 12 — Complaints and rework

Status: **IMPLEMENTED — RUNTIME VERIFICATION PENDING** (see [22-FINAL-ACCEPTANCE.md](22-FINAL-ACCEPTANCE.md)). Date: 2026-12-19 (Africa/Nairobi). Branch `main`, start `626ec06`.

Uses the existing `complaints` and `rework_tasks` tables; 0009 adds `request_kind` (complaint / rework_request), `requested_resolution`,
`booking_id` (FK to the same order and customer), the `complaint_events` history and a PostgreSQL transition guard:
open → investigating / awaiting_customer / resolved / rejected; investigating ↔ awaiting_customer; resolved / rejected → reopened; reopened → …

* A complaint needs a started service (an order exists); rework only once the order is ready or completed, with categories that
  match the service family (laundry quality, missing or damaged item, cleaning quality, incomplete service).
* Each complaint opens a linked support ticket (`complaint_id`, unique) so the conversation and the formal record stay together.
* Nothing is auto-approved. Staff (`customer.support`, branch-scoped) decide in the new **Complaints and rework requests** panel
  of the staff workspace (`src/StaffComplaintsPanel.tsx`). Resolve and reject require a message to the customer; opening a rework
  task also requires `laundry.manage` or `cleaning.manage`. Every change is a `complaint_events` row (customer-visible note only),
  an audit event and a `complaint_status_changed` notification.
* Customers can read their own complaints and history but cannot update status or resolution (RLS + column guard).
* Completed services can be rated once (private review).

Evidence: API "Complaint needs a started service…", "Rework cannot be requested before…", "Staff decisions: explanation required…",
"Customer cannot change complaint status…"; browser "Complaint form creates a linked complaint…" and "Support staff review the
complaint… the customer sees the outcome". Screenshot `staff-1366-complaints.png`.
