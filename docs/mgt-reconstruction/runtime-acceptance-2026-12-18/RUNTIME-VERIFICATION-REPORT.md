# Runtime Verification Report — 2026-12-18

**Result: installs, builds, migrates and runs end to end on a fresh, throwaway PostgreSQL 17 database, after 3 small fixes.**
No real MGT database, volume, credentials or customer data was used or touched.

## Environment
- Node 22.23, npm 10.9; `npm install` clean (87 packages, 0 vulnerabilities). No lockfile was in the pack; one is now generated.
- PostgreSQL 17.12 on a fresh cluster. Roles were created by the project's own `database/bootstrap` scripts (`mgt_bootstrap`, `mgt_migrator`, `mgt_app`). 127.0.0.1:55432 was forwarded to server port 5432, the same layout Docker uses.
- Throwaway passwords were generated at random and the admin/staff accounts are test-only.

## Fixes made (see changes.patch)
1. **Migration runner always refused to connect** (`scripts/migrate.mjs`). `inet_server_addr()::text` returns `x.x.x.x/32`, so the private-address check always failed, in Docker too. Changed it to `host(inet_server_addr())`. The API and bootstrap-admin checks were not affected.
2. **Migration 0002 could not apply on any database.** The `service_readiness_checks` seed `INSERT` came before that table's `CREATE TABLE`. The seed block was moved to directly after the table. Nothing else changed. NOTE: this changes the 0002 checksum, so `verify:phase4`'s "unchanged migrations" check now fails by design. 0002 could never have been applied in its old form, so no live ledger can hold the old checksum.
3. **Production build failed on 6 TypeScript errors.** Five were type declarations in `AdminOperationsPortal.tsx` missing fields that the API really returns (`service_id`, `email`, `code`, `work_complete`, nullable `scheduled_start/end`). One was an `unknown` rendered as a ReactNode in `CustomerPortal.tsx`. These were type-only fixes.
4. **Mobile layout:** at 390px the Bookings, Dispatch and Finance tabs widened the whole page to 922px, because grid children lacked `min-width:0`. Added a one-line CSS rule (`styles.css`), so tables now scroll inside their frame.

## Results
| Check | Result |
|---|---|
| `npm run build` (tsc strict + Vite) | PASS (bundle 666 kB, warning only) |
| Unit tests | 16/16 |
| Migrations 0001–0006 on fresh PG17 | PASS (after fix 1, 2) |
| bootstrap:admin, API start, identity guard | PASS |
| verify: foundation 20/20, db-target 20, phase2, phase3 18/18, phase6 22/22, admin-operations 29/29 | PASS |
| verify: isolation 5/9, phase5 13/14 | Fail only because the pack has no `.git` history (checks call git) |
| verify: phase4 31/32 | Expected fail from fix 2 |

## End-to-end API flow (all passed)
Admin: branch → service availability → readiness checks → implementation verified → price book + rule → publish → capacity slot.
Customer: register → see slots → price preview (KES 750 for 5 kg) → book. Admin confirm → service order + laundry job + 2 fulfilment legs + notification.
Ops: assign operator → accept → laundry intake → inspection → sorting → washing → drying → quality_check → supervisor quality pass → packaging → ready → released → closed. Order status → completed after both legs: schedule → assign driver → en_route → arrived → completed.
Finance: invoice → mock payment → HMAC-signed callback → invoice paid. Reports and finance totals are correct (KES 750 collected, 0 outstanding). CSV export audit was recorded.

Guards confirmed: skipped job transitions (409), manual `assigned` (409), past schedule (400), failure without reason (400), operator touching an unassigned job (403), operator recording quality (403), forged payment callback (401), report range over 366 days (400), customer on admin API (403).
**Branch isolation**: a second-branch manager saw no other-branch bookings, queue or legs, and got 403 moving another branch's job.

## Findings to decide on (not changed)
- **Readiness order trap:** readiness becomes `ready` only if implementation was already `verified` when the last check was passed. Verifying implementation last leaves the service stuck at `incomplete` until a check is re-saved.
- **Job and order statuses are separate:** the laundry job can be `ready` while the service order (and what the customer sees) stays `accepted` until staff also advance the order through scheduled → in_progress → quality_check → ready.
- **Branch drop-off/pickup legs need a "driver"** assigned and an `en_route` step, and must be scheduled in the future. A walk-in customer handover can't be recorded as it happens. Drop-off legs are also not required before processing starts.
- **No staff onboarding API/UI:** test staff had to be inserted with SQL. This is already listed as a gap.
- **Public slots endpoint** uses the `mode` query parameter, while booking bodies use `fulfilment_mode`. This is consistent in the UI but easy to trip over.

## Not covered
Real MGT volume/data, backup/restore, cleaning flow end to end, collection/delivery with zones, refunds, support tickets, and full visual QA. Screenshots were taken only at 390 and 1440 widths.
