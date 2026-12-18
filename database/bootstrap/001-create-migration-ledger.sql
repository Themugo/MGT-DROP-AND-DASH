-- The role bootstrap script runs first. Create the migration ledger as the
-- restricted migration owner, not as the PostgreSQL bootstrap superuser.
SET ROLE mgt_migrator;

CREATE TABLE IF NOT EXISTS public.schema_migrations (
  version text PRIMARY KEY,
  checksum_sha256 char(64) NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT now()
);
