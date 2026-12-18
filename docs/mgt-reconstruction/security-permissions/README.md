# MGT Drop & Dash: Phase 8 security and permissions

**Classification: IMPLEMENTED — RUNTIME VERIFICATION BLOCKED** (see `final-phase-acceptance.md`).

Phase 8 hardened the existing MGT application. Nothing was rebuilt or replaced. The phase added:
- database-enforced customer and branch isolation, through PostgreSQL row-level security driven by a request-scoped identity;
- least-privilege grants and routine lockdown;
- financial integrity and refund maker-checker controls;
- session hardening and security audit logging;
- a permission-aware frontend;
- automated adversarial, browser, migration and backup/restore verification.

Everything was tested on a disposable PostgreSQL 17 target. The persistent database has not been migrated yet.

## Documents

| Document | Contents |
|---|---|
| [security-baseline-audit.md](security-baseline-audit.md) | The measured pre-Phase-8 posture and 24 classified findings, with corrections and evidence |
| [customer-isolation-report.md](customer-isolation-report.md) | Ownership model, API and RLS layers, IDOR results |
| [rbac-permission-matrix.md](rbac-permission-matrix.md) | Role → permission matrix (canonical catalogue) and action → authority |
| [branch-isolation-report.md](branch-isolation-report.md) | Branch ceiling model and Branch A vs B results |
| [financial-security-report.md](financial-security-report.md) | Invoices, payments, callbacks, refunds and maker-checker |
| [rls-policy-inventory.md](rls-policy-inventory.md) | Identity context and the generated table-by-table policy inventory |
| [rpc-function-security.md](rpc-function-security.md) | Routine privileges, `search_path`, SECURITY DEFINER review |
| [audit-logging-report.md](audit-logging-report.md) | Audit shape, writers, protection |
| [api-security-register.md](api-security-register.md) | All 83 routes with their identity and permission requirements |
| [frontend-security-report.md](frontend-security-report.md) | Client changes and browser test results |
| [security-test-results.md](security-test-results.md) | Every test run with its numbers |
| [migration-report.md](migration-report.md) | 0007 contents, lifecycle checks, backup/restore, persistent-target procedure |
| [runtime-verification-report.md](runtime-verification-report.md) | What ran where, and what is blocked |
| [outstanding-security-risks.md](outstanding-security-risks.md) | Open risks with severity and next steps |
| [final-phase-acceptance.md](final-phase-acceptance.md) | Implemented vs tested vs production-accepted |
| [evidence/](evidence/) | Raw inventories, test outputs, migration postures, backup hashes, browser screenshots |

## Key files

- `database/migrations/0007_phase8_security_controls.sql` and `database/rollback/0007_phase8_security_controls.rollback.sql`
- `server/index.mjs`: `withRequestContext`, `applyContext`, `asSystem`, `securityAudit`, `getActor`
- `src/lib/http.ts`: shared client and session-expiry event
- `tests/security/phase8-security.integration.mjs`: `npm run test:security` (disposable targets only)
- `tests/security/phase8-browser.e2e.mjs`: needs Chrome and playwright-core (not a project dependency)
- `scripts/verify-phase8-security.mjs`: `npm run verify:phase8`
- `scripts/security-db-inventory.mjs`: `npm run security:inventory`

## Configuration added

| Variable | Default | Purpose |
|---|---|---|
| `MGT_SESSION_IDLE_MINUTES` | 720 | Idle timeout for sessions |

`.env.example` now documents it. No other configuration changed, and no secrets are in the repository.
