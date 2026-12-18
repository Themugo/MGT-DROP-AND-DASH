# MGT Phase 2 — Business Domain and Operational Implementation

**Current status:** Domain schema and first authenticated application/API implementation prepared at source level. Live PostgreSQL execution, production build, browser QA and full workflow certification remain blocked.

## Owner-approved requirements

- Launch with both residential and office/commercial cleaning.
- Build laundry collection/delivery and branch drop-off.
- Build service capabilities ahead of public rollout.
- Let authorised administrators activate/deactivate public service tabs through persistent configuration without code edits or redeployment.

## Files

- `PHASE-02-BUSINESS-DOMAIN-RECONSTRUCTION.md` — business-domain requirements and workflows.
- `PHASE-02-DECISION-REGISTER.md` — approved decisions and unresolved commercial/operational questions.
- `PHASE-02-TECHNICAL-DOMAIN-AND-DATABASE-DESIGN.md` — bounded contexts, database design, rollout enforcement and outstanding implementation work.
- `PHASE-02-STATE-TRANSITION-MATRIX.md` — booking, order, laundry, cleaning and fulfilment state transitions.
- `PHASE-02-DOMAIN-RELATIONSHIP-DIAGRAM.md` — proposed domain entity relationships.
- `PHASE-02-API-CONTRACT-DRAFT.md` — API contract baseline; update alongside implementation.
- `PHASE-02-ROLE-PERMISSION-MATRIX.csv` — staff and customer permission mapping.
- `PHASE-02-EXECUTION-REPORT-2026-12-12.md` — Phase 2 source-level domain execution.
- `PHASE-2C-BACKEND-EXECUTION-REPORT-2026-12-12.md` — authenticated API/application source implementation and exact blockers.
- `PHASE-02-SERVICE-CATALOGUE-DRAFT.csv` — 15 canonical service definitions.
- `PHASE-02-SERVICE-ROLLOUT-AND-READINESS-MATRIX.csv` — 15 services and their unpublished/readiness gates.

## Source implementation artifacts

- `../../../database/migrations/0002_service_business_domain.sql` — additive PostgreSQL 17 business-domain migration; not applied.
- `../../../database/migrations/0003_authenticated_identity.sql` — additive authentication/session/idempotency schema; not applied.
- `../../../server/index.mjs` — Node HTTP API using PostgreSQL runtime identity `mgt_app`.
- `../../../scripts/bootstrap-admin.mjs` — one-time, target-guarded initial Super Administrator bootstrap.
- `../../../src/App.tsx` and `../../../src/styles.css` — API-connected customer/admin/staff workspace.
- `../../../scripts/verify-phase2-domain.mjs` — source-level assertions only; not a PostgreSQL runtime or security certification.

## Explicit boundaries

- Phase 1 remains blocked/deferred and has not been accepted.
- Do not apply migrations until the authorised local PostgreSQL 17 environment is available and verified against the existing migration ledger and data.
- No live customer, branch, zone, price, tax, staff or payment data has been seeded.
- The API refuses to start unless the runtime URL is exactly `mgt_app@127.0.0.1:55432/mgt_drop_dash` and the connected server is PostgreSQL 17 on the expected container port.
- No external payment, SMS, email or WhatsApp provider is connected.
- Password reset/email verification delivery, provider integrations, detailed operational sub-workflows and browser/security certification remain incomplete.
- This source checkpoint is not approved for public production deployment.
