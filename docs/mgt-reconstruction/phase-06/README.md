# MGT Phase 6 — Customer Portal

**Scope:** Customer booking management, tracking, account management, payment history, notifications and support.

**Starting checkpoint:** `61661c2f0ca544b86b79a176f1c329ae466cf234` (`main`).

**Implementation approach:** Extend the Phase 4 customer APIs and canonical database records; add only customer support conversation tables and notification read state. Preserve migrations 0001–0005 and all prior commits.

## Result

Source-level Phase 6 implementation is complete in this working checkpoint. The portal provides customer dashboard, bookings, tracking, quotations, addresses, invoice/payment/refund history, notification centre, account preferences/password changes and customer support. A staff support inbox is integrated into existing administration/operations workspaces.

**Acceptance:** IMPLEMENTED — CRITICAL RUNTIME VERIFICATION BLOCKED.

## Verification summary

- Phase 6 source verifier: 22/22.
- Node unit tests: 10/10 (3 new customer-portal tests and 7 existing pricing tests).
- Phase 4 verifier: 32/32.
- Phase 5 verifier: 14/14.
- Phase 3 verifier: 18/18.
- Foundation verifier: 20/20.
- Isolation verifier: 9/9.
- Database target guard: 20 assertions.
- TypeScript/JSX transpilation syntax checks: passed for all five TSX files.
- Node syntax checks and `git diff --check`: passed.

## Runtime limitations

The execution environment has no Docker executable/daemon, PostgreSQL client/server, installed React/Vite/pg dependencies, or npm registry DNS. `npm install` failed with `EAI_AGAIN` resolving `registry.npmjs.org`. Migration 0006 was not applied. No API, live database, browser or end-to-end workflow was executed. No database was connected or modified.

## Documents

See the accompanying baseline, architecture, account/security, booking, tracking, quotation, finance, notification, support, database, API, security, responsive, test, implementation, execution, issue and acceptance reports.
