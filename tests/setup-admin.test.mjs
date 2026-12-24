import test from 'node:test';
import assert from 'node:assert/strict';
import { createSuperAdmin, setupTokenMatches } from '../server/lib/setup-admin.mjs';

const env = { MGT_SETUP_TOKEN: 'a'.repeat(36) };
const fake = existing => { const sql = []; return { sql, query: async q => { sql.push(q); return q.includes('count(*)') ? { rows: [{ n: existing }] } : { rows: [{ id: 'id' }], rowCount: 1 }; } }; };

test('setup code must be configured, long enough and exact', () => {
  assert.ok(setupTokenMatches(env, 'a'.repeat(36)));
  assert.ok(!setupTokenMatches(env, 'b'.repeat(36)));
  assert.ok(!setupTokenMatches({}, ''));
  assert.ok(!setupTokenMatches({ MGT_SETUP_TOKEN: 'short' }, 'short'));
});
test('a second administrator is never created', async () => {
  const client = fake(1);
  assert.equal(await createSuperAdmin(client, { name: 'N', email: 'e@x.test', passwordHash: 'h', reason: 'r' }), false);
  assert.ok(!client.sql.some(q => q.startsWith('INSERT')));
});
test('first setup locks, then writes account, role and audit record', async () => {
  const client = fake(0);
  assert.equal(await createSuperAdmin(client, { name: 'N', email: 'e@x.test', passwordHash: 'h', reason: 'r' }), true);
  assert.match(client.sql[0], /pg_advisory_xact_lock/);
  assert.equal(client.sql.filter(q => q.startsWith('INSERT')).length, 4);
});
