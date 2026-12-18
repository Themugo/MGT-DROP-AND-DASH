# MGT Business-Domain Gap Analysis

MGT currently has no implemented business domain. All items below are future requirements, not existing features.

## Laundry
Service catalogue; per-kg/per-garment/per-item pricing; special treatment; drop-off/pickup; garment intake; count and weight; condition/stain/damage notes; customer approval; sorting, washing, drying, ironing, folding; quality inspection; packaging; dispatch; delivery; collection confirmation; complaints and rework are all MISSING.

## Cleaning
Residential/commercial/deep/scheduled/one-time services; site assessment; scope and quotation; cleaning checklists; scheduling; staff/team assignment; supplies/equipment; job execution; before/after evidence; supervisor approval; customer confirmation; quality assurance; rework and complaints are all MISSING.

## Shared capabilities
Customer accounts/addresses, service catalogue, quotes, booking, canonical service order/job, payments/refunds, invoices/receipts, finance, promotions, notifications, pickup/delivery, staff, branches, reporting, support and audit trail are all MISSING.

## Domain risks
1. Laundry and cleaning require distinct operational lifecycles.
2. Customer, booking, finance and communications should be shared where appropriate, not duplicated.
3. Pricing units vary by weight, garment/item, fixed package, area, task scope and custom quote.
4. Laundry intake weight may change the final charge and requires explicit customer approval/adjustment policy.
5. Cleaning requires scope, checklists, staff assignment and completion evidence.
6. Payment, invoice, booking, collection, processing and delivery states must remain separate.

No workflow or schema was implemented in this audit.
