// Phase 8: read-only catalogue inventory of tables, RLS state, grants, policies and routines.
// Usage: node scripts/security-db-inventory.mjs [--json]
// Connects with DATABASE_URL (mgt_migrator). Executes SELECT statements against pg_catalog only.
import pg from 'pg';
import { validateMgtDatabaseTarget } from './db-target.mjs';

validateMgtDatabaseTarget(process.env.DATABASE_URL);
const client = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: false, application_name: 'mgt-phase8-security-inventory' });
await client.connect();
try {
  const roles = (await client.query(`SELECT rolname, rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls, rolinherit,
      ARRAY(SELECT b.rolname FROM pg_auth_members m JOIN pg_roles b ON b.oid=m.roleid WHERE m.member=r.oid ORDER BY 1) AS member_of
    FROM pg_roles r WHERE rolname LIKE 'mgt%' ORDER BY rolname`)).rows;
  const tables = (await client.query(`SELECT c.relname AS table, pg_get_userbyid(c.relowner) AS owner, c.relrowsecurity AS rls, c.relforcerowsecurity AS force_rls,
      has_table_privilege('mgt_app', c.oid, 'SELECT') AS app_select, has_table_privilege('mgt_app', c.oid, 'INSERT') AS app_insert,
      has_table_privilege('mgt_app', c.oid, 'UPDATE') AS app_update, has_table_privilege('mgt_app', c.oid, 'DELETE') AS app_delete,
      has_table_privilege('mgt_app', c.oid, 'TRUNCATE') AS app_truncate,
      (SELECT count(*)::int FROM pg_policy p WHERE p.polrelid=c.oid) AS policies
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind='r' ORDER BY c.relname`)).rows;
  const policies = (await client.query(`SELECT tablename AS table, policyname AS policy, cmd, roles, permissive, qual, with_check
    FROM pg_policies WHERE schemaname='public' ORDER BY tablename, policyname`)).rows;
  const routines = (await client.query(`SELECT p.proname AS name, pg_get_function_identity_arguments(p.oid) AS args,
      CASE p.prokind WHEN 'f' THEN 'function' WHEN 'p' THEN 'procedure' ELSE p.prokind::text END AS kind,
      pg_get_function_result(p.oid) AS returns, p.prosecdef AS security_definer, p.provolatile AS volatility,
      coalesce(array_to_string(p.proconfig, ','), '') AS config, pg_get_userbyid(p.proowner) AS owner,
      coalesce(array_to_string(p.proacl, ' '), '(default: PUBLIC EXECUTE)') AS acl,
      has_function_privilege('mgt_app', p.oid, 'EXECUTE') AS app_execute,
      has_function_privilege('public', p.oid, 'EXECUTE') AS public_execute
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' ORDER BY p.proname`)).rows;
  const triggers = (await client.query(`SELECT c.relname AS table, t.tgname AS trigger, p.proname AS function, t.tgenabled AS enabled
    FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_proc p ON p.oid=t.tgfoid JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE NOT t.tgisinternal AND n.nspname='public' ORDER BY c.relname, t.tgname`)).rows;
  const views = (await client.query(`SELECT c.relname AS view, pg_get_userbyid(c.relowner) AS owner, coalesce(array_to_string(c.reloptions, ','), '') AS options,
      has_table_privilege('mgt_app', c.oid, 'SELECT') AS app_select
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('v','m') ORDER BY 1`)).rows;
  const ledger = (await client.query(`SELECT version, checksum_sha256, applied_at FROM public.schema_migrations ORDER BY version`)).rows;
  const out = { captured_at: new Date().toISOString(), server_version: (await client.query('SHOW server_version')).rows[0].server_version, roles, tables, policies, routines, triggers, views, ledger };
  if (process.argv.includes('--json')) { console.log(JSON.stringify(out, null, 2)); }
  else {
    console.log(`PostgreSQL ${out.server_version} at ${out.captured_at}`);
    console.log('\nRoles'); console.table(roles);
    console.log('\nTables'); console.table(tables);
    console.log(`\nPolicies: ${policies.length}`);
    console.log('\nRoutines'); console.table(routines.map(r => ({ name: r.name, args: r.args, secdef: r.security_definer, config: r.config, public_execute: r.public_execute, app_execute: r.app_execute })));
    console.log('\nViews'); console.table(views);
    console.log('\nMigration ledger'); console.table(ledger.map(l => ({ version: l.version, checksum: l.checksum_sha256.trim() })));
  }
} finally { await client.end(); }
