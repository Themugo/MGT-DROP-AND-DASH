# MGT Phase 3 — Database Architecture Reconciliation Report

**Status:** Source-level Phase 3 implementation completed; live database acceptance BLOCKED.  
**Baseline:** Phase 2C commit `e88492d` in the supplied authoritative archive.  
**Database target:** PostgreSQL 17, `127.0.0.1:55432/mgt_drop_dash`, migration role `mgt_migrator`.  
**Scope:** Reconcile existing schema and application contracts; preserve all existing records and migration history.

## 1. Baseline and preservation

The authoritative Phase 2C archive contains Git branch `main` at `e88492d`, with Phase 2 baseline commit `c82316e` retained in history. The project has three pre-existing migrations:

- `0001_foundation_metadata.sql` — application identity metadata.
- `0002_service_business_domain.sql` — 56 business-domain tables, service catalogue, booking and quote workflows, laundry and cleaning entities, fulfilment, finance, role/permission catalogues, audit history, views, functions and triggers.
- `0003_authenticated_identity.sql` — four authentication/idempotency tables and the quote request-scope extension.

Phase 3 does not rewrite these migrations. It adds `0004_relational_integrity.sql` only. The migration contains no DROP, TRUNCATE, DELETE, customer backfill or financial-value update. It adds composite candidate indexes and ownership-aware foreign keys. Foreign keys are added `NOT VALID` and explicitly validated; a historical mismatch aborts the migration transaction rather than deleting or silently changing records.

## 2. Existing schema reconciliation

The Phase 2C architecture already contains the core service-booking entities. Creating a parallel booking, order or financial schema would duplicate existing work and is deliberately avoided.

| Domain | Existing canonical structures | Phase 3 treatment |
|---|---|---|
| Customer identity | `customers`, `customer_addresses`, `auth_users`, `auth_sessions` | Preserve UUIDs; enforce address/customer ownership in quote and booking relationships |
| Catalogue and rollout | `service_categories`, `services`, `service_variants`, readiness, publication and availability tables | Retain existing readiness-gated model |
| Quotes | `quotes`, `quote_revisions`, `quote_approvals` | Enforce quote/address ownership and booking quote/customer/service match |
| Bookings | `bookings`, `booking_events`, capacity slots | Preserve existing booking lifecycle; add ownership composite key constraints |
| Service orders | `service_orders` | Enforce booking/customer identity consistency |
| Laundry | `laundry_jobs`, `laundry_items`, `laundry_batches`, `laundry_batch_items` | Retain typed laundry workflow |
| Cleaning | contracts, jobs, recurring schedules, occurrences and checklists | Retain typed residential/commercial cleaning workflow |
| Fulfilment | `fulfilment_legs` | Retain independent fulfilment lifecycle |
| Finance | `invoices`, `payments`, `refunds` | Preserve existing identifiers, amounts and currency; enforce customer/order/invoice relationships |
| Governance | staff profiles, roles, permissions, assignments, audit and publication events | Retain existing role and audit architecture |

## 3. Phase 3 migration changes

`database/migrations/0004_relational_integrity.sql` adds these enforced relationships:

1. Quote address belongs to the quote customer.
2. Booking address belongs to the booking customer.
3. Booking quote belongs to the same customer and service.
4. Service order customer matches the originating booking customer.
5. Invoice customer matches the service-order customer.
6. Payment customer matches the service-order customer.
7. Payment invoice, when supplied, belongs to the same customer.
8. Customer review customer matches the reviewed service order.
9. Complaint customer matches the complained-about service order.
10. Rework task complaint belongs to the same service order.

Supporting indexes were added for quote revisions, customer/order lookups, invoice/payment lookup, refund history, complaint/rework queues and booking/fulfilment event histories.

All deletes remain restricted by the existing schema or new constraints. No cascade deletion was introduced for commercial, customer or financial history.

## 4. Customer and financial preservation

No data migration or customer/financial row update is included in Phase 3 source migration. Customer IDs, booking IDs, invoice IDs, payment IDs, refund IDs, amounts, currency, provider references and timestamps are untouched by the migration.

The new composite foreign keys enforce same-customer relationships that single-column foreign keys could not express. If existing records violate these relationships, validation will fail and the migration transaction will roll back. The correct next step is a separately reviewed reconciliation of the specific offending records, not deletion or reassignment by guesswork.

The existing finance model currently consists of invoices, payments and refunds. There is no separately implemented invoice-line, payment-allocation or general-ledger table in the Phase 2C baseline. Phase 3 intentionally does not invent a parallel ledger or claim accounting reconciliation is complete. That is a future finance-domain decision requiring the real accounting and settlement contract.

