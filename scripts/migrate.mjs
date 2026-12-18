import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import pg from 'pg';
import { fileURLToPath } from 'node:url';
import { validateMgtDatabaseTarget, validateConnectedMgtIdentity } from './db-target.mjs';

const { Client } = pg;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let target;
try {
  target = validateMgtDatabaseTarget(process.env.DATABASE_URL);
} catch (error) {
  console.error(`REFUSED: ${error.message}`);
  process.exit(3);
}

const client = new Client({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 5000,
  ssl: false,
  application_name: 'mgt-phase1-migration-runner',
});
const dir = path.join(root, 'database/migrations');

try {
  await client.connect();
  const identityResult = await client.query(`
    SELECT current_database() AS db,
           current_user AS role,
           host(inet_server_addr()) AS server_addr,
           inet_server_port() AS server_port,
           current_setting('server_version_num') AS server_version_num,
           (SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname = current_database()) AS db_owner,
           (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) AS role_superuser,
           (SELECT rolcreatedb FROM pg_roles WHERE rolname = current_user) AS role_createdb,
           (SELECT rolcreaterole FROM pg_roles WHERE rolname = current_user) AS role_createrole,
           (SELECT rolreplication FROM pg_roles WHERE rolname = current_user) AS role_replication,
           (SELECT rolbypassrls FROM pg_roles WHERE rolname = current_user) AS role_bypassrls
  `);
  const identity = identityResult.rows[0];
  validateConnectedMgtIdentity(identity);

  await client.query(`
    CREATE TABLE IF NOT EXISTS public.schema_migrations (
      version text PRIMARY KEY,
      checksum_sha256 char(64) NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);

  const ledgerOwner = await client.query(`
    SELECT pg_get_userbyid(c.relowner) AS owner
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = 'schema_migrations'
  `);
  if (ledgerOwner.rows[0]?.owner !== 'mgt_migrator') {
    throw new Error('Migration ledger must be owned by mgt_migrator. Review the existing-volume role transition before continuing.');
  }

  const files = fs.readdirSync(dir)
    .filter(file => /^\d+_[a-z0-9_-]+\.sql$/i.test(file))
    .sort();
  const applied = (await client.query(
    'SELECT version, checksum_sha256 FROM public.schema_migrations ORDER BY version'
  )).rows;
  const byVersion = new Map(applied.map(row => [row.version, row.checksum_sha256.trim()]));
  const knownVersions = new Set(files);
  for (const [version] of byVersion) {
    if (!knownVersions.has(version)) throw new Error(`Migration ledger contains unknown applied migration ${version}.`);
  }
  for (const file of files) {
    if (!byVersion.has(file)) continue;
    const sql = fs.readFileSync(path.join(dir, file), 'utf8');
    const expectedChecksum = crypto.createHash('sha256').update(sql).digest('hex');
    if (byVersion.get(file) !== expectedChecksum) {
      throw new Error(`Checksum mismatch for applied migration ${file}; create a new migration instead of editing history.`);
    }
  }

  const metadataOwner = await client.query(`
    SELECT pg_get_userbyid(c.relowner) AS owner
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = 'system_metadata'
  `);
  if (metadataOwner.rows[0] && metadataOwner.rows[0].owner !== 'mgt_migrator') {
    throw new Error('system_metadata must be owned by mgt_migrator. Review the existing-volume role transition before continuing.');
  }
  if (byVersion.has('0001_foundation_metadata.sql')) {
    if (!metadataOwner.rows[0]) throw new Error('Migration ledger says foundation metadata was applied, but public.system_metadata is missing.');
    const appIdentity = await client.query(
      "SELECT value FROM public.system_metadata WHERE key = 'application_identity'"
    );
    if (appIdentity.rows[0]?.value !== 'mgt-drop-dash') {
      throw new Error('MGT application identity metadata is missing or does not match the expected foundation identity.');
    }
  }

  if (process.argv.includes('--status')) {
    console.log(`Verified MGT database ${identity.db}, role ${identity.role}, PostgreSQL 17, endpoint ${target.host}:${target.port}; server ${identity.server_addr}:${identity.server_port}`);
    for (const file of files) console.log(`${byVersion.has(file) ? 'APPLIED' : 'PENDING'} ${file}`);
  } else {
    for (const file of files) {
      const sql = fs.readFileSync(path.join(dir, file), 'utf8');
      const checksum = crypto.createHash('sha256').update(sql).digest('hex');
      if (byVersion.has(file)) continue;
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query(
          'INSERT INTO public.schema_migrations(version, checksum_sha256) VALUES($1, $2)',
          [file, checksum]
        );
        await client.query('COMMIT');
        console.log(`APPLIED ${file}`);
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    }
    console.log(`Migrations complete. ${files.length} migration file(s) inspected.`);
  }
} catch (error) {
  console.error(`Database operation failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
