# MGT Drop & Dash Laundry

Independent local-first application foundation for MGT Drop & Dash Laundry.

## Project boundary

This repository is a new MGT project. The previous Topline Flooring application was used only as a donor/reference archive for technology and generic patterns. No donor source tree, database schema, migrations, environment files, secrets, production records, Supabase configuration, deployment configuration, or Git history is included here.

## Stack

- React 18 + TypeScript
- Vite 6
- Node.js 22+ / npm 10+
- PostgreSQL 17 local development target
- Dedicated MGT migration ledger and fail-closed migration runner

## Local setup

```bash
npm install
cp .env.example .env
```

Set three different strong local passwords in `.env`:

- `MGT_DB_BOOTSTRAP_PASSWORD` — PostgreSQL image bootstrap superuser; provisioning only.
- `MGT_DB_MIGRATION_PASSWORD` — restricted `mgt_migrator` role; migrations only.
- `MGT_DB_RUNTIME_PASSWORD` — restricted `mgt_app` role; reserved for application runtime access.

Update `DATABASE_URL` to use the migration password. URL-encode reserved characters in the URL password. Keep `.env` private; it is ignored by Git.

Start the dedicated PostgreSQL 17 service:

```bash
docker compose up -d db
docker compose ps
```

The database is published only on `127.0.0.1:55432` and persists in the dedicated `mgt_drop_dash_postgres_data` volume. The official image bootstrap account is `mgt_bootstrap`; it is not the application account. The initialization scripts create `mgt_migrator` and `mgt_app`, then transfer database ownership to the migration role.

Run the MGT foundation migration and inspect its status:

```bash
npm run db:migrate
npm run db:status
```

The migration scripts load `.env` through Node's `--env-file-if-exists` option. They fail closed unless the connection URL is exactly `127.0.0.1:55432/mgt_drop_dash`, uses `mgt_migrator`, and the connected server reports PostgreSQL 17 with a private/loopback server address and the expected internal PostgreSQL port (5432). Docker port publishing means the PostgreSQL process sees its container interface and port 5432; it does not see the host-side loopback address and port 55432.

**Existing-volume warning:** PostgreSQL initialization scripts run only when the data directory is first initialized. If a prior MGT volume already exists, do not delete it or run `docker compose down -v`. Stop and perform a reviewed, non-destructive role migration against the verified MGT database before using the new migration runner. The role bootstrap script is for a fresh empty MGT volume.

## Verification

```bash
npm run verify:isolation
npm run verify:foundation
npm run verify:db-target
npm run verify:phase2
npm run verify:phase2c
npm run build
npm run dev
```

The Vite development server binds to `127.0.0.1:4173`; the API binds to `127.0.0.1:4179`. Run `npm run dev:api` in one terminal and `npm run dev` in another. Vite proxies `/api` to the API server. The API requires `MGT_RUNTIME_DATABASE_URL` to use the restricted `mgt_app` account at the exact MGT database endpoint; it refuses to start otherwise.

## Current scope

Phase 1 runtime, live-database, dependency/build and browser verification remains blocked and has not been accepted. By explicit project-owner direction, Phase 2 source implementation may proceed while host checks are deferred. Phase 2 now includes the additive PostgreSQL business-domain migration, authenticated Node API, password-hashed customer/staff identity, server-side permission checks, persistent administrator service/readiness/branch/zone/pricing APIs, customer profile/address/booking/quote request APIs, booking-to-order conversion, typed laundry/cleaning job creation, fulfilment legs, operational queues and an API-connected React workspace. These are source implementations only until dependencies are installed, migrations are applied to the verified local MGT database, and end-to-end tests are executed. Do not treat Phase 1 as accepted or this source checkpoint as production-ready.

## Database safety

- `mgt_bootstrap`: PostgreSQL initialization/admin identity; never used by the app.
- `mgt_migrator`: database owner and restricted DDL identity for controlled migrations.
- `mgt_app`: non-superuser runtime identity; no database/schema creation privileges.
- The migration runner accepts only the dedicated MGT database and migration role. Do not relax these checks to connect a production or unrelated database.

