# 15 — Database migration 0009

Status: **IMPLEMENTED — RUNTIME VERIFICATION PENDING** (see [22-FINAL-ACCEPTANCE.md](22-FINAL-ACCEPTANCE.md)). Date: 2026-12-19 (Africa/Nairobi). Branch `main`, start `626ec06`.

File: `database/migrations/0009_customer_portal_completion.sql`; reverse: `database/rollback/0009_customer_portal_completion.rollback.sql`.
Additive only; migrations 0001–0008 are unchanged; applied by `scripts/migrate.mjs` as `mgt_migrator` in one transaction.

| Object | Change |
|---|---|
| `service_progress_events` (new) | Append-only stage history; triggers `zz_laundry_jobs_progress`, `zz_cleaning_jobs_progress`, `zz_fulfilment_legs_progress` call `mgt_record_service_progress()`; one backfill row per existing job/leg (`is_backfill=true`); RLS: system, own customer (via order), staff by branch, writer insert. |
| `complaints` | + `request_kind`, `requested_resolution`, `booking_id` (composite FK to the order and customer), length check (NOT VALID, so old rows are untouched), `complaints_status_guard` trigger. Customer policies: read own, raise open complaint on own order. |
| `complaint_events` (new) | Append-only history with customer-visible note; RLS for owner, staff, system. |
| `rework_tasks` | Customer may read own. |
| `customer_reviews` | Customer may read own and insert for a completed own order; comment length check. |
| `support_tickets` | + `request_type`, `requested_resolution`, `complaint_id` (unique); category list widened; one open closure request per customer (unique partial index). |
| `customer_addresses` | + `archived_at` (default address cannot be archived), active-address index. |
| `customers` | + `billing_details` jsonb (object, size-limited). |
| Column allow-list triggers | Recreated to also allow customers: business_name, billing_details; archived_at; bookings.customer_notes and address_id. |
| Privileges | `REVOKE EXECUTE` on the two new trigger functions from PUBLIC and `mgt_app` (required by the Phase 8 "no routine executable by PUBLIC" check). |

## Execution on the disposable database
Docker `postgres:17-alpine` (from mirror.gcr.io), container `mgt-p6-disposable-pg`, a **fresh** volume `mgt_p6_disposable_pgdata`,
127.0.0.1:55432, marker `disposable_security_test_target='true'`. Sequence: 0001–0008 applied; 0009 applied; rollback script run;
0009 re-applied; security suite 123/123 after each. Ledger: 9 rows in `schema_migrations`.

## Not applied to Jimmy's persistent database
There is no live MGT database yet, and 0007, 0008 and 0009 have never been applied to the persistent volume
`mgt_drop_dash_postgres_data`. They must be applied together, after a verified backup, with the matching API (blocker B1).
