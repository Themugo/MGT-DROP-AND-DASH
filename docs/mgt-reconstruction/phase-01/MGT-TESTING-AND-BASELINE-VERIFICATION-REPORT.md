# MGT Testing and Baseline Verification Report

## Executed checks
| Check | Command/method | Result |
|---|---|---|
| Isolation | `node scripts/verify-isolation.mjs` with process-scoped safe.directory | PASS 9/9 |
| Foundation | `node scripts/verify-foundation.mjs` | PASS 20/20 |
| JavaScript syntax | `node --check` on each of 3 `.mjs` scripts | PASS 5/5 |
| package/TS config parse | Node JSON parse | PASS |
| format utilities | Node type-stripping smoke test | PASS |
| donor archive hashes | SHA-256 | MATCH |

## Blocked or not run
| Check | Result | Evidence |
|---|---|---|
| npm offline install | BLOCKED | `ENOTCACHED` |
| npm online install | BLOCKED | `EAI_AGAIN` resolving registry.npmjs.org |
| TypeScript check | FAILED due to missing React/Vite modules and JSX type declarations | dependencies unavailable |
| Vite production build | NOT REACHED | `npm run build` stopped at TypeScript step |
| Lint | NOT CONFIGURED | no script/config |
| Unit/integration tests | NOT CONFIGURED | no test runner/test files |
| DB status command | FAILED before connection | `pg` package missing; runner cannot load |
| Docker/PostgreSQL startup | NOT RUN | Docker/server/client absent |
| DB connection/migrations/catalog | NOT RUN | no live database |
| Browser runtime | NOT RUN | no built app/dev server |

The global TypeScript compiler was available, so `tsc -b --pretty false` was executed and failed because `react`, `react-dom/client`, `react/jsx-runtime`, `vite` and `@vitejs/plugin-react` could not be resolved. The Vite bundler was not reached. `npm run db:status` was attempted and failed at module loading because `pg` is not installed; it did not connect to any database. The source checks do not certify runtime behavior, SQL execution or production readiness.

## Remediation execution update — 2026-12-12

**PASS:** `node --check` for the MGT JavaScript verification/migration scripts; `sh -n` for the PostgreSQL role bootstrap script; `node scripts/verify-migration-target.mjs` (20 assertions); `git diff --check`; package and audit-manifest JSON parsing; Docker Compose YAML parsing; `node scripts/verify-isolation.mjs` (9/9); and `node scripts/verify-foundation.mjs` (20/20). Node/npm versions were observed as 22.16.0 / 10.9.2.

**BLOCKED:** Docker/Compose and PostgreSQL executables are unavailable. npm registry DNS resolution fails; offline npm metadata is not cached. Therefore no package lockfile could be generated, `npm ci` could not be run, TypeScript/Vite production build could not be completed, and live database/browser verification remains outstanding.
