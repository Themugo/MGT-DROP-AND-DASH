# API Contract Register

| Method | Route | Permission / scope | Purpose |
|---|---|---|---|
| GET | `/api/ops/dashboard` | Staff with relevant dashboard/domain permission; branch scoped | Server-calculated operational metrics |
| GET | `/api/ops/my-assignments` | Authenticated staff; own direct/team assignments only | Personal work and assigned fulfilment legs |
| GET | `/api/ops/workforce` | `staff.manage`; branch scoped | Staff, teams and assignment history |
| GET | `/api/ops/cleaning/:id/checklist` | `cleaning.manage`; assigned-job restriction for cleaning staff | Active checklist for a quality-check occurrence |
| POST | `/api/ops/orders/:id/quality` | Family manager/supervisor role and branch scope | Record laundry/cleaning inspection and checklist response |
| GET | `/api/admin/bookings` | Booking read permission; branch scoped | Extended booking register |
| GET | `/api/ops/queue` | Existing booking/laundry/cleaning/fulfilment permissions | Enriched canonical job queues |
| PATCH | `/api/ops/laundry/:id/status` | `laundry.manage`; branch scoped | Guarded laundry transition |
| PATCH | `/api/ops/cleaning/:id/status` | `cleaning.manage`; branch scoped | Guarded cleaning transition |
| PATCH | `/api/ops/fulfilment/:id/status` | `fulfilment.manage`; branch and assigned-driver scope | Guarded dispatch transition and notification |
| POST | `/api/ops/fulfilment/:id/assign` | `fulfilment.manage` + `staff.manage` | Qualified manager assignment from scheduled state |
| GET | `/api/admin/reports` | `reports.read`; branch scoped | Date-filtered business reports |
| POST | `/api/admin/reports/export-audit` | `reports.read`; plus `finance.read` for finance data | Audit CSV export request |

Existing assignment, booking confirmation, finance, invoice, payment and refund routes are reused.
