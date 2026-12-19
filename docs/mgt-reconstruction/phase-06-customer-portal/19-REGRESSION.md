# 19 — Regression testing report

Status: **IMPLEMENTED — RUNTIME VERIFICATION PENDING** (see [22-FINAL-ACCEPTANCE.md](22-FINAL-ACCEPTANCE.md)). Date: 2026-12-19 (Africa/Nairobi). Branch `main`, start `626ec06`.

Final run after the last code change (logs in `evidence/logs/`):

| Suite | Result | Note |
|---|---|---|
| verify:isolation | 9/9 | |
| verify:foundation | 20/20 | |
| verify:db-target | 20 assertions pass | |
| verify:phase2 | pass | |
| verify:phase3 | 18/18 | |
| verify:phase4 | 31/32 | 1 failure **pre-existing** since Phase 8: compares migrations with commits missing from the reconstructed history |
| verify:phase5 | 13/14 | same pre-existing history check |
| verify:phase6 | 31/31 | |
| verify:admin-operations | 29/29 | |
| verify:phase8 | 25/25 | |
| verify:phase5-website | 17/17 | |
| npm test (unit) | 27/27 | |
| npm run build (tsc + vite) | pass | |
| Phase 8 security integration | 123/123 | |
| Phase 8 browser | 5/5 | |
| Phase 5 website API | 27/27 | |
| Phase 5 website browser | 20/20 | |
| Phase 6 API/security | 67/67 | |
| Phase 6 browser | 26/26 | |

The admin dashboard, staff operations, service activation, pricing, booking, quotation and fulfilment paths are covered by the
Phase 4/5/8 suites above and by the Phase 6 fixtures, which drive staff confirmation, job transitions, invoicing, refunds and support replies through the real API.

During the final regression the sandbox restarted and stopped Docker; the disposable container was restarted (same volume, marker intact) and every DB-backed suite was re-run from the start. The registration rate limit (20/hour/IP) was reached after repeated browser runs and the API was restarted to clear its in-memory counter; both are test-environment effects, not product defects.