See `docs/mgt-reconstruction/phase-00/` for the original foundation decisions, `docs/mgt-reconstruction/phase-01/` for audit and remediation evidence, and `docs/mgt-reconstruction/phase-02/` for the business domain, proposed schema and design preview.

### Existing-volume role transition

If the existing MGT volume was initialized under the previous configuration (where `mgt_app` was the bootstrap superuser), the fresh-volume init scripts will not execute again. Do not remove the volume or run `docker compose down -v`. First back up the MGT database using a verified, authorized local connection. Then export the three new, distinct password variables and the old `mgt_app` password into your local shell (do not commit or paste them into source files):

```bash
export MGT_DB_BOOTSTRAP_PASSWORD='your-new-bootstrap-password'
export MGT_DB_MIGRATION_PASSWORD='your-new-migration-password'
export MGT_DB_RUNTIME_PASSWORD='your-new-runtime-password'
export LEGACY_MGT_APP_PASSWORD='your-existing-mgt_app-password'
PGPASSWORD="$LEGACY_MGT_APP_PASSWORD" psql -h 127.0.0.1 -p 55432 -U mgt_app -d mgt_drop_dash -v ON_ERROR_STOP=1 -f database/maintenance/001-transition-existing-volume-roles.sql
PGPASSWORD="$MGT_DB_BOOTSTRAP_PASSWORD" psql -h 127.0.0.1 -p 55432 -U mgt_bootstrap -d mgt_drop_dash -v ON_ERROR_STOP=1 -f database/maintenance/002-verify-mgt-role-privileges.sql
```

The transition refuses to proceed if unexpected schemas, relations or routines are present. If it refuses, inspect the live catalog and plan a reviewed ownership transition rather than bypassing the guard. Reconnect using `mgt_migrator` and verify role attributes, grants, table ownership and migration ledger before using the new migration runner. This transition script is source-prepared but has not been run or live-tested in the current environment.


## Authenticated API and initial administrator

Apply migrations only after verifying the existing MGT database and migration ledger. The API uses a separate runtime URL (`MGT_RUNTIME_DATABASE_URL`) authenticated as `mgt_app`; it never falls back to `DATABASE_URL` or `mgt_migrator`.

After migration, create the first Super Administrator exactly once from a local shell with the initial administrator variables set in that shell (do not save or commit the password):

```bash
# Set MGT_RUNTIME_DATABASE_URL, MGT_INITIAL_ADMIN_EMAIL,
# MGT_INITIAL_ADMIN_PASSWORD (12+ chars), and MGT_INITIAL_ADMIN_NAME
npm run bootstrap:admin
```

The bootstrap refuses to run against any other host, port, database, PostgreSQL major version or database role, and refuses to create a second Super Administrator. Remove the bootstrap variables from the shell after use.

The API currently implements registration/login/logout/session lookup, customer profile and address management, public catalogue, booking/quote requests and decisions, administrator service/readiness/publication, branch/zone/service coverage and price-book/rule configuration, booking confirmation into typed laundry/cleaning jobs, fulfilment-leg creation, and role-gated operational status queues. Password recovery delivery, email verification delivery, payment-provider callbacks, outbound SMS/email/WhatsApp delivery, full detailed laundry item/batch controls, full cleaning checklist/recurrence/contract interfaces, driver routing/proof capture, and finance settlement/refund workflows remain incomplete and are explicitly not production-certified.

## Phase 5 — public website

The public experience now has a service-business homepage, published laundry/cleaning catalogue, service-code detail routes, pricing guidance, how-it-works and contact pages. The catalogue is sourced only from the existing public-safe database view; no duplicate service list, price calculator, cart or booking engine is introduced. Customer booking and quotation actions continue through the existing authenticated portal and APIs. See `docs/mgt-reconstruction/phase-05/` for implementation and verification evidence. Build, browser and live DB verification remain blocked until the Phase 4 runtime dependencies are available.
