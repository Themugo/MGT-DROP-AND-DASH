#!/bin/sh
set -eu

: "${MGT_DB_MIGRATION_PASSWORD:?MGT_DB_MIGRATION_PASSWORD is required}"
: "${MGT_DB_RUNTIME_PASSWORD:?MGT_DB_RUNTIME_PASSWORD is required}"

if [ "$POSTGRES_PASSWORD" = "$MGT_DB_MIGRATION_PASSWORD" ] ||
   [ "$POSTGRES_PASSWORD" = "$MGT_DB_RUNTIME_PASSWORD" ] ||
   [ "$MGT_DB_MIGRATION_PASSWORD" = "$MGT_DB_RUNTIME_PASSWORD" ]; then
  echo "Refusing database bootstrap: bootstrap, migration and runtime passwords must be different." >&2
  exit 1
fi

psql --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" --set=ON_ERROR_STOP=1 <<'SQL'
\getenv migration_password MGT_DB_MIGRATION_PASSWORD
\getenv runtime_password MGT_DB_RUNTIME_PASSWORD

CREATE ROLE mgt_migrator LOGIN PASSWORD :'migration_password';
CREATE ROLE mgt_app LOGIN PASSWORD :'runtime_password';

ALTER DATABASE mgt_drop_dash OWNER TO mgt_migrator;
REVOKE ALL ON DATABASE mgt_drop_dash FROM PUBLIC;
GRANT CONNECT ON DATABASE mgt_drop_dash TO mgt_migrator;
GRANT CONNECT ON DATABASE mgt_drop_dash TO mgt_app;
REVOKE CONNECT ON DATABASE postgres FROM PUBLIC;
REVOKE CONNECT ON DATABASE template1 FROM PUBLIC;

REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO mgt_migrator;
GRANT USAGE ON SCHEMA public TO mgt_app;
SQL
