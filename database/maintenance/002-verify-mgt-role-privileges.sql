-- Run as mgt_bootstrap after fresh initialization or existing-volume transition.
-- Every assertion must return true. Any false value blocks Phase 1 acceptance.
SELECT
  (SELECT NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole AND NOT rolreplication AND NOT rolbypassrls
   FROM pg_roles WHERE rolname = 'mgt_migrator') AS migrator_is_restricted,
  (SELECT NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole AND NOT rolreplication AND NOT rolbypassrls
   FROM pg_roles WHERE rolname = 'mgt_app') AS runtime_is_restricted,
  (SELECT pg_get_userbyid(datdba) = 'mgt_migrator'
   FROM pg_database WHERE datname = 'mgt_drop_dash') AS mgt_database_owned_by_migrator,
  has_database_privilege('mgt_migrator', 'mgt_drop_dash', 'CONNECT') AS migrator_can_connect_to_mgt,
  has_database_privilege('mgt_app', 'mgt_drop_dash', 'CONNECT') AS runtime_can_connect_to_mgt,
  NOT has_database_privilege('mgt_app', 'mgt_drop_dash', 'CREATE') AS runtime_cannot_create_database,
  NOT has_database_privilege('mgt_app', 'mgt_drop_dash', 'TEMPORARY') AS runtime_cannot_create_temp_objects,
  has_schema_privilege('mgt_app', 'public', 'USAGE') AS runtime_has_schema_usage,
  NOT has_schema_privilege('mgt_app', 'public', 'CREATE') AS runtime_cannot_create_schema_objects,
  NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname IN ('schema_migrations', 'system_metadata') AND has_table_privilege('mgt_app', c.oid, 'SELECT')) AS runtime_cannot_read_foundation_tables,
  NOT has_database_privilege('mgt_app', 'postgres', 'CONNECT') AS runtime_cannot_connect_to_postgres_db,
  NOT has_database_privilege('mgt_app', 'template1', 'CONNECT') AS runtime_cannot_connect_to_template1,
  NOT EXISTS (SELECT 1 FROM pg_database d WHERE d.datname <> 'mgt_drop_dash' AND d.datallowconn AND has_database_privilege('mgt_app', d.datname, 'CONNECT')) AS runtime_cannot_connect_to_any_other_database,
  NOT EXISTS (SELECT 1 FROM pg_database d WHERE d.datname <> 'mgt_drop_dash' AND d.datallowconn AND has_database_privilege('mgt_migrator', d.datname, 'CONNECT')) AS migrator_cannot_connect_to_any_other_database;
