import assert from 'node:assert/strict';
import { validateMgtDatabaseTarget, validateConnectedMgtIdentity } from './db-target.mjs';

const safeRole = { role_superuser: false, role_createdb: false, role_createrole: false, role_replication: false, role_bypassrls: false };
const env = {
  MGT_DATABASE_NAME: 'mgt_drop_dash',
  MGT_DATABASE_HOST: '127.0.0.1',
  MGT_DATABASE_PORT: '55432',
  MGT_DB_MIGRATION_PASSWORD: 'local-test-password',
};
const validUrl = 'postgresql://mgt_migrator:local-test-password@127.0.0.1:55432/mgt_drop_dash';
assert.equal(validateMgtDatabaseTarget(validUrl, env).database, 'mgt_drop_dash');
assert.equal(validateMgtDatabaseTarget('postgresql://mgt_migrator:local%40test%3Apass@127.0.0.1:55432/mgt_drop_dash', { ...env, MGT_DB_MIGRATION_PASSWORD: 'local@test:pass' }).database, 'mgt_drop_dash');
assert.throws(() => validateMgtDatabaseTarget('postgresql://mgt_migrator:p@127.0.0.1:5432/mgt_drop_dash', env), /exactly 127\.0\.0\.1:55432/);
assert.throws(() => validateMgtDatabaseTarget('postgresql://mgt_migrator:p@127.0.0.1:55432/other_db', env), /exactly 127\.0\.0\.1:55432/);
assert.throws(() => validateMgtDatabaseTarget('postgresql://mgt_app:p@127.0.0.1:55432/mgt_drop_dash', env), /dedicated mgt_migrator/);
assert.throws(() => validateMgtDatabaseTarget('postgresql://mgt_migrator:p@example.com:55432/mgt_drop_dash', env), /exactly 127\.0\.0\.1:55432/);
assert.throws(() => validateMgtDatabaseTarget('postgresql://mgt_migrator:local-test-password@127.0.0.1:55432/mgt_drop_dash?sslmode=require', env), /query parameters/);
assert.throws(() => validateMgtDatabaseTarget(validUrl, { ...env, MGT_DATABASE_PORT: '5432' }), /MGT_DATABASE_PORT/);
assert.throws(() => validateMgtDatabaseTarget(validUrl, { ...env, MGT_DB_MIGRATION_PASSWORD: 'different-password' }), /must match MGT_DB_MIGRATION_PASSWORD/);
assert.equal(validateConnectedMgtIdentity({ db: 'mgt_drop_dash', role: 'mgt_migrator', db_owner: 'mgt_migrator', ...safeRole, server_addr: '172.20.0.2', server_port: 5432, server_version_num: '170006' }), true);
assert.throws(() => validateConnectedMgtIdentity({ db: 'other', role: 'mgt_migrator', db_owner: 'mgt_migrator', ...safeRole, server_addr: '172.20.0.2', server_port: 5432, server_version_num: '170006' }), /does not match/);
assert.throws(() => validateConnectedMgtIdentity({ db: 'mgt_drop_dash', role: 'mgt_migrator', db_owner: 'mgt_migrator', ...safeRole, role_superuser: true, server_addr: '172.20.0.2', server_port: 5432, server_version_num: '170006' }), /over-privileged/);
assert.throws(() => validateConnectedMgtIdentity({ db: 'mgt_drop_dash', role: 'mgt_migrator', db_owner: 'mgt_migrator', ...safeRole, role_createdb: true, server_addr: '172.20.0.2', server_port: 5432, server_version_num: '170006' }), /over-privileged/);
assert.throws(() => validateConnectedMgtIdentity({ db: 'mgt_drop_dash', role: 'mgt_migrator', db_owner: 'mgt_migrator', ...safeRole, role_createrole: true, server_addr: '172.20.0.2', server_port: 5432, server_version_num: '170006' }), /over-privileged/);
assert.throws(() => validateConnectedMgtIdentity({ db: 'mgt_drop_dash', role: 'mgt_migrator', db_owner: 'mgt_migrator', ...safeRole, role_replication: true, server_addr: '172.20.0.2', server_port: 5432, server_version_num: '170006' }), /over-privileged/);
assert.throws(() => validateConnectedMgtIdentity({ db: 'mgt_drop_dash', role: 'mgt_migrator', db_owner: 'mgt_migrator', ...safeRole, role_bypassrls: true, server_addr: '172.20.0.2', server_port: 5432, server_version_num: '170006' }), /over-privileged/);
assert.throws(() => validateConnectedMgtIdentity({ db: 'mgt_drop_dash', role: 'mgt_migrator', db_owner: 'mgt_bootstrap', ...safeRole, server_addr: '172.20.0.2', server_port: 5432, server_version_num: '170006' }), /owner or role/);
assert.throws(() => validateConnectedMgtIdentity({ db: 'mgt_drop_dash', role: 'mgt_migrator', db_owner: 'mgt_migrator', ...safeRole, server_addr: '8.8.8.8', server_port: 5432, server_version_num: '170006' }), /not private or loopback/);
assert.throws(() => validateConnectedMgtIdentity({ db: 'mgt_drop_dash', role: 'mgt_migrator', db_owner: 'mgt_migrator', ...safeRole, server_addr: '172.20.0.2', server_port: 55432, server_version_num: '170006' }), /container port 5432/);
assert.throws(() => validateConnectedMgtIdentity({ db: 'mgt_drop_dash', role: 'mgt_migrator', db_owner: 'mgt_migrator', ...safeRole, server_addr: '172.20.0.2', server_port: 5432, server_version_num: '160009' }), /not version 17/);
console.log('PASS migration target, database owner, role privilege and connected-server guard tests (20 assertions).');
