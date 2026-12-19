# 18 — Database change report: migration 0008

File: `database/migrations/0008_public_website_content.sql`. Rollback: `database/rollback/0008_public_website_content.rollback.sql`.

## Why
1. Detail pages need administrator-managed copy. `services` only had a one-line description; the alternative was hard-coding content in the frontend, which the prompt forbids.
2. An administrator must decide whether rates appear publicly. No such control existed.

## What it does (additive only)
- `services.public_content jsonb NOT NULL DEFAULT '{}'` with CHECK `services_public_content_shape_chk` (must be an object, ≤ 24,000 bytes).
- `services.public_price_visible boolean NOT NULL DEFAULT false`.
- `CREATE OR REPLACE VIEW public_service_catalogue`: same filter, same leading columns, four appended columns (`category_code`, `category_name`, `public_content`, `public_price_visible`).
- No row updated, deleted or rewritten. Migrations 0001–0007 unchanged (`verify:phase8` checks the 0007 checksum). Existing RLS policies on `services` cover the new columns.

## Rollback
Run as `mgt_migrator`. Restores both views to their 0002 definitions with the original grant, keeps the columns (so entered content is not destroyed) and removes the ledger row.

## Where it has been applied
| Database | Applied? |
|---|---|
| Disposable PG17 test database (fresh volume, disposable marker) | Yes, with 0001–0007, via `npm run db:migrate` |
| Jimmy's persistent `mgt_drop_dash` (volume `mgt_drop_dash_postgres_data`) | **No.** Needs his go-ahead after a backup. 0007 must be applied first (it is also not applied there yet), and the new API must be deployed together with 0007/0008. |
