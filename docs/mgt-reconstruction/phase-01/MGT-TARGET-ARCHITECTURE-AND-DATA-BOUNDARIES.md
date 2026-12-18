# MGT Target Architecture and Data Boundaries

## Proposed logical domains
**Shared core:** customer identity/preferences, addresses/service locations, branches/zones, service catalogue/pricing, quote/booking coordination, commercial order reference, payments/refunds/invoices/ledger, notifications/consent, staff/permissions/audit, reporting/support.

**Laundry:** intake and garment/item records, measured weight and price reconciliation, condition/stain/damage, processing batches/stages, quality inspection/rework, packaging and handoff.

**Cleaning:** site/scope, quote assessment/task breakdown, schedule/team assignment, checklist execution/consumables, evidence/supervisor QA, customer acceptance/rework.

**Fulfilment:** pickup and return legs, slots/capacity, assignment, proof of collection/delivery and exceptions.

## Data boundary recommendation
Phase 2 must decide between one canonical service booking/order aggregate with typed operational subdomains, or a service booking aggregate explicitly linked to shared financial records. Do not create parallel unrelated booking, order, payment and invoice aggregates.

Keep booking, payment/refund, pickup, laundry processing, cleaning job, return delivery and invoice/accounting state machines distinct. Notifications should react to committed business events and must not become a source of truth.

This is an architecture proposal only. No target tables, APIs, roles or migrations were implemented.
