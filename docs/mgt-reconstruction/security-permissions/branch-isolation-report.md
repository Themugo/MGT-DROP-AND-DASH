# Branch isolation report

## Model

- **Branch scope comes only from trusted data.** The API reads `staff_user_roles.branch_id` (and `staff_profiles.branch_id`) for the session's staff member. It never takes branch scope from a request parameter.
- **Global vs branch staff.** A staff member holding any role assignment with `branch_id IS NULL` is global: `mgt.staff_scope='global'`. Otherwise `mgt.branch_ids` holds the set of permitted branches.
- **API layer.** `ensureBranchAccess(actor, branchId)` and `ensureFinanceBranchAccess` were kept. Global `booking.read.all` (and global `finance.manage` for finance) bypasses the branch match, as intended for global roles. List endpoints filter in SQL; Phase 8 moved the ops support-list filter into SQL, so it is no longer applied after `LIMIT` in JavaScript.
- **Database layer (0007).** `mgt_staff_branch_visible(target_branch)` returns true for global staff, or when `target_branch = ANY(mgt_ctx_branch_ids())`.
  - `bookings` and `quotes` use it directly (`p_staff_branch`).
  - `service_orders` is visible only when its booking is visible. Invoices, payments, refunds, laundry and cleaning jobs, quality inspections, assignments, fulfilment legs, rework, complaints and reviews are visible only when their service order is visible. This works through nested RLS, so one rule sets the ceiling for the whole chain.
  - Staff with no branch and no global assignment have an empty branch set and see no branch data. Suite check: "Unassigned staff (no branch) context sees no branch bookings" (baseline: 5 visible).

## Adversarial results (Branch A vs Branch B, disposable DB, all PASS)

`branch-isolation` group (15 checks):

| Check | Result |
|---|---|
| Branch A manager booking list excludes Branch B | PASS |
| `?branch_id=B` is ignored for bookings | PASS |
| Branch A manager cannot confirm a Branch B booking | PASS (403) |
| Branch A manager cannot move a Branch B order | PASS |
| Branch A manager cannot assign staff to a Branch B order | PASS |
| Branch A manager cannot assign Branch A staff to a Branch B order (team or staff reassignment) | PASS |
| Branch A operations queue excludes Branch B | PASS |
| Branch A workforce excludes Branch B staff | PASS |
| Branch A reports refuse `?branch_id=B` | PASS |
| Branch A report aggregates exclude Branch B | PASS |
| Branch-scoped finance officer cannot see Branch B invoices | PASS |
| Branch-scoped finance officer cannot refund a Branch B payment | PASS |
| Branch A support agent cannot read a Branch B ticket | PASS |
| Branch A support inbox excludes Branch B tickets | PASS |
| Driver cannot update a leg assigned to another driver | PASS |

Database checks (`database-rls` group):
- Branch A staff context cannot see Branch B bookings, orders or invoices (baseline saw 2 / 1 / 1).
- Branch A staff context cannot update a Branch B order, or insert a leg into one (baseline allowed both).
- A global finance officer context sees both branches.

## Design decisions kept (documented, not changed)

- Bookings with a NULL branch (for example, a home-collection request not yet routed) and support tickets with no linked booking are visible to branch-scoped support and booking staff, so they can be triaged. This matches the pre-Phase-8 behaviour. Changing it is a business decision (`outstanding-security-risks.md`, R-06).
- Staff, RBAC and team tables are readable by every staff context, because the workforce screens filter by branch in SQL. RLS does not hide other branches' staff names. The API workforce list does (tested).

## Status

**Implemented and runtime-tested on the disposable target.** Not applied to the persistent target.
