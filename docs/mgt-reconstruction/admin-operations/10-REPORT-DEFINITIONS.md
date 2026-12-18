# Reporting Definitions and Catalogue

Added `GET /api/admin/reports?from=YYYY-MM-DD&to=YYYY-MM-DD[&branch_id=UUID]`. Date ranges are validated and capped at 366 days; day grouping uses `Africa/Nairobi`.

Report families:
- Bookings by day/status/service/branch.
- Quote status funnel and bookings linked to quotes.
- Service-order processing by family/status.
- Fulfilment by leg/status.
- Assignment workload by staff/team, assignment type and status.
- Rework tasks by family/status.
- Finance collections by currency/day/service/branch, invoice receivables and refunds by status/currency when `finance.read` is granted.

CSV export is generated from the filtered report payload after a permission-checked audit event. Export does not create a server-side report file.
