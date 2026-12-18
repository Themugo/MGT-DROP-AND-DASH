# MGT Environment, Integration and Infrastructure Report

## Observed execution environment
| Tool | Result |
|---|---|
| Node.js | `v22.16.0` |
| npm | `10.9.2` |
| Git / Chromium | Available |
| Docker | Not installed |
| `psql` / `postgres` / `pg_ctl` / `initdb` | Not installed |
| `.env` / `node_modules` / lockfile | Absent |

## Configured MGT endpoints
- Vite dev: `127.0.0.1:4173`.
- Vite preview: `127.0.0.1:4174`.
- PostgreSQL target: `127.0.0.1:55432`.
- Database: `mgt_drop_dash`; migration role: `mgt_migrator`; runtime role: `mgt_app`; bootstrap role: `mgt_bootstrap`.
- Compose service: `db`; volume: `mgt_drop_dash_postgres_data`.

`.env.example` contains MGT-local placeholders only. No Supabase, payment, email, SMS, WhatsApp, cloud storage, analytics or deployment integration is configured. No external database was contacted.

Docker absence blocks database startup. npm registry DNS failure and absent cache block dependency installation, build and browser runtime.

## Remediation execution update — 2026-12-12

Observed in the execution environment: Node.js `v22.16.0`, npm `10.9.2`; Docker, Docker Compose, `psql`, `postgres`, `pg_ctl` and `initdb` are unavailable. The configured npm registry is `https://registry.npmjs.org/`, but DNS lookup fails (`getent hosts registry.npmjs.org` returned no address; `curl` reported host resolution failure). Offline lockfile generation fails with `ENOTCACHED`. These prevent Docker startup, PostgreSQL runtime verification, dependency installation and lockfile generation.

The Compose configuration now uses `mgt_bootstrap` for first-time provisioning and passes separate migration/runtime credentials to the init process. The published port remains bound to `127.0.0.1:55432`. A fresh volume is required for the initialization scripts; an existing volume must not be destroyed or silently reinitialized. A separate non-destructive SQL transition is provided for the existing MGT volume case, but it remains unexecuted.
