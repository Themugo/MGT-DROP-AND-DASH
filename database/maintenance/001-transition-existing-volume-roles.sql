-- NON-DESTRUCTIVE role transition for an EXISTING MGT volume created by the
-- original foundation configuration where mgt_app was the bootstrap superuser.
-- Run only after independently verifying 127.0.0.1:55432/mgt_drop_dash and
-- authenticating with the existing mgt_app superuser. This script preserves
-- all table data and migration history. It is NOT part of fresh-volume init.
\getenv bootstrap_password MGT_DB_BOOTSTRAP_PASSWORD
\getenv migration_password MGT_DB_MIGRATION_PASSWORD
\getenv runtime_password MGT_DB_RUNTIME_PASSWORD

SELECT (:'bootstrap_password' <> :'migration_password' AND :'bootstrap_password' <> :'runtime_password' AND :'migration_password' <> :'runtime_password') AS passwords_are_distinct \gset
\if :passwords_are_distinct
\echo 'MGT database role passwords are distinct.'
\else
\echo 'Refusing role transition: all three passwords must be different.'
\quit 3
\endif

-- Refuse automatic ownership changes if the live catalog contains objects
-- outside the audited foundation inventory. Review those objects separately.
SELECT EXISTS (
  SELECT 1 FROM pg_namespace
  WHERE nspname NOT IN ('pg_catalog', 'information_schema', 'public')
    AND nspname NOT LIKE 'pg_toast%'
    AND nspname NOT LIKE 'pg_temp_%'
    AND nspname NOT LIKE 'pg_toast_temp_%'
) AS unexpected_schemas \gset
\if :unexpected_schemas
\echo 'Refusing role transition: unexpected non-system schemas exist; inspect the live catalog first.'
\quit 4
\endif

SELECT EXISTS (
  SELECT 1 FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')
    AND c.relname NOT IN ('schema_migrations', 'system_metadata')
) AS unexpected_public_relations \gset
\if :unexpected_public_relations
\echo 'Refusing role transition: unexpected public relations exist; inspect ownership and dependencies first.'
\quit 4
\endif

SELECT EXISTS (
  SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
) AS unexpected_public_routines \gset
\if :unexpected_public_routines
\echo 'Refusing role transition: unexpected public routines exist; inspect ownership and dependencies first.'
\quit 4
\endif

SELECT format('CREATE ROLE mgt_bootstrap WITH LOGIN SUPERUSER PASSWORD %L', :'bootstrap_password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mgt_bootstrap')
\gexec
ALTER ROLE mgt_bootstrap WITH LOGIN SUPERUSER PASSWORD :'bootstrap_password';

SELECT format('CREATE ROLE mgt_migrator WITH LOGIN PASSWORD %L', :'migration_password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mgt_migrator')
\gexec
ALTER ROLE mgt_migrator WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD :'migration_password';

SELECT format('CREATE ROLE mgt_app WITH LOGIN PASSWORD %L', :'runtime_password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mgt_app')
\gexec

-- Switch to the new bootstrap identity before removing privileges from the
-- old mgt_app login. The current session remains authorized for this repair.
SET ROLE mgt_bootstrap;
ALTER DATABASE mgt_drop_dash OWNER TO mgt_migrator;
REVOKE ALL ON DATABASE mgt_drop_dash FROM PUBLIC;
GRANT CONNECT ON DATABASE mgt_drop_dash TO mgt_migrator;
GRANT CONNECT ON DATABASE mgt_drop_dash TO mgt_app;
REVOKE CONNECT ON DATABASE postgres FROM PUBLIC;
REVOKE CONNECT ON DATABASE template1 FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO mgt_migrator;
GRANT USAGE ON SCHEMA public TO mgt_app;

SELECT format('ALTER TABLE %s OWNER TO mgt_migrator', 'public.schema_migrations')
WHERE to_regclass('public.schema_migrations') IS NOT NULL
\gexec
SELECT format('ALTER TABLE %s OWNER TO mgt_migrator', 'public.system_metadata')
WHERE to_regclass('public.system_metadata') IS NOT NULL
\gexec

ALTER ROLE mgt_app WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD :'runtime_password';
