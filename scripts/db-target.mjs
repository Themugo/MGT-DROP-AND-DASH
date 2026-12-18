import net from 'node:net';

const EXPECTED = Object.freeze({
  database: 'mgt_drop_dash',
  host: '127.0.0.1',
  port: '55432',
  role: 'mgt_migrator',
  postgresMajor: 17,
});

function isPrivateOrLoopbackAddress(address) {
  if (!address) return false;
  const normalized = address.toLowerCase().replace(/^::ffff:/, '');
  if (net.isIPv4(normalized)) {
    const [a, b] = normalized.split('.').map(Number);
    return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 169 && b === 254);
  }
  if (net.isIPv6(normalized)) {
    return normalized === '::1' || normalized.startsWith('fc') ||
      normalized.startsWith('fd') || normalized.startsWith('fe80:');
  }
  return false;
}

export function validateMgtDatabaseTarget(databaseUrl, env = process.env) {
  if (!databaseUrl) throw new Error('DATABASE_URL is required. Copy .env.example to .env and configure the MGT local database.');
  let parsed;
  try { parsed = new URL(databaseUrl); }
  catch { throw new Error('DATABASE_URL is not a valid PostgreSQL URL.'); }

  const dbName = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  const expectedEnvironment = {
    MGT_DATABASE_NAME: EXPECTED.database,
    MGT_DATABASE_HOST: EXPECTED.host,
    MGT_DATABASE_PORT: EXPECTED.port,
  };
  for (const [key, expected] of Object.entries(expectedEnvironment)) {
    if (env[key] !== expected) throw new Error(`${key} must be exactly ${expected}.`);
  }
  if (parsed.protocol !== 'postgresql:' && parsed.protocol !== 'postgres:') {
    throw new Error('DATABASE_URL must use the PostgreSQL protocol.');
  }
  if (parsed.hostname !== EXPECTED.host || parsed.port !== EXPECTED.port || dbName !== EXPECTED.database) {
    throw new Error('REFUSED: database endpoint must be exactly 127.0.0.1:55432/mgt_drop_dash.');
  }
  if (decodeURIComponent(parsed.username) !== EXPECTED.role) {
    throw new Error(`REFUSED: database migrations must use the dedicated ${EXPECTED.role} role.`);
  }
  if (!parsed.password) throw new Error('DATABASE_URL must include the local migration-role password.');
  if (!env.MGT_DB_MIGRATION_PASSWORD || decodeURIComponent(parsed.password) !== env.MGT_DB_MIGRATION_PASSWORD) {
    throw new Error('DATABASE_URL password must match MGT_DB_MIGRATION_PASSWORD.');
  }
  if (parsed.search || parsed.hash) throw new Error('DATABASE_URL query parameters and fragments are not permitted for the MGT migration connection.');
  return Object.freeze({ database: dbName, host: parsed.hostname, port: Number(parsed.port), role: EXPECTED.role });
}

export function validateConnectedMgtIdentity(row) {
  if (!row || row.db !== EXPECTED.database || row.role !== EXPECTED.role || row.db_owner !== EXPECTED.role) {
    throw new Error('Connected database name, owner or role does not match the authorized MGT migration identity.');
  }
  if (row.role_superuser !== false || row.role_createdb !== false || row.role_createrole !== false ||
      row.role_replication !== false || row.role_bypassrls !== false) {
    throw new Error('Migration role is over-privileged; superuser, database, role, replication and RLS-bypass privileges must all be disabled.');
  }
  const versionNum = Number(row.server_version_num);
  if (!Number.isInteger(versionNum) || Math.floor(versionNum / 10000) !== EXPECTED.postgresMajor) {
    throw new Error('Connected PostgreSQL server is not version 17.');
  }
  // Docker port publishing forwards host 127.0.0.1:55432 to container :5432.
  // PostgreSQL therefore reports its private container interface, not loopback.
  if (!isPrivateOrLoopbackAddress(row.server_addr)) {
    throw new Error('Connected PostgreSQL server address is not private or loopback.');
  }
  if (Number(row.server_port) !== 5432) {
    throw new Error('Connected PostgreSQL server is not listening on the expected container port 5432.');
  }
  return true;
}
