// Phase 8 static security verifier.
//
// Source-level checks only: it proves that the Phase 8 controls are present in the code,
// migrations, rollback, frontend, tests and documentation, and that historical migrations were
// not rewritten. It does NOT prove runtime behaviour; that is the job of
// tests/security/phase8-security.integration.mjs against a disposable PostgreSQL 17 target.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const exists = rel => fs.existsSync(path.join(root, rel));
const sha = rel => crypto.createHash('sha256').update(fs.readFileSync(path.join(root, rel))).digest('hex');
const results = [];
const check = (name, fn) => {
  try { const detail = fn(); results.push({ name, ok: true, detail }); console.log(`PASS ${name}${detail ? ` — ${detail}` : ''}`); }
  catch (error) { results.push({ name, ok: false, detail: error.message }); console.log(`FAIL ${name} — ${error.message}`); }
};
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

// Checksums of migrations 0001-0006 as delivered in the verified 2026-12-18 build (Phase 8 baseline).
const HISTORICAL = {
  '0001_foundation_metadata.sql': '3880a6c6fa35540d',
  '0002_service_business_domain.sql': '08c3c194b2c32fd2',
  '0003_authenticated_identity.sql': 'a858382c73e8aa8f',
  '0004_relational_integrity.sql': 'c4e5f9fdd50ec8e3',
  '0005_phase4_operational_contracts.sql': 'cd917d5f55ee46f9',
  '0006_customer_portal.sql': '42825b963a1a46a0',
};
const MIG = 'database/migrations/0007_phase8_security_controls.sql';
const RB = 'database/rollback/0007_phase8_security_controls.rollback.sql';
const DOCS = 'docs/mgt-reconstruction/security-permissions';
const REQUIRED_DOCS = ['README.md', 'security-baseline-audit.md', 'customer-isolation-report.md', 'rbac-permission-matrix.md',
  'branch-isolation-report.md', 'financial-security-report.md', 'rls-policy-inventory.md', 'rpc-function-security.md',
  'audit-logging-report.md', 'api-security-register.md', 'frontend-security-report.md', 'security-test-results.md',
  'migration-report.md', 'runtime-verification-report.md', 'outstanding-security-risks.md', 'final-phase-acceptance.md'];
const CLASSIFICATIONS = ['SECURITY ACCEPTED', 'IMPLEMENTED — RUNTIME VERIFICATION BLOCKED', 'PARTIALLY IMPLEMENTED', 'BLOCKED'];

