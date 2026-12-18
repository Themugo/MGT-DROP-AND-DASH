# MGT Phase 1 Issues and Risk Register

| ID | Severity | Finding | Status | Required action |
|---|---|---|---|---|
| P1-001 | BLOCKER | Docker unavailable | BLOCKED | Provide local Docker/PostgreSQL |
| P1-002 | BLOCKER | No PostgreSQL binaries/live DB | BLOCKED | Start and verify MGT local DB |
| P1-003 | BLOCKER | npm registry DNS error and empty cache | BLOCKED | Restore registry access |
| P1-004 | HIGH | Build/typecheck/browser not executed | BLOCKED | Run after install |
| P1-005 | HIGH | Original `mgt_app` bootstrap/runtime role conflation | REMEDIATED IN SOURCE; LIVE VERIFY BLOCKED | Execute fresh-volume bootstrap or existing-volume transition and verify grants |
| P1-006 | HIGH | Original runner did not enforce exact port/server identity | REMEDIATED IN SOURCE; LIVE VERIFY BLOCKED | Execute live identity checks against MGT PostgreSQL |
| P1-007 | MEDIUM | Original database scripts did not load `.env` | REMEDIATED IN SOURCE | Verify on host with npm dependencies installed |
| P1-008 | BLOCKER | No package lockfile or installed dependencies | BLOCKED | Restore registry DNS/network, generate lockfile and run npm ci |
| P1-009 | MEDIUM | No lint/test framework | OPEN | Add quality gates in foundation hardening |
| P1-010 | MEDIUM | No auth/RBAC/audit implementation | DEFERRED | Design in security phase |
| P1-011 | MEDIUM | No laundry/cleaning modules | EXPECTED | Design after architecture approval |
| P1-012 | LOW | Extracted Git ownership mismatch | ENVIRONMENT | Process-scoped safe.directory override |
| P1-013 | LOW | Foundation screen is placeholder | EXPECTED | Redesign in UI phase |

**Phase decision: BLOCKED / NOT COMPLETE.**

## Remediation execution update — 2026-12-12

- **Resolved in source:** migration runner previously accepted multiple hosts and did not enforce port or server major version; now restricted to the exact MGT host endpoint, database, migration role, environment identity and PostgreSQL 17. Server-side Docker address/port semantics are explicitly handled.
- **Resolved in source:** the Compose bootstrap user was also the configured runtime user; separate bootstrap, migration and runtime roles are now provisioned for a fresh volume.
- **Resolved in source:** database npm scripts did not load `.env`; scripts now use Node `--env-file-if-exists=.env`.
- **Still blocked:** Docker/PostgreSQL runtime is absent; npm registry DNS fails and offline package metadata is unavailable; no lockfile, npm install, TypeScript/Vite build, live catalog verification, persistence test or browser runtime test has been completed.
- **Operational caution:** PostgreSQL init scripts only execute on an empty data directory. Existing volumes must be preserved and migrated non-destructively; never use `docker compose down -v` as a remediation shortcut.
