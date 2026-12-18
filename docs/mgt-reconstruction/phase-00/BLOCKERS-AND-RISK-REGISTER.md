# Blockers and Risk Register

| Risk/blocker | Status | Treatment |
|---|---|---|
| Docker unavailable | BLOCKED | Compose config created; local DB not started |
| `psql` unavailable | BLOCKED | No live SQL inspection or DB verification |
| DB migration execution | BLOCKED | Requires local PostgreSQL runtime |
| Dependency install/build | BLOCKED | `npm install --no-audit --no-fund` could not resolve registry host (`EAI_AGAIN`); build cannot run without dependencies |
| Final service workflows not designed | DEFERRED | Phase 1/2 scope |
| Authentication/RBAC not implemented | DEFERRED | Dedicated security and identity phase |
| Cloud integrations absent | INTENTIONAL | No MGT cloud project yet |
| Donor UI components not imported | INTENTIONAL | Avoid donor styling/dependency coupling |