check('Historical migrations 0001-0006 unchanged from the Phase 8 baseline', () => {
  for (const [file, prefix] of Object.entries(HISTORICAL)) assert(sha(`database/migrations/${file}`).startsWith(prefix), `${file} checksum changed`);
  return '6/6 checksums match';
});
// Phase 5 (website) added the additive migration 0008 after 0007; later migrations are allowed,
// but 0007 must remain the seventh migration and the only Phase 8 migration.
check('Migration 0007 exists in sequence and is the only Phase 8 migration', () => {
  const files = fs.readdirSync(path.join(root, 'database/migrations')).filter(f => f.endsWith('.sql')).sort();
  assert(files.length >= 7 && files[6] === '0007_phase8_security_controls.sql', `unexpected migration set: ${files.join(', ')}`);
  assert(files.filter(f => /phase8/i.test(f)).length === 1, `more than one Phase 8 migration: ${files.join(', ')}`);
});
const mig = read(MIG);
const sqlOnly = mig.split('\n').filter(l => !l.trim().startsWith('--')).join('\n');
check('0007 is non-destructive (no DELETE/TRUNCATE/DROP TABLE/UPDATE of data)', () => {
  assert(!/\bTRUNCATE\s+(TABLE\s+)?public\./i.test(sqlOnly), 'TRUNCATE found');
  assert(!/\bDELETE\s+FROM\b/i.test(sqlOnly), 'DELETE FROM found');
  assert(!/\bDROP\s+TABLE\b/i.test(sqlOnly), 'DROP TABLE found');
  assert(!/^\s*UPDATE\s+public\./im.test(sqlOnly), 'data UPDATE found');
});
check('0007 grants no superuser/BYPASSRLS and does not FORCE RLS', () => {
  assert(!/BYPASSRLS|SUPERUSER/i.test(sqlOnly), 'privileged role attribute found');
  assert(!/FORCE\s+ROW\s+LEVEL\s+SECURITY/i.test(sqlOnly), 'FORCE RLS found (documented decision is ENABLE only)');
});
check('0007 enables RLS on application tables with fail-closed context policies', () => {
  assert(/ENABLE ROW LEVEL SECURITY/.test(sqlOnly), 'ENABLE RLS missing');
  assert(/p_system_all/.test(sqlOnly) && /mgt_ctx\(\)/.test(sqlOnly), 'context policies missing');
  assert(/current_setting\('mgt\.context', true\)/.test(sqlOnly), 'mgt_ctx must read the transaction-local setting with missing_ok');
});
check('0007 removes destructive and escalation privileges from mgt_app', () => {
  assert(/REVOKE DELETE, TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM mgt_app/.test(sqlOnly), 'DELETE/TRUNCATE revoke missing');
  assert(/REVOKE INSERT, UPDATE ON public\.staff_roles, public\.staff_permissions, public\.staff_role_permissions FROM mgt_app/.test(sqlOnly), 'RBAC catalogue write revoke missing');
  assert(/REVOKE UPDATE ON public\.staff_user_roles FROM mgt_app/.test(sqlOnly), 'role-assignment update revoke missing');
});
check('0007 locks down routine EXECUTE and pins search_path', () => {
  assert(/REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC/.test(sqlOnly), 'PUBLIC execute revoke missing');
  assert(/ALTER DEFAULT PRIVILEGES FOR ROLE mgt_migrator IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC/.test(sqlOnly), 'default privilege change missing');
  const pinned = (sqlOnly.match(/SET search_path = pg_catalog, public/g) || []).length;
  assert(pinned >= 18, `only ${pinned} search_path pins`);
  const definers = (sqlOnly.match(/SECURITY DEFINER/g) || []).length;
  assert(definers === 1 && /ALTER FUNCTION public\.mgt_manage_booking_capacity\(\) SECURITY DEFINER/.test(sqlOnly), 'only mgt_manage_booking_capacity may be SECURITY DEFINER');
  return `${pinned} search_path pins, 1 reviewed SECURITY DEFINER`;
});
check('0007 extends the canonical permission catalogue (no parallel RBAC)', () => {
  assert(/INSERT INTO public\.staff_permissions\(code, description\)/.test(sqlOnly) && /'refund\.approve'/.test(sqlOnly), 'refund.approve not added to staff_permissions');
  assert(!/CREATE TABLE/i.test(sqlOnly), 'new tables are not expected in 0007');
});
check('0007 adds financial integrity and maker-checker controls', () => {
  for (const t of ['invoices_integrity_guard', 'payments_integrity_guard', 'refunds_integrity_guard', 'payment_provider_events_integrity_guard', 'refunds_approver_differs_chk'])
    assert(sqlOnly.includes(t), `${t} missing`);
});
check('0007 adds security-change audit triggers and audit enrichment', () => {
  for (const t of ['staff_user_roles_security_audit', 'staff_role_permissions_security_audit', 'staff_profiles_security_audit', 'auth_users_security_audit', 'actor_roles', 'outcome'])
    assert(sqlOnly.includes(t), `${t} missing`);
});
check('Rollback script exists, is migrator-only and keeps audit/business data', () => {
  assert(exists(RB), 'rollback script missing');
  const rb = read(RB).split('\n').filter(l => !l.trim().startsWith('--')).join('\n');
  assert(/current_user <> 'mgt_migrator'/.test(rb), 'migrator guard missing');
  const deletes = rb.match(/DELETE FROM [a-z_.]+/gi) || [];
  assert(deletes.length === 1 && /schema_migrations/.test(deletes[0]), `unexpected deletes: ${deletes.join(', ')}`);
  assert(!/DROP COLUMN|DROP TABLE|TRUNCATE/i.test(rb), 'destructive statement in rollback');
});

