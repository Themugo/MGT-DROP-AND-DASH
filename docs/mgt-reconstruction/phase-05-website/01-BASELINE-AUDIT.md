# 01 — Baseline audit and reconciliation

## Source used
- Archive: `MGT-DROP-AND-DASH-PHASE-08-SECURITY-EXECUTION-2026-12-18.zip` from project files `drop-and-dash/phase-08/`.
- SHA-256 `de989f852e425117be0bc14551fcbc831403b6743f4804c897f0d66e19319f83`, matching the Phase 8 delivery note. `unzip -t` reported no errors.
- Extracted into a new, empty directory. No existing working directory was overwritten. The older Phase 4 archive was **not** used.
- Git: branch `main`, HEAD `ccb964d`, 10 commits from the reconstructed baseline `7ade744`, clean tree, no tags.

## Baseline verifier results (before any change)
See `evidence/baseline-verifiers.txt`.

| Verifier | Result |
|---|---|
| verify:isolation | 9/9 |
| verify:foundation | 20/20 |
| verify:phase2 | pass |
| verify:phase3 | 18/18 |
| verify:phase4 | 31/32 (pre-existing: needs commit `b945af84` from history missing from the pack) |
| verify:phase5 | 13/14 (pre-existing: needs commit `24ee34ee` from history missing from the pack) |
| verify:phase6 | 22/22 |
| verify:admin-operations | 29/29 |
| verify:phase8 | 25/25 |
| npm test | 16/16 |
| npm run build | OK |

The two pre-existing failures were already documented in `../security-permissions/security-test-results.md`. They are unchanged by this phase.

## What existed before this phase
- A single-file public website (`src/PublicWebsite.tsx`) with service list, pricing explanation, and routes `/services/<code-slug>`. Booking and quote forms were inside `App.tsx`.
- Public data: `GET /api/public/services` (from the `public_service_catalogue` view), `/api/public/branches`, `/api/public/zones`, `/api/public/capacity-slots`.
- Customer APIs: pricing preview, bookings (idempotent), quotes, addresses.
- Phase 8 RLS (migration 0007) with anonymous/customer/staff context.

## Reconciliation decisions
- No second booking or pricing engine: the website calls the existing customer APIs.
- The catalogue stays backend-driven through `public_service_catalogue`.
- Two gaps needed a database change (public copy and price visibility). See report 18.
- The persistent database (`mgt_drop_dash_postgres_data`) was not touched.