## 5. Foreign keys and indexes

The baseline already contains extensive single-column foreign keys, restrictive deletion rules and family guards. Phase 3 adds composite ownership keys for cross-entity consistency. The migration validates all ten new foreign keys explicitly.

**Important:** validation has not been run against the real database. Static review cannot establish that existing production/development rows satisfy these new relationships.

## 6. Policies, RLS and authorization boundary

The Phase 2C migrations contain **zero PostgreSQL RLS policies and zero `ENABLE ROW LEVEL SECURITY` statements**. Access control is implemented in the trusted Node application using authenticated actors, role permissions and branch-scope checks. The API sets transaction-local `mgt.actor_id` and `mgt.change_reason` values for audited database operations.

Phase 3 does not enable RLS prematurely. The runtime currently connects through a shared `mgt_app` database role and does not establish a complete transaction-local database principal and customer/branch context for every query. Enabling RLS without that contract would risk breaking legitimate workflows or encouraging a permissive bypass policy.

**Production security gap retained explicitly:** customer/branch isolation is currently enforced by the application service, not independently by RLS. Before enabling RLS, design and test a complete transaction-local principal/context contract, set it on every transaction, force RLS where appropriate, and test both application and direct SQL access using the actual least-privilege runtime role. Do not treat frontend hiding as authorization.

## 7. Triggers, functions and RPC contracts

The existing business migration defines 14 PL/pgSQL functions and 30 triggers. Their responsibilities include initial-state guards, legal state transitions, booking capacity reservation, service readiness/publication guards, booking/service-family consistency, append-only audit/publication events and booking status history.

The source inventory contains no application-facing callable business RPC contract. Existing functions are trigger functions; the backend uses parameterized SQL through `pg` and application service transactions. Phase 3 therefore does not create redundant RPC endpoints. Backend SQL call sites remain the operative contracts.

The application uses `set_config('mgt.actor_id', ..., true)` and `set_config('mgt.change_reason', ..., true)` inside transactions. This is transaction-local and consistent with trigger audit expectations. It is not, by itself, a complete RLS principal model.

## 8. Migration governance

The existing migration runner verifies the authorised database URL, database name, host, port, migration role, database owner, PostgreSQL major version, private server address, role privilege flags, migration ledger and checksums. It refuses unknown applied migration versions and checksum drift.

Phase 3 uses a new ordered migration. Previously applied migration files remain unchanged. The runner applies each migration in a transaction and records its SHA-256 checksum only after successful application.

No database connection, backup, restore, migration execution or live schema inspection was possible in the current execution environment. The authorised host PostgreSQL/Docker runtime is not available here. Consequently the new migration is **NOT EXECUTED** and no claim of live schema integrity is made.

## 9. Test and verification status

Source-level checks are provided by `scripts/verify-phase3-database.mjs` and the existing Phase 0/2 verification scripts. These checks verify that the canonical baseline remains present, Phase 3 constraints exist, the migration is non-destructive, the customer/financial ownership relationships are represented, and RLS/RPC limitations are documented.

Not executed against PostgreSQL:

- migration application and checksum ledger update;
- actual foreign-key validation against existing records;
- catalog inspection of constraints, indexes, triggers, functions and grants;
- customer UUID and financial record before/after snapshots;
- direct-SQL cross-customer isolation tests;
- concurrency tests for booking capacity and payment/refund invariants;
- backup and restore verification;
- application integration and browser regression tests.

## 10. Outstanding production blockers

1. Restore access to the authorised local PostgreSQL 17 Docker service and verify the exact database identity.
2. Take and verify a database backup before applying Phase 3.
3. Run `npm run db:status` and review the actual migration ledger.
4. Run `npm run db:migrate`; if validation fails, capture the exact violating rows and prepare a reviewed, non-destructive reconciliation plan.
5. Run `npm run db:status` again and inspect the actual catalog.
6. Compare customer and financial before/after counts, identifiers and financial aggregates.
7. Complete database-level customer/branch isolation design before production deployment.
8. Add explicit finance ledger/allocation architecture only after the accounting contract is approved.
9. Complete full runtime, integration and browser verification.

## 11. Phase status

**Source-level Phase 3 reconciliation: IMPLEMENTED.**  
**Live database migration: BLOCKED / NOT EXECUTED.**  
**Production database acceptance: NOT APPROVED.**  
**Phase 1: remains BLOCKED / unaccepted.**  
**Phase 4: not started.**
