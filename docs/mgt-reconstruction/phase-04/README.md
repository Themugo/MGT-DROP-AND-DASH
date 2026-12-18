# MGT Phase 4 — Backend Reconstruction

Phase 4 extends the existing Phase 2C/Phase 3 backend without creating parallel booking, order, finance or notification domains.

Read in this order:

1. `PHASE-04-BACKEND-AUDIT.md`
2. `PHASE-04-IMPLEMENTATION-REPORT.md`
3. `PHASE-04-API-CONTRACT-REGISTER.md`
4. Booking/pricing, scheduling/assignment and lifecycle registers
5. Payment and notification registers
6. Security/test report
7. Execution results

New migration: `database/migrations/0005_phase4_operational_contracts.sql`.

Run source verification with:

```bash
npm test
npm run verify:phase4
npm run verify:isolation
npm run verify:foundation
npm run verify:db-target
npm run verify:phase2c
npm run verify:phase3
```

Before using this phase against a database, use the authorized MGT PostgreSQL 17 target only, verify server/database/roles/migration ledger, take and verify a backup, then apply migrations using the existing migration runner. Do not reset volumes or database contents.

Current status: **PARTIALLY IMPLEMENTED — BLOCKED**. Source-level work is complete for the implemented contracts; live database, build/browser and external integration verification is outstanding.