const server = read('server/index.mjs');
check('API runs every request in one transaction with a transaction-local identity context', () => {
  assert(/async function withRequestContext/.test(server), 'withRequestContext missing');
  assert(/set_config\('mgt\.context',\s*\$1,\s*true\)/.test(server), 'transaction-local mgt.context missing');
  const poolQueries = (server.match(/pool\.query\(/g) || []).length;
  assert(poolQueries === 1, `expected only the start-up identity check to use pool.query, found ${poolQueries}`);
  return 'route handlers use the request-scoped db client';
});
check('API runtime still refuses any database role but mgt_app', () => {
  assert(/mgt_app/.test(server) && /verifyRuntimeIdentity|runtime database identity/i.test(server), 'runtime identity check missing');
});
check('Refund approval requires refund.approve and maker-checker', () => {
  assert(/requirePermission\(actor,'refund\.approve'\)/.test(server), 'refund.approve check missing');
  assert(/maker_checker_violation/.test(server), 'maker-checker refusal missing');
  assert(/status='requested'/.test(server), 'atomic requested-state update missing');
});
check('Admin bookings endpoint requires a staff session', () => {
  const i = server.indexOf("path==='/api/admin/bookings'");
  assert(i > 0 && /requireStaff\(actor\)/.test(server.slice(i, i + 200)), 'requireStaff missing');
});
check('Login is constant-work and failures are audited', () => {
  assert(/DUMMY_PASSWORD_HASH/.test(server) && /auth\.login_failed/.test(server), 'dummy hash or failed-login audit missing');
  assert(/auth\.logout/.test(server), 'logout audit missing');
});
check('Idle session timeout is enforced server-side', () => {
  assert(/MGT_SESSION_IDLE_MINUTES/.test(server) && /last_seen_at > now\(\) - make_interval\(mins => \$2::int\)/.test(server), 'idle timeout missing');
});
check('Authorization refusals are audited and do not leak database detail', () => {
  assert(/security\.access_denied/.test(server), 'access-denied audit missing');
  assert(/'42501'/.test(server), 'RLS/privilege refusal mapping missing');
});
check('Mock payments remain isolated from live providers', () => {
  assert(/MGT_ENABLE_MOCK_PAYMENTS/.test(server) && /NODE_ENV!=='production'/.test(server), 'mock payment gate missing');
  assert(!/safaricom|daraja|stripe\.com|api\.paystack/i.test(server), 'live provider endpoint referenced');
});

const http = exists('src/lib/http.ts') ? read('src/lib/http.ts') : '';
check('Frontend uses one API client that handles session expiry and refusals', () => {
  assert(/SESSION_EXPIRED_EVENT/.test(http) && /status === 401/.test(http) && /status === 403/.test(http), 'shared client handling missing');
  for (const f of ['src/App.tsx', 'src/AdminOperationsPortal.tsx', 'src/CustomerPortal.tsx', 'src/CustomerSupportInbox.tsx']) {
    const s = read(f);
    assert(!/await fetch\(/.test(s), `${f} bypasses the shared API client`);
    assert(/apiRequest/.test(s), `${f} does not use apiRequest`);
  }
  assert(/addEventListener\(SESSION_EXPIRED_EVENT/.test(read('src/App.tsx')), 'App does not react to session expiry');
});
check('Refund approval action follows the canonical permission code', () => {
  assert(/permissions\.has\('refund\.approve'\)/.test(read('src/AdminOperationsPortal.tsx')), 'refund.approve not used for the action');
});

check('Phase 8 integration suite exists and refuses non-disposable targets', () => {
  const t = read('tests/security/phase8-security.integration.mjs');
  assert(/disposable_security_test_target/.test(t), 'disposable target guard missing');
  const groups = ['customer-isolation', 'staff-rbac', 'branch-isolation', 'financial', 'session', 'audit', 'database-rls', 'rpc-functions', 'workflow-regression'];
  for (const g of groups) assert(t.includes(`'${g}'`) || t.includes(`[${g}]`) || t.includes(g), `group ${g} missing`);
  return `${(t.match(/await check\(/g) || []).length} checks`;
});
// The prohibited donor project reference is assembled at runtime so this guard does not itself
// contain the literal (scripts/verify-isolation.mjs scans source for it).
const PROHIBITED = new RegExp(['cvjmf', 'plhdlfvqnnmzqcp'].join('') + '|supabase\\.co', 'i');
check('No prohibited donor-project reference in executable source', () => {
  for (const dir of ['server', 'scripts', 'src', 'database', 'tests']) {
    const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
    for (const f of walk(path.join(root, dir))) {
      // Guard scripts name the prohibited reference in order to assert its absence.
      if (f.endsWith('verify-phase8-security.mjs') || f.endsWith('verify-isolation.mjs')) continue;
      const s = fs.readFileSync(f, 'utf8');
      assert(!PROHIBITED.test(s), `${path.relative(root, f)} references a prohibited project`);
    }
  }
});
check('All 16 Phase 8 security documents exist with substantive content', () => {
  for (const d of REQUIRED_DOCS) {
    assert(exists(`${DOCS}/${d}`), `${d} missing`);
    assert(read(`${DOCS}/${d}`).length > 1200, `${d} is too short to hold real findings`);
  }
});
check('Final acceptance states exactly one permitted classification', () => {
  const doc = read(`${DOCS}/final-phase-acceptance.md`);
  const m = doc.match(/^\*\*Classification:\s*(.+?)\*\*\s*$/m);
  assert(m, 'classification line missing');
  assert(CLASSIFICATIONS.includes(m[1].trim()), `unexpected classification "${m[1]}"`);
  return m[1].trim();
});

const failed = results.filter(r => !r.ok).length;
console.log(`\nPhase 8 security verification: ${results.length - failed}/${results.length} passed.`);
process.exit(failed ? 1 : 0);
