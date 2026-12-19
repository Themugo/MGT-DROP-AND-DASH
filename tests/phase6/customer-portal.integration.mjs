// MGT Phase 6 — customer portal functional, ownership and security suite (API + direct PostgreSQL).
//
// Runs ONLY against a disposable MGT database marked with
//   system_metadata.disposable_security_test_target = 'true'
// It creates synthetic branches, staff, customers and transactions prefixed with P6CP-<run> and
// never reads, changes or deletes pre-existing business rows.
//
// Required environment: DATABASE_URL (mgt_migrator), MGT_RUNTIME_DATABASE_URL (mgt_app),
// MGT_PAYMENT_WEBHOOK_SECRET. The API must run with NODE_ENV!=production, MGT_ENABLE_MOCK_PAYMENTS=true
// and MGT_DEV_LOG_PASSWORD_RESET_LINKS=true, with its console written to MGT_API_LOG (used only to
// read the development-only password reset link). Optional: MGT_API_URL, MGT_PHASE6_RESULTS.
import { createHmac, randomBytes, randomUUID, scrypt as scryptCb } from 'node:crypto';
import { promisify } from 'node:util';
import fs from 'node:fs';
import pg from 'pg';
import { validateMgtDatabaseTarget } from '../../scripts/db-target.mjs';

const scrypt = promisify(scryptCb);
const API = process.env.MGT_API_URL || 'http://127.0.0.1:4179';
const RUN = `P6CP-${Date.now().toString(36).toUpperCase()}`;
const results = [];
let currentGroup = 'setup';

validateMgtDatabaseTarget(process.env.DATABASE_URL);
const runtimeUrl = new URL(process.env.MGT_RUNTIME_DATABASE_URL || 'postgresql://invalid');
if (runtimeUrl.hostname !== '127.0.0.1' || runtimeUrl.port !== '55432' || decodeURIComponent(runtimeUrl.username) !== 'mgt_app') throw new Error('MGT_RUNTIME_DATABASE_URL must target mgt_app@127.0.0.1:55432.');
const admin = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: false, application_name: 'mgt-phase6-fixture' });
const app = new pg.Client({ connectionString: process.env.MGT_RUNTIME_DATABASE_URL, ssl: false, application_name: 'mgt-phase6-rls' });
await admin.connect(); await app.connect();
const marker = await admin.query(`SELECT value FROM public.system_metadata WHERE key='disposable_security_test_target'`);
if (marker.rows[0]?.value !== 'true') { console.error('REFUSED: not a disposable test database. No requests were sent.'); await admin.end(); await app.end(); process.exit(3); }

function group(name) { currentGroup = name; }
async function check(name, fn) {
  try { const detail = await fn(); results.push({ group: currentGroup, name, status: 'PASS', detail: detail ?? '' }); console.log(`PASS  [${currentGroup}] ${name}`); }
  catch (error) { results.push({ group: currentGroup, name, status: 'FAIL', detail: error.message }); console.log(`FAIL  [${currentGroup}] ${name} :: ${error.message}`); }
}
function expect(cond, message) { if (!cond) throw new Error(message); }
function expectStatus(r, allowed, label = '') { const list = Array.isArray(allowed) ? allowed : [allowed]; if (!list.includes(r.status)) throw new Error(`${label} expected HTTP ${list.join('/')} got ${r.status}: ${JSON.stringify(r.body).slice(0, 300)}`); return `HTTP ${r.status}`; }
class Session {
  constructor(label) { this.label = label; this.cookie = ''; }
  async req(method, path, body, extraHeaders = {}) {
    const headers = { ...extraHeaders };
    if (this.cookie) headers.cookie = this.cookie;
    let payload;
    if (body !== undefined) { headers['content-type'] = 'application/json'; payload = typeof body === 'string' ? body : JSON.stringify(body); }
    const response = await fetch(`${API}${path}`, { method, headers, body: payload });
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) { const v = setCookie.split(';')[0]; this.cookie = v.endsWith('=') ? '' : v; }
    const text = await response.text();
    let parsed; try { parsed = JSON.parse(text); } catch { parsed = text; }
    return { status: response.status, body: parsed, headers: response.headers, text };
  }
  get(p) { return this.req('GET', p); } post(p, b = {}) { return this.req('POST', p, b); } put(p, b = {}) { return this.req('PUT', p, b); } patch(p, b = {}) { return this.req('PATCH', p, b); }
}
async function must(r, statuses, label) { expectStatus(r, statuses, label); return r.body; }
async function hash(password) { const salt = randomBytes(16).toString('hex'); const key = await scrypt(password, salt, 64); return `scrypt$${salt}$${Buffer.from(key).toString('hex')}`; }
const PASSWORD = `P6cp-${randomBytes(9).toString('base64url')}!`;
async function createStaff(code, { roles = [], branch = null, roleBranch = undefined, skills = [] } = {}) {
  const email = `${code.toLowerCase()}.${RUN.toLowerCase()}@security-test.invalid`;
  const sp = await admin.query(`INSERT INTO public.staff_profiles(display_name,email,status,skills,branch_id) VALUES($1,$2,'active',$3,$4) RETURNING id`, [`${RUN} ${code}`, email, skills, branch]);
  await admin.query(`INSERT INTO public.auth_users(email,password_hash,account_type,staff_id,status) VALUES($1,$2,'staff',$3,'active')`, [email, await hash(PASSWORD), sp.rows[0].id]);
  for (const role of roles) await admin.query(`INSERT INTO public.staff_user_roles(staff_id,role_id,branch_id) SELECT $1,id,$3 FROM public.staff_roles WHERE code=$2`, [sp.rows[0].id, role, roleBranch === undefined ? branch : roleBranch]);
  return { email, staff_id: sp.rows[0].id };
}
async function login(label, email, password = PASSWORD) { const s = new Session(label); await must(await s.post('/api/auth/login', { email, password }), 200, `login ${label}`); return s; }
function sign(body) { return createHmac('sha256', process.env.MGT_PAYMENT_WEBHOOK_SECRET).update(body).digest('hex'); }
async function callback(payload) { const raw = JSON.stringify(payload); return new Session('provider').req('POST', '/api/integrations/payments/mock/callback', raw, { 'x-mgt-signature': sign(raw) }); }
async function asApp(context, fn) {
  await app.query('BEGIN');
  try {
    await app.query(`SELECT set_config('mgt.context',$1,true),set_config('mgt.customer_id',$2,true),set_config('mgt.staff_id',$3,true),set_config('mgt.user_id',$4,true),set_config('mgt.staff_scope',$5,true),set_config('mgt.branch_ids',$6,true)`,
      [context.context, context.customer_id || '', context.staff_id || '', context.user_id || '', context.staff_scope || '', '{}']);
    return await fn(app);
  } finally { await app.query('ROLLBACK'); }
}
async function sql(context, text, params = []) { try { const r = await asApp(context, c => c.query(text, params)); return { ok: true, rowCount: r.rowCount, rows: r.rows }; } catch (e) { return { ok: false, code: e.code, message: e.message }; } }
const futureIso = hours => new Date(Date.now() + hours * 3600000).toISOString();
// Steps a row through statuses one at a time so the database transition triggers still apply.
async function stepSql(table, id, statuses) { for (const s of statuses) await admin.query(`UPDATE public.${table} SET status=$1,updated_at=now() WHERE id=$2`, [s, id]); }

// ================================================================ fixture
const fx = {}; const S = {}; const C = {};
await check('synthetic branch, staff, pricing and capacity created', async () => {
  fx.branch = (await admin.query(`INSERT INTO public.branches(code,name,address,is_active) VALUES($1,$2,'{}'::jsonb,true) RETURNING id`, [`${RUN}-BR`, `${RUN} Branch`])).rows[0].id;
  fx.otherBranch = (await admin.query(`INSERT INTO public.branches(code,name,address,is_active) VALUES($1,$2,'{}'::jsonb,true) RETURNING id`, [`${RUN}-BR2`, `${RUN} Branch 2`])).rows[0].id;
  fx.super = await createStaff('SUPER', { roles: ['SUPER_ADMIN'], roleBranch: null });
  fx.bm = await createStaff('BM', { roles: ['BRANCH_MANAGER'], branch: fx.branch, skills: ['laundry', 'cleaning'] });
  fx.support = await createStaff('SUPPORT', { roles: ['CUSTOMER_SUPPORT'], branch: fx.branch });
  fx.supportOther = await createStaff('SUPPORT2', { roles: ['CUSTOMER_SUPPORT'], branch: fx.otherBranch });
  fx.fin = await createStaff('FIN', { roles: ['FINANCE_OFFICER'], roleBranch: null });
  for (const k of ['super', 'bm', 'support', 'supportOther', 'fin']) S[k] = await login(k, fx[k].email);
  const svc = code => admin.query(`SELECT id FROM public.services WHERE code=$1 AND bookable`, [code]).then(r => r.rows[0]?.id);
  fx.laundry = await svc('LND-WF'); fx.cleaning = await svc('CLN-RD'); fx.commercial = await svc('CLN-OF');
  expect(fx.laundry && fx.cleaning && fx.commercial, 'Phase 5 seed (npm run test:website:seed) must have published LND-WF, CLN-RD and CLN-OF');
  for (const [service, mode] of [[fx.laundry, 'branch_dropoff'], [fx.cleaning, 'onsite'], [fx.commercial, 'onsite']])
    await must(await S.super.put(`/api/admin/branches/${fx.branch}/services`, { service_id: service, fulfilment_mode: mode, is_enabled: true, reason: `${RUN} fixture` }), 200, 'availability');
  const book = await must(await S.super.post('/api/admin/pricing/books', { code: `${RUN}-PB`, name: `${RUN} branch price book`, branch_id: fx.branch }), 201, 'price book');
  await must(await S.super.post('/api/admin/pricing/rules', { price_book_id: book.price_book.id, service_id: fx.laundry, pricing_basis: 'per_kg', unit_label: 'kg', unit_rate: '120.00' }), 201, 'laundry rule');
  await must(await S.super.post('/api/admin/pricing/rules', { price_book_id: book.price_book.id, service_id: fx.cleaning, pricing_basis: 'per_room', unit_label: 'room', unit_rate: '900.00' }), 201, 'cleaning rule');
  await must(await S.super.post('/api/admin/pricing/rules', { price_book_id: book.price_book.id, service_id: fx.commercial, pricing_basis: 'hourly', unit_label: 'hour', unit_rate: '1500.00' }), 201, 'commercial rule');
  await must(await S.super.post(`/api/admin/pricing/books/${book.price_book.id}/activate`), 200, 'activate');
  fx.zone = (await admin.query(`SELECT id FROM public.service_zones WHERE code='P5-TEST-N' AND is_active`)).rows[0]?.id; expect(fx.zone, 'Phase 5 seed zone P5-TEST-N missing');
  fx.slots = { laundry: [], cleaning: [], commercial: [] };
  for (const [key, service, mode] of [['laundry', fx.laundry, 'branch_dropoff'], ['cleaning', fx.cleaning, 'onsite'], ['commercial', fx.commercial, 'onsite']])
    for (let i = 0; i < 8; i++) fx.slots[key].push((await must(await S.bm.post('/api/admin/capacity-slots', { service_id: service, fulfilment_mode: mode, branch_id: fx.branch, starts_at: futureIso(30 + i * 3), ends_at: futureIso(31 + i * 3), capacity: 5 }), 201, 'slot')).slot);
  return `branch ${fx.branch}`;
});
let slotCursor = { laundry: 0, cleaning: 0, commercial: 0 };
async function book(sess, kind = 'laundry', extra = {}) {
  const slot = fx.slots[kind][slotCursor[kind]++ % 8];
  const base = kind === 'laundry' ? { service_id: fx.laundry, fulfilment_mode: 'branch_dropoff', pricing_input: { pricing_basis: 'per_kg', quantity: 4 } }
    : kind === 'cleaning' ? { service_id: fx.cleaning, fulfilment_mode: 'onsite', pricing_input: { pricing_basis: 'per_room', quantity: 3 }, scope: { customer_segment: 'residential' } }
    : { service_id: fx.commercial, fulfilment_mode: 'onsite', pricing_input: { pricing_basis: 'hourly', quantity: 4 }, scope: { customer_segment: 'commercial' } };
  return (await must(await sess.post('/api/customer/bookings', { ...base, branch_id: fx.branch, capacity_slot_id: slot.id, requested_start: slot.starts_at, idempotency_key: randomUUID(), ...extra }), 201, `booking ${kind}`)).booking;
}

// ================================================================ A. accounts, profile, addresses, security
group('account');
await check('Personal and business customers register with the existing identity model', async () => {
  for (const k of ['A', 'B']) {
    const s = new Session(`cust${k}`); fx[`email${k}`] = `cust${k.toLowerCase()}.${RUN.toLowerCase()}@security-test.invalid`;
    const r = await must(await s.post('/api/auth/register', { email: fx[`email${k}`], password: PASSWORD, display_name: `Amina ${k} ${RUN}` }), 201, 'register');
    C[k] = s; fx[`cust${k}`] = r.customer.id; expect(r.customer.customer_type === 'individual', 'type');
  }
  const biz = new Session('biz'); fx.emailBiz = `biz.${RUN.toLowerCase()}@security-test.invalid`;
  const r = await must(await biz.post('/api/auth/register', { email: fx.emailBiz, password: PASSWORD, display_name: `Otieno Biz ${RUN}`, account_type: 'business', business_name: `${RUN} Offices Ltd` }), 201, 'register business');
  C.Biz = biz; fx.custBiz = r.customer.id; expect(r.customer.customer_type === 'business' && r.customer.business_name === `${RUN} Offices Ltd`, 'business fields');
  const rows = await admin.query(`SELECT count(*)::int n FROM public.customers WHERE id=ANY($1::uuid[])`, [[fx.custA, fx.custB, fx.custBiz]]); expect(rows.rows[0].n === 3, 'rows');
  return 'customers table only (no second identity store)';
});
await check('Business registration without a business name is refused', async () => expectStatus(await new Session('x').post('/api/auth/register', { email: `nobiz.${RUN.toLowerCase()}@security-test.invalid`, password: PASSWORD, display_name: 'X', account_type: 'business' }), 400));
await check('Logout ends the session and login works again', async () => {
  const s = await login('relog', fx.emailA); await must(await s.post('/api/auth/logout'), 200); expectStatus(await s.get('/api/customer/profile'), 401);
  return 'ok';
});
await check('Profile shows identity and security facts without secrets', async () => {
  const p = await must(await C.A.get('/api/customer/profile'), 200);
  const text = JSON.stringify(p); expect(!/password_hash|token_hash|scrypt\$/.test(text), 'secret exposed');
  expect(p.customer.sign_in_email === fx.emailA && p.customer.email_verified === false && p.business_accounts.multi_user_membership === false, 'fields');
  return 'no hashes or tokens';
});
await check('Profile update persists; preferences validated; in-app cannot be disabled', async () => {
  await must(await C.A.put('/api/customer/profile', { display_name: `Amina Wanjiru ${RUN}`, phone: '', communication_preferences: { email: false, sms: true } }), 200);
  const row = (await admin.query(`SELECT display_name,communication_preferences FROM public.customers WHERE id=$1`, [fx.custA])).rows[0];
  expect(row.display_name === `Amina Wanjiru ${RUN}` && row.communication_preferences.sms === true && row.communication_preferences.email === false, 'not persisted');
  expectStatus(await C.A.put('/api/customer/profile', { display_name: 'x', phone: '', communication_preferences: { in_app: false } }), 400, 'in_app');
  expectStatus(await C.A.put('/api/customer/profile', { display_name: 'x', phone: '', communication_preferences: { fax: true } }), 400, 'unknown pref');
  return 'persisted';
});
await check('Verified contact changes (email, phone) are not changed without verification', async () => {
  expectStatus(await C.A.put('/api/customer/profile', { display_name: 'A', phone: '', email: 'new@security-test.invalid' }), 409, 'email');
  expectStatus(await C.A.put('/api/customer/profile', { display_name: 'A', phone: '+254700000000' }), 409, 'phone'); return 'both 409';
});
await check('Business details: business account can save billing details; KRA PIN validated', async () => {
  expectStatus(await C.Biz.put('/api/customer/profile', { display_name: 'Otieno', phone: '', business_name: `${RUN} Offices Ltd`, billing_details: { kra_pin: 'bad' } }), 400, 'pin');
  const r = await must(await C.Biz.put('/api/customer/profile', { display_name: 'Otieno', phone: '', business_name: `${RUN} Offices Kenya Ltd`, billing_details: { kra_pin: 'p051234567x', billing_email: 'accounts@security-test.invalid', contact_person: 'Finance desk' } }), 200);
  expect(r.customer.billing_details.kra_pin === 'P051234567X' && r.customer.business_name === `${RUN} Offices Kenya Ltd`, 'saved');
  expectStatus(await C.Biz.put('/api/customer/profile', { display_name: 'Otieno', phone: '', billing_details: { iban: 'x' } }), 400, 'unknown key');
  return r.customer.billing_details.kra_pin;
});
await check('Personal account cannot set business details', async () => expectStatus(await C.A.put('/api/customer/profile', { display_name: 'A', phone: '', business_name: 'Sneaky Ltd' }), 409));
await check('Customer cannot change their own account type (database column guard)', async () => {
  const user = (await admin.query(`SELECT id FROM public.auth_users WHERE customer_id=$1`, [fx.custA])).rows[0].id; fx.userA = user;
  const r = await sql({ context: 'customer', customer_id: fx.custA, user_id: user }, `UPDATE public.customers SET customer_type='business' WHERE id=$1`, [fx.custA]);
  expect(!r.ok && r.code === '42501', `changed: ${JSON.stringify(r)}`); return r.code;
});

group('addresses');
await check('Kenyan address with county, estate, building, floor and landmark is stored', async () => {
  const r = await must(await C.A.post('/api/customer/addresses', { label: 'Home', address: { line1: 'Riverside Apartments', area: 'Kilimani', city: 'Nairobi', county: 'Nairobi', street: 'Argwings Kodhek Rd', floor_unit: '3rd floor, B12', landmark: 'Opposite Yaya Centre', premises_type: 'residential' }, access_instructions: 'Call at the gate', zone_id: fx.zone }), 201);
  fx.addrA = r.address.id; expect(r.address.address.landmark === 'Opposite Yaya Centre' && r.address.is_default === true, 'fields/default');
  fx.addrA2 = (await must(await C.A.post('/api/customer/addresses', { label: 'Office', address: { line1: 'Delta House', area: 'Westlands', city: 'Nairobi', premises_type: 'commercial' }, zone_id: fx.zone }), 201)).address.id;
  fx.addrA3 = (await must(await C.A.post('/api/customer/addresses', { label: 'Spare', address: { line1: 'Plot 4', area: 'Karen', city: 'Nairobi' } }), 201)).address.id;
  fx.addrB = (await must(await C.B.post('/api/customer/addresses', { label: 'B home', address: { line1: 'B Court', area: 'Kileleshwa', city: 'Nairobi' }, zone_id: fx.zone }), 201)).address.id;
  return 'stored';
});
await check('Irrelevant fields are optional; invalid premises type refused', async () => {
  expectStatus(await C.A.post('/api/customer/addresses', { label: 'x', address: { line1: 'a', area: 'b', city: 'c', premises_type: 'castle' } }), 400, 'premises');
  expectStatus(await C.A.post('/api/customer/addresses', { label: 'x', address: { line1: 'a', city: 'c' } }), 400, 'estate required'); return 'validated';
});
await check('Edit and set default address persist', async () => {
  await must(await C.A.put(`/api/customer/addresses/${fx.addrA2}`, { label: 'Office HQ', address: { line1: 'Delta House, 5th floor', area: 'Westlands', city: 'Nairobi' }, zone_id: fx.zone }), 200);
  await must(await C.A.post(`/api/customer/addresses/${fx.addrA2}/default`), 200);
  const rows = (await admin.query(`SELECT id,is_default,label FROM public.customer_addresses WHERE customer_id=$1`, [fx.custA])).rows;
  expect(rows.filter(r => r.is_default).length === 1 && rows.find(r => r.id === fx.addrA2).is_default && rows.find(r => r.id === fx.addrA2).label === 'Office HQ', 'default');
  return 'one default';
});
await check('Unused address can be removed (archived, row kept, default moves)', async () => {
  await must(await C.A.post(`/api/customer/addresses/${fx.addrA3}/archive`), 200);
  const row = (await admin.query(`SELECT archived_at FROM public.customer_addresses WHERE id=$1`, [fx.addrA3])).rows[0]; expect(row && row.archived_at, 'not archived');
  const list = await must(await C.A.get('/api/customer/addresses'), 200); expect(!list.addresses.some(a => a.id === fx.addrA3), 'still listed');
  expectStatus(await C.A.put(`/api/customer/addresses/${fx.addrA3}`, { label: 'x', address: { line1: 'a', area: 'b', city: 'c' } }), 404, 'edit archived');
  return 'archived';
});

group('security-account');
await check('Password change verifies the current password and revokes other sessions', async () => {
  const other = await login('A-other', fx.emailA);
  expectStatus(await C.A.post('/api/customer/password', { current_password: 'wrong-password-123', new_password: `${PASSWORD}x` }), 400, 'wrong current');
  await must(await C.A.post('/api/customer/password', { current_password: PASSWORD, new_password: `${PASSWORD}x` }), 200);
  expectStatus(await other.get('/api/customer/profile'), 401, 'other session'); fx.passA = `${PASSWORD}x`; return 'revoked';
});
await check('Session list shows the current device only with no tokens; revoke-others and revoke work', async () => {
  const second = await login('A-second', fx.emailA, fx.passA);
  const list = await must(await C.A.get('/api/customer/sessions'), 200);
  expect(list.sessions.length >= 2 && list.sessions.filter(s => s.current).length === 1, 'current flag');
  expect(!/token|ip_fingerprint|user_agent/.test(JSON.stringify(list)), 'sensitive session fields');
  await must(await C.A.post('/api/customer/sessions/revoke-others'), 200); expectStatus(await second.get('/api/customer/profile'), 401, 'second');
  const third = await login('A-third', fx.emailA, fx.passA);
  const mine = (await must(await third.get('/api/customer/sessions'), 200)).sessions.find(s => s.current);
  fx.sessionA3 = mine.id; return `${list.sessions.length} sessions`;
});
await check('Another customer cannot revoke my session', async () => expectStatus(await C.B.post(`/api/customer/sessions/${fx.sessionA3}/revoke`), 404));
await check('Password reset: generic response for known and unknown emails', async () => {
  const known = await must(await new Session('r1').post('/api/auth/password-reset/request', { email: fx.emailB }), 202);
  const unknown = await must(await new Session('r2').post('/api/auth/password-reset/request', { email: `nobody.${RUN.toLowerCase()}@security-test.invalid` }), 202);
  expect(known.message === unknown.message && known.delivery_configured === false, 'responses differ'); return 'identical';
});
await check('Password reset: token works once, expires sessions, and is never stored in clear', async () => {
  await new Promise(r => setTimeout(r, 300));
  const log = fs.readFileSync(process.env.MGT_API_LOG, 'utf8');
  const m = [...log.matchAll(new RegExp(`password reset link for ${fx.emailB.replace(/[.]/g, '\\.')}: /sign-in\\?reset=([A-Za-z0-9_-]+)`, 'g'))].pop();
  expect(m, 'dev reset link not logged (start the API with MGT_DEV_LOG_PASSWORD_RESET_LINKS=true)');
  const token = m[1];
  const stored = await admin.query(`SELECT count(*)::int n FROM public.auth_password_reset_tokens WHERE token_hash=$1`, [token]); expect(stored.rows[0].n === 0, 'clear token stored');
  expectStatus(await new Session('rc').post('/api/auth/password-reset/confirm', { token, new_password: 'short' }), 400, 'weak');
  await must(await new Session('rc').post('/api/auth/password-reset/confirm', { token, new_password: `${PASSWORD}reset` }), 200);
  expectStatus(await C.B.get('/api/customer/profile'), 401, 'old session');
  expectStatus(await new Session('rc2').post('/api/auth/password-reset/confirm', { token, new_password: `${PASSWORD}again` }), 400, 'reuse');
  C.B = await login('custB', fx.emailB, `${PASSWORD}reset`); return 'single use';
});
await check('Password reset requests are rate limited', async () => {
  let last; for (let i = 0; i < 7; i++) last = await new Session('rl').post('/api/auth/password-reset/request', { email: `ratelimit.${RUN.toLowerCase()}@security-test.invalid` });
  return expectStatus(last, 429);
});

// ================================================================ B. bookings
group('bookings');
await check('Bookings created through the existing booking engine', async () => {
  fx.b1 = await book(C.A); fx.b2 = await book(C.A); fx.b3 = await book(C.A); fx.b4 = await book(C.A); fx.bPaid = await book(C.A);
  fx.bClean = await book(C.A, 'cleaning', { address_id: fx.addrA }); fx.bComm = await book(C.Biz, 'commercial', { address_id: (await must(await C.Biz.post('/api/customer/addresses', { label: 'Site', address: { line1: 'Biz Park', area: 'Upper Hill', city: 'Nairobi', premises_type: 'commercial' }, zone_id: fx.zone }), 201)).address.id });
  fx.bB = await book(C.B);
  const count = (await admin.query(`SELECT count(*)::int n FROM public.bookings WHERE customer_id=$1`, [fx.custA])).rows[0].n; expect(count === 6, `count ${count}`);
  return '6 for A';
});
await check('Booking list: canonical filters, counts and pagination', async () => {
  const all = await must(await C.A.get('/api/customer/bookings?page_size=4'), 200);
  expect(all.total === 6 && all.bookings.length === 4 && all.status_counts.requested === 6, `all ${JSON.stringify({ t: all.total, l: all.bookings.length })}`);
  const p2 = await must(await C.A.get('/api/customer/bookings?page_size=4&page=2'), 200); expect(p2.bookings.length === 2, 'page 2');
  const req = await must(await C.A.get('/api/customer/bookings?status=requested'), 200); expect(req.total === 6, 'requested');
  const can = await must(await C.A.get('/api/customer/bookings?status=cancelled'), 200); expect(can.total === 0, 'cancelled');
  expectStatus(await C.A.get('/api/customer/bookings?status=hacked'), 400, 'bad filter');
  expect(all.bookings[0].service_category !== undefined && all.bookings[0].fulfilment_mode, 'fields');
  return `${all.total} total`;
});
await check('Booking detail returns server-decided actions and documents', async () => {
  const d = await must(await C.A.get(`/api/customer/bookings/${fx.b1.id}`), 200);
  expect(d.actions.cancel.allowed === true && d.actions.modify.fields.includes('customer_notes') && !d.actions.modify.fields.includes('address_id'), JSON.stringify(d.actions));
  expect(d.documents.booking_confirmation && d.tracking && d.tracking.eta === null, 'documents/tracking'); return 'actions ok';
});
await check('Modify instructions on an eligible booking (persisted, audited, timeline event)', async () => {
  await must(await C.A.patch(`/api/customer/bookings/${fx.b1.id}`, { customer_notes: 'Please use fragrance-free detergent' }), 200);
  const row = (await admin.query(`SELECT customer_notes FROM public.bookings WHERE id=$1`, [fx.b1.id])).rows[0]; expect(row.customer_notes === 'Please use fragrance-free detergent', 'not saved');
  const aud = (await admin.query(`SELECT count(*)::int n FROM public.audit_events WHERE action='booking.modified' AND entity_id=$1`, [fx.b1.id])).rows[0].n; expect(aud === 1, 'audit');
  const d = await must(await C.A.get(`/api/customer/bookings/${fx.b1.id}`), 200); expect(d.timeline.some(t => t.display_status === 'Booking details updated'), 'timeline'); return 'ok';
});
await check('Address change refused for a drop-off booking; allowed for an on-site booking with an owned address', async () => {
  expectStatus(await C.A.patch(`/api/customer/bookings/${fx.b1.id}`, { address_id: fx.addrA }), 409, 'dropoff');
  await must(await C.A.patch(`/api/customer/bookings/${fx.bClean.id}`, { address_id: fx.addrA2 }), 200, 'onsite');
  expectStatus(await C.A.patch(`/api/customer/bookings/${fx.bClean.id}`, { address_id: fx.addrB }), 404, 'foreign address');
  expectStatus(await C.A.patch(`/api/customer/bookings/${fx.bClean.id}`, { address_id: fx.addrA3 }), 404, 'archived address');
  return 'rules applied';
});
await check('Customer cannot alter financial or status fields through modification', async () => {
  await must(await C.A.patch(`/api/customer/bookings/${fx.b2.id}`, { customer_notes: 'x', estimated_total: '1.00', status: 'confirmed' }), 200);
  const row = (await admin.query(`SELECT estimated_total::text,status FROM public.bookings WHERE id=$1`, [fx.b2.id])).rows[0];
  expect(row.estimated_total === '480.00' && row.status === 'requested', JSON.stringify(row));
  const r = await sql({ context: 'customer', customer_id: fx.custA, user_id: fx.userA }, `UPDATE public.bookings SET estimated_total=1 WHERE id=$1`, [fx.b2.id]); expect(!r.ok, 'db allowed'); return 'server price kept (480.00)';
});
await check('Cancellation preview explains implications without fabricating fees', async () => {
  const c = await must(await C.A.get(`/api/customer/bookings/${fx.b3.id}/cancellation`), 200);
  expect(c.eligible === true && c.implications.cancellation_fee === null && c.implications.payments_recorded.length === 0, JSON.stringify(c)); return 'eligible, no fee';
});
await check('Cancelling a requested booking persists, keeps the record and notifies once', async () => {
  await must(await C.A.post(`/api/customer/bookings/${fx.b3.id}/cancel`, { reason: 'Plans changed' }), 200);
  expectStatus(await C.A.post(`/api/customer/bookings/${fx.b3.id}/cancel`, {}), 409, 'second cancel');
  const row = (await admin.query(`SELECT status FROM public.bookings WHERE id=$1`, [fx.b3.id])).rows[0]; expect(row.status === 'cancelled', 'status');
  const n = (await admin.query(`SELECT count(*)::int n FROM public.notifications WHERE customer_id=$1 AND template_code='booking_cancelled' AND payload->>'booking_id'=$2`, [fx.custA, fx.b3.id])).rows[0].n; expect(n === 1, `notifications ${n}`);
  return 'cancelled once';
});
await check('Cancelling a confirmed booking closes its unstarted service order and releases capacity', async () => {
  const conf = await must(await S.bm.post(`/api/admin/bookings/${fx.b4.id}/confirm`), 201); fx.order4 = conf.service_order.id;
  const slotBefore = (await admin.query(`SELECT reserved FROM public.service_capacity_slots s JOIN public.bookings b ON b.capacity_slot_id=s.id WHERE b.id=$1`, [fx.b4.id])).rows[0].reserved;
  await must(await C.A.post(`/api/customer/bookings/${fx.b4.id}/cancel`), 200);
  const o = (await admin.query(`SELECT status FROM public.service_orders WHERE id=$1`, [fx.order4])).rows[0].status;
  const slotAfter = (await admin.query(`SELECT reserved FROM public.service_capacity_slots s JOIN public.bookings b ON b.capacity_slot_id=s.id WHERE b.id=$1`, [fx.b4.id])).rows[0].reserved;
  const legs = (await admin.query(`SELECT array_agg(DISTINCT status) s FROM public.fulfilment_legs WHERE service_order_id=$1`, [fx.order4])).rows[0].s;
  expect(o === 'cancelled' && slotAfter === slotBefore - 1 && legs.join() === 'cancelled', `order ${o} slot ${slotBefore}->${slotAfter} legs ${legs}`); return 'order cancelled, slot released';
});
await check('Booking with a recorded payment must be cancelled through support (refund assessed by finance)', async () => {
  const conf = await must(await S.bm.post(`/api/admin/bookings/${fx.bPaid.id}/confirm`), 201); fx.orderPaid = conf.service_order.id;
  fx.invPaid = (await must(await S.super.post('/api/admin/invoices', { service_order_id: fx.orderPaid }), 201)).invoice;
  fx.payPaid = (await must(await C.A.post('/api/customer/payments', { invoice_id: fx.invPaid.id, idempotency_key: randomUUID() }), 201)).payment;
  await must(await callback({ event_id: `${RUN}-evt-paid`, payment_id: fx.payPaid.id, status: 'succeeded', amount: fx.payPaid.amount, currency: fx.payPaid.currency, provider_reference: `${RUN}-ref-paid` }), 200, 'callback');
  const c = await must(await C.A.get(`/api/customer/bookings/${fx.bPaid.id}/cancellation`), 200);
  expect(!c.eligible && c.route === 'support' && c.implications.payments_recorded.length === 1, JSON.stringify(c));
  const r = await C.A.post(`/api/customer/bookings/${fx.bPaid.id}/cancel`); expectStatus(r, 409); expect(r.body.error?.code === 'cancellation_requires_support', 'code');
  return 'routed to support';
});

// ================================================================ C. tracking
group('tracking');
await check('Laundry tracking shows recorded operational milestones in order, with weight', async () => {
  const conf = await must(await S.bm.post(`/api/admin/bookings/${fx.b1.id}/confirm`), 201); fx.order1 = conf.service_order.id;
  const job = (await admin.query(`SELECT id FROM public.laundry_jobs WHERE service_order_id=$1`, [fx.order1])).rows[0].id; fx.job1 = job;
  await admin.query(`UPDATE public.laundry_jobs SET measured_weight_kg=4.2 WHERE id=$1`, [job]);
  for (const s of ['inspection', 'sorting', 'washing', 'drying', 'finishing', 'quality_check']) await must(await S.bm.patch(`/api/ops/laundry/${job}/status`, { status: s, reason: `${RUN} INTERNAL staff note ${s}` }), 200, s);
  const t = await must(await C.A.get(`/api/customer/bookings/${fx.b1.id}/tracking`), 200);
  const labels = t.timeline.map(x => x.display_status);
  for (const l of ['Request received', 'Booking confirmed', 'Items received for processing', 'Intake inspection', 'Sorting and preparation', 'Washing', 'Drying', 'Ironing and finishing', 'Quality control']) expect(labels.includes(l), `missing ${l}`);
  const times = t.timeline.map(x => new Date(x.created_at).getTime()); expect(times.every((v, i) => i === 0 || v >= times[i - 1]), 'order');
  expect(String(t.tracking.intake?.measured_weight_kg) === '4.200', `weight ${t.tracking.intake?.measured_weight_kg}`);
  expect(t.tracking.next_step === 'Packaging' && t.tracking.eta === null && t.tracking.live_location === false, 'next/eta');
  expect(!JSON.stringify(t).includes('INTERNAL staff note'), 'staff note leaked');
  return `${labels.length} milestones`;
});
await check('Milestone timestamps equal the recorded database events', async () => {
  const t = await must(await C.A.get(`/api/customer/bookings/${fx.b1.id}/tracking`), 200);
  const db = (await admin.query(`SELECT to_status,created_at FROM public.service_progress_events WHERE service_order_id=$1 AND source='laundry_job' AND to_status='washing'`, [fx.order1])).rows[0];
  const api = t.timeline.find(x => x.to_status === 'washing'); expect(new Date(api.created_at).getTime() === new Date(db.created_at).getTime(), 'timestamp differs'); return db.created_at.toISOString();
});
await check('Fulfilment (collection/delivery) stages and schedule appear; scheduled vs recorded distinguished', async () => {
  const leg = (await admin.query(`SELECT id FROM public.fulfilment_legs WHERE service_order_id=$1 AND leg_type='branch_pickup'`, [fx.order1])).rows[0].id;
  await must(await S.bm.patch(`/api/ops/fulfilment/${leg}/status`, { status: 'scheduled', scheduled_start: futureIso(60), scheduled_end: futureIso(61) }), 200, 'schedule');
  const t = await must(await C.A.get(`/api/customer/bookings/${fx.b1.id}/tracking`), 200);
  expect(t.fulfilment.some(f => f.leg_type === 'branch_pickup' && f.status === 'scheduled'), 'leg');
  expect(t.tracking.scheduled.some(s => s.label === 'Branch pick-up scheduled'), JSON.stringify(t.tracking.scheduled));
  expect(t.timeline.every(x => ['recorded', 'stage_when_tracking_began'].includes(x.kind)), 'kinds'); return 'scheduled separate';
});
await check('Residential cleaning tracking: team assigned, in progress, quality inspection', async () => {
  const conf = await must(await S.bm.post(`/api/admin/bookings/${fx.bClean.id}/confirm`), 201); fx.orderClean = conf.service_order.id;
  const job = (await admin.query(`SELECT id FROM public.cleaning_jobs WHERE service_order_id=$1`, [fx.orderClean])).rows[0].id;
  for (const s of ['quoted', 'scheduled', 'assigned', 'in_progress', 'quality_check']) await must(await S.bm.patch(`/api/ops/cleaning/${job}/status`, { status: s }), 200, s);
  const t = await must(await C.A.get(`/api/customer/bookings/${fx.bClean.id}/tracking`), 200);
  const labels = t.timeline.map(x => x.display_status);
  for (const l of ['Assessment', 'Visit scheduled', 'Cleaning team assigned', 'Cleaning in progress', 'Quality inspection']) expect(labels.includes(l), `missing ${l}`);
  expect(!labels.includes('Washing'), 'laundry stage forced onto cleaning'); return labels.length + ' milestones';
});
await check('Commercial cleaning tracking uses its own job record', async () => {
  const conf = await must(await S.bm.post(`/api/admin/bookings/${fx.bComm.id}/confirm`), 201);
  const seg = (await admin.query(`SELECT customer_segment FROM public.cleaning_jobs WHERE service_order_id=$1`, [conf.service_order.id])).rows[0].customer_segment; expect(seg === 'commercial', seg);
  const t = await must(await C.Biz.get(`/api/customer/bookings/${fx.bComm.id}/tracking`), 200);
  expect(t.timeline.some(x => x.display_status === 'Assessment') && t.timeline.some(x => x.display_status === 'Booking confirmed'), 'labels'); return 'commercial';
});
await check('Laundry customer notifications for real milestones (no duplicates)', async () => {
  const n = (await admin.query(`SELECT template_code,count(*)::int c FROM public.notifications WHERE customer_id=$1 AND template_code IN ('laundry_washing','booking_confirmed') GROUP BY 1`, [fx.custA])).rows;
  expect(n.find(x => x.template_code === 'laundry_washing')?.c === 1, JSON.stringify(n)); return JSON.stringify(n);
});

// ================================================================ D. finance
group('finance');
await check('Invoice list: authoritative totals, paid and outstanding computed by the server', async () => {
  fx.inv1 = (await must(await S.super.post('/api/admin/invoices', { service_order_id: fx.order1 }), 201)).invoice;
  const list = await must(await C.A.get('/api/customer/invoices'), 200);
  const paid = list.invoices.find(i => i.id === fx.invPaid.id), open = list.invoices.find(i => i.id === fx.inv1.id);
  expect(paid.outstanding_balance === '0.00' && paid.amount_paid === '480.00' && open.outstanding_balance === '480.00' && open.overdue === false, JSON.stringify({ paid, open }));
  const ov = await must(await C.A.get('/api/customer/overview'), 200);
  expect(ov.overview.outstanding_invoices === 1 && ov.overview.outstanding_balances[0].amount === '480.00', JSON.stringify(ov.overview)); return 'KES 480.00 outstanding';
});
await check('Void invoices carry no outstanding balance', async () => {
  const conf = await must(await S.bm.post(`/api/admin/bookings/${fx.b2.id}/confirm`), 201); fx.order2 = conf.service_order.id;
  const inv = (await must(await S.super.post('/api/admin/invoices', { service_order_id: fx.order2 }), 201)).invoice;
  await admin.query(`UPDATE public.invoices SET status='void' WHERE id=$1`, [inv.id]);
  const list = await must(await C.A.get('/api/customer/invoices'), 200); expect(list.invoices.find(i => i.id === inv.id).outstanding_balance === '0.00', 'void outstanding');
  const ov = await must(await C.A.get('/api/customer/overview'), 200); expect(ov.overview.outstanding_balances[0].amount === '480.00', 'overview counts void'); return 'void excluded';
});
await check('Payment detail and receipt only for confirmed payments; no provider metadata', async () => {
  const d = await must(await C.A.get(`/api/customer/payments/${fx.payPaid.id}`), 200);
  expect(d.payment.status === 'succeeded' && d.payment.receipt_available && d.payment.provider_reference === `${RUN}-ref-paid` && !('provider_metadata' in d.payment) && !('idempotency_key' in d.payment), JSON.stringify(d.payment));
  const r = await C.A.get(`/api/customer/documents/receipt/${fx.payPaid.id}`); expectStatus(r, 200);
  expect(r.headers.get('content-type').startsWith('text/html') && r.headers.get('cache-control').includes('no-store') && r.headers.get('content-security-policy').includes("default-src 'none'"), 'headers');
  expect(r.text.includes('480.00') && r.text.includes(`${RUN}-ref-paid`), 'content');
  const pending = (await must(await C.A.post('/api/customer/payments', { invoice_id: fx.inv1.id, idempotency_key: randomUUID() }), 201)).payment; fx.pending = pending;
  expectStatus(await C.A.get(`/api/customer/documents/receipt/${pending.id}`), 404, 'pending receipt');
  const list = await must(await C.A.get('/api/customer/invoices'), 200); expect(list.invoices.find(i => i.id === fx.inv1.id).outstanding_balance === '480.00', 'pending counted as paid');
  return 'receipt gated on success';
});
await check('Invoice, quote and booking documents are owner-only and escape stored text', async () => {
  await must(await C.A.patch(`/api/customer/bookings/${fx.bClean.id}`, { customer_notes: '<script>alert(1)</script>' }), 200);
  const inv = await C.A.get(`/api/customer/documents/invoice/${fx.inv1.id}`); expectStatus(inv, 200); expect(inv.text.includes('Outstanding'), 'invoice body');
  const bk = await C.A.get(`/api/customer/documents/booking/${fx.bClean.id}`); expectStatus(bk, 200); expect(!bk.text.includes('<script>'), 'unescaped');
  for (const [k, id] of [['invoice', fx.inv1.id], ['receipt', fx.payPaid.id], ['booking', fx.b1.id]]) expectStatus(await C.B.get(`/api/customer/documents/${k}/${id}`), 404, `B ${k}`);
  expectStatus(await new Session('anon').get(`/api/customer/documents/invoice/${fx.inv1.id}`), 401, 'anonymous');
  const logged = (await admin.query(`SELECT count(*)::int n FROM public.audit_events WHERE action='customer.document.viewed' AND entity_id=$1`, [fx.inv1.id])).rows[0].n; expect(logged >= 1, 'audit');
  return 'owner only';
});
await check('Refund information is visible and linked to its payment; customer cannot raise or approve refunds', async () => {
  await must(await S.fin.post(`/api/admin/payments/${fx.payPaid.id}/refunds`, { amount: '100.00', reason: `${RUN} goodwill` }), 201);
  const d = await must(await C.A.get(`/api/customer/payments/${fx.payPaid.id}`), 200); expect(d.refunds.length === 1 && d.refunds[0].amount === '100.00' && d.refunds[0].status === 'requested', 'refund');
  expectStatus(await C.A.post(`/api/admin/payments/${fx.payPaid.id}/refunds`, { amount: '1.00', reason: 'x' }), 403, 'customer refund');
  const r = await sql({ context: 'customer', customer_id: fx.custA, user_id: fx.userA }, `INSERT INTO public.refunds(payment_id,amount,reason) VALUES($1,1,'x')`, [fx.payPaid.id]); expect(!r.ok, 'db refund'); return 'read-only';
});
await check('Customer cannot mark invoices paid, change totals or payment records', async () => {
  const ctx = { context: 'customer', customer_id: fx.custA, user_id: fx.userA };
  for (const [q, p] of [[`UPDATE public.invoices SET status='paid' WHERE id=$1`, [fx.inv1.id]], [`UPDATE public.invoices SET total=1 WHERE id=$1`, [fx.inv1.id]], [`UPDATE public.payments SET status='succeeded' WHERE id=$1`, [fx.pending.id]], [`UPDATE public.payments SET provider_reference='x' WHERE id=$1`, [fx.payPaid.id]]]) {
    const r = await sql(ctx, q, p); expect(!r.ok || r.rowCount === 0, `allowed: ${q}`);
  }
  expectStatus(await C.A.patch(`/api/customer/payments/${fx.pending.id}`, { status: 'succeeded' }), [404, 405]);
  const st = (await admin.query(`SELECT status FROM public.payments WHERE id=$1`, [fx.pending.id])).rows[0].status; expect(st === 'pending', st); return 'all refused';
});

// ================================================================ E. support, complaints, rework
group('support');
await check('Support ticket with new categories; customer never sees internal priority', async () => {
  const r = await must(await C.A.post('/api/customer/support', { category: 'quotation', subject: 'Question about my quote', message: 'Can you explain the fees?' }), 201); fx.ticketA = r.ticket; expect(!('priority' in r.ticket), 'priority exposed on create');
  const list = await must(await C.A.get('/api/customer/support'), 200); expect(list.tickets.some(t => t.id === fx.ticketA.id) && !('priority' in list.tickets[0]), 'priority exposed');
  expectStatus(await C.A.post('/api/customer/support', { category: 'complaint', subject: 'abc', message: 'x' }), 400, 'complaint via generic');
  return fx.ticketA.ticket_number;
});
await check('Staff response is delivered; internal notes stay hidden; customer reply persists', async () => {
  await must(await S.support.post(`/api/ops/support/${fx.ticketA.id}/messages`, { message: `${RUN} INTERNAL ONLY`, is_internal: true }), 201);
  await must(await S.support.post(`/api/ops/support/${fx.ticketA.id}/messages`, { message: 'The fees cover collection.' }), 201);
  const v = await must(await C.A.get(`/api/customer/support/${fx.ticketA.id}`), 200);
  expect(v.messages.some(m => m.body === 'The fees cover collection.') && !JSON.stringify(v).includes('INTERNAL ONLY') && v.ticket.status === 'awaiting_customer', 'thread');
  await must(await C.A.post(`/api/customer/support/${fx.ticketA.id}/messages`, { message: 'Thanks!' }), 201);
  const n = (await admin.query(`SELECT count(*)::int n FROM public.notifications WHERE customer_id=$1 AND template_code='support_response'`, [fx.custA])).rows[0].n; expect(n === 1, `notif ${n}`); return 'thread ok';
});
await check('Complaint needs a started service; with one it is linked, prioritised by the server and auditable', async () => {
  const bNew = await book(C.A); expectStatus(await C.A.post('/api/customer/complaints', { kind: 'complaint', booking_id: bNew.id, category: 'timeliness', description: 'Late' }), 409, 'no order');
  const r = await must(await C.A.post('/api/customer/complaints', { kind: 'complaint', booking_id: fx.b1.id, category: 'damage', description: 'A shirt came back torn', requested_resolution: 'Repair or compensation', priority: 'low' }), 201);
  fx.complaint = r.complaint; fx.complaintTicket = r.ticket;
  const row = (await admin.query(`SELECT c.service_order_id,c.booking_id,t.priority,t.complaint_id FROM public.complaints c JOIN public.support_tickets t ON t.complaint_id=c.id WHERE c.id=$1`, [r.complaint.id])).rows[0];
  expect(row.service_order_id === fx.order1 && row.booking_id === fx.b1.id && row.priority === 'high', JSON.stringify(row));
  const ev = (await admin.query(`SELECT count(*)::int n FROM public.complaint_events WHERE complaint_id=$1`, [r.complaint.id])).rows[0].n; expect(ev === 1, 'event');
  return 'priority high (server rule)';
});
await check('Rework cannot be requested before the service is ready; allowed after; never auto-approved', async () => {
  expectStatus(await C.A.post('/api/customer/complaints', { kind: 'rework_request', booking_id: fx.b1.id, category: 'laundry_quality', description: 'Stains remain' }), 409, 'not ready');
  await must(await S.bm.post(`/api/ops/orders/${fx.order1}/quality`, { result: 'passed', notes: 'QC ok' }), 201, 'qc');
  await must(await S.bm.patch(`/api/ops/laundry/${fx.job1}/status`, { status: 'ready' }), 200);
  for (const s of ['scheduled', 'in_progress', 'quality_check', 'ready']) await must(await S.bm.patch(`/api/ops/orders/${fx.order1}/status`, { status: s }), 200, `order ${s}`);
  expectStatus(await C.A.post('/api/customer/complaints', { kind: 'rework_request', booking_id: fx.b1.id, category: 'cleaning_quality', description: 'x' }), 400, 'wrong family');
  const r = await must(await C.A.post('/api/customer/complaints', { kind: 'rework_request', booking_id: fx.b1.id, category: 'laundry_quality', description: 'Stains remain on the collar' }), 201); fx.rework = r.complaint;
  const tasks = (await admin.query(`SELECT count(*)::int n FROM public.rework_tasks WHERE complaint_id=$1`, [r.complaint.id])).rows[0].n; expect(tasks === 0, 'auto-approved');
  return 'pending assessment';
});
await check('Staff decisions: explanation required; rework opened only with operational authority; history kept', async () => {
  const list = await must(await S.support.get('/api/ops/complaints'), 200); expect(list.complaints.some(c => c.id === fx.rework.id), 'staff list');
  expectStatus(await S.supportOther.patch(`/api/ops/complaints/${fx.rework.id}`, { status: 'investigating' }), [403, 404], 'other branch');
  expect(!(await must(await S.supportOther.get('/api/ops/complaints'), 200)).complaints.some(c => c.id === fx.rework.id), 'other branch list');
  expectStatus(await S.support.patch(`/api/ops/complaints/${fx.rework.id}`, { status: 'resolved' }), 400, 'no note');
  await must(await S.support.patch(`/api/ops/complaints/${fx.rework.id}`, { status: 'investigating' }), 200);
  expectStatus(await S.support.patch(`/api/ops/complaints/${fx.rework.id}`, { status: 'resolved', customer_note: 'We will rewash.', open_rework: true }), 403, 'support cannot open rework');
  const r = await must(await S.bm.patch(`/api/ops/complaints/${fx.rework.id}`, { status: 'resolved', customer_note: 'We will rewash the shirt at no cost.', open_rework: true }), 200);
  expect(r.rework && r.rework.status === 'open', 'rework');
  const c = (await must(await C.A.get('/api/customer/complaints'), 200)).complaints.find(x => x.id === fx.rework.id);
  expect(c.status === 'resolved' && c.resolution === 'We will rewash the shirt at no cost.' && c.rework_status === 'open', JSON.stringify(c));
  const t = await must(await C.A.get(`/api/customer/support/${c.ticket_id}`), 200); expect(t.complaint.history.length === 3, `history ${t.complaint.history.length}`);
  expectStatus(await S.bm.patch(`/api/ops/complaints/${fx.rework.id}`, { status: 'investigating' }), 409, 'invalid transition');
  return 'resolved with rework';
});
await check('Customer cannot change complaint status or resolution directly', async () => {
  const r = await sql({ context: 'customer', customer_id: fx.custA, user_id: fx.userA }, `UPDATE public.complaints SET status='resolved',resolution='mine' WHERE id=$1`, [fx.complaint.id]);
  expect(!r.ok || r.rowCount === 0, 'allowed'); return r.ok ? '0 rows' : r.code;
});
await check('Account closure request recorded once with retention notice', async () => {
  const r = await must(await C.B.post('/api/customer/account/closure-request', { reason: 'Moving abroad' }), 201);
  expect(r.ticket.request_type === 'account_closure' && /kept/.test(r.retention_note), 'ticket');
  expectStatus(await C.B.post('/api/customer/account/closure-request', {}), 409, 'duplicate');
  const st = (await admin.query(`SELECT status FROM public.customers WHERE id=$1`, [fx.custB])).rows[0].status; expect(st === 'active', 'closed immediately'); return 'request only';
});

// ================================================================ F. notifications, dashboard, reviews
group('notifications');
await check('Notifications are scoped, linkable and can be marked read (single and all)', async () => {
  const n = await must(await C.A.get('/api/customer/notifications'), 200);
  expect(n.notifications.length > 0 && n.unread_count > 0, 'none');
  expect(n.notifications.every(x => !('internal_note' in x.payload) && !('password' in x.payload)), 'payload');
  await must(await C.A.post(`/api/customer/notifications/${n.notifications[0].id}/read`), 200);
  expectStatus(await C.B.post(`/api/customer/notifications/${n.notifications[1].id}/read`), 404, 'B marks A');
  await must(await C.A.post('/api/customer/notifications/read-all'), 200);
  const after = await must(await C.A.get('/api/customer/notifications?unread=true'), 200); expect(after.unread_count === 0 && after.notifications.length === 0, 'unread left');
  return `${n.notifications.length} notifications`;
});
await check('Complaint status change notified the customer', async () => {
  const n = (await admin.query(`SELECT count(*)::int n FROM public.notifications WHERE customer_id=$1 AND template_code='complaint_status_changed'`, [fx.custA])).rows[0].n; expect(n === 2, `count ${n}`); return n;
});
group('dashboard');
await check('Overview counts come from records (cancelled not active) with greeting and upcoming services', async () => {
  const o = await must(await C.A.get('/api/customer/overview'), 200);
  const db = (await admin.query(`SELECT count(*) FILTER (WHERE status IN ('draft','requested','assessment','quote_issued','awaiting_approval','confirmed','in_service'))::int active FROM public.bookings WHERE customer_id=$1`, [fx.custA])).rows[0].active;
  expect(o.overview.active_bookings === db && o.customer.preferred_name === 'Amina', JSON.stringify({ o: o.overview.active_bookings, db, n: o.customer }));
  expect(Array.isArray(o.upcoming) && o.upcoming.every(u => u.actions && 'cancel' in u.actions), 'upcoming');
  expect(o.overview.open_support_requests >= 2, 'support count'); return `${db} active`;
});
await check('Recent activity is the customer\'s own, newest first, with links', async () => {
  const a = await must(await C.A.get('/api/customer/activity'), 200);
  expect(a.activity.length > 5 && a.activity.every(x => x.section && x.ref_id), 'shape');
  const t = a.activity.map(x => new Date(x.at).getTime()); expect(t.every((v, i) => i === 0 || v <= t[i - 1]), 'order');
  const b = await must(await C.B.get('/api/customer/activity'), 200); expect(!b.activity.some(x => x.ref_id === fx.b1.id), 'leak'); return `${a.activity.length} items`;
});
await check('Business account sees its own business name in the overview', async () => {
  const o = await must(await C.Biz.get('/api/customer/overview'), 200); expect(o.customer.customer_type === 'business' && /Offices Kenya Ltd/.test(o.customer.business_name), JSON.stringify(o.customer)); return o.customer.business_name;
});
await check('Completed service can be reviewed once; not before completion', async () => {
  expectStatus(await C.A.post(`/api/customer/bookings/${fx.b1.id}/review`, { rating: 5 }), 409, 'not complete');
  await must(await S.bm.patch(`/api/ops/laundry/${fx.job1}/status`, { status: 'released' }), 200);
  const legs = (await admin.query(`SELECT id,status FROM public.fulfilment_legs WHERE service_order_id=$1`, [fx.order1])).rows;
  for (const l of legs) await stepSql('fulfilment_legs', l.id, l.status === 'scheduled' ? ['assigned', 'en_route', 'arrived', 'completed'] : ['scheduled', 'assigned', 'en_route', 'arrived', 'completed']);
  await must(await S.bm.patch(`/api/ops/orders/${fx.order1}/status`, { status: 'completed' }), 200, 'complete');
  expectStatus(await C.A.post(`/api/customer/bookings/${fx.b1.id}/review`, { rating: 9 }), 400, 'bad rating');
  await must(await C.A.post(`/api/customer/bookings/${fx.b1.id}/review`, { rating: 4, comments: 'Good' }), 201);
  expectStatus(await C.A.post(`/api/customer/bookings/${fx.b1.id}/review`, { rating: 5 }), 409, 'twice');
  expectStatus(await C.B.post(`/api/customer/bookings/${fx.b1.id}/review`, { rating: 1 }), 404, 'B reviews A');
  const t = await must(await C.A.get(`/api/customer/bookings/${fx.b1.id}/tracking`), 200); expect(t.timeline.some(x => x.display_status === 'Delivered' || x.display_status === 'Branch pick-up completed'), 'completion milestone');
  return 'one review';
});

// ================================================================ G. isolation and authorization
group('isolation');
const deny = async (label, r, allowed = [403, 404]) => { expectStatus(r, allowed, label); return `HTTP ${r.status}`; };
await check('B cannot read A\'s booking, tracking or cancellation preview', async () => { for (const p of [`/api/customer/bookings/${fx.b1.id}`, `/api/customer/bookings/${fx.b1.id}/tracking`, `/api/customer/bookings/${fx.b1.id}/cancellation`]) await deny(p, await C.B.get(p)); return '404'; });
await check('B cannot read A\'s invoice, payment or documents', async () => { for (const p of [`/api/customer/invoices/${fx.inv1.id}`, `/api/customer/payments/${fx.payPaid.id}`, `/api/customer/documents/quote/${fx.b1.id}`]) await deny(p, await C.B.get(p)); return '404'; });
await check('B cannot read A\'s support ticket or post into it', async () => { await deny('get', await C.B.get(`/api/customer/support/${fx.ticketA.id}`)); await deny('post', await C.B.post(`/api/customer/support/${fx.ticketA.id}/messages`, { message: 'hi' })); return '404'; });
await check('B cannot change, default or remove A\'s address', async () => {
  await deny('put', await C.B.put(`/api/customer/addresses/${fx.addrA}`, { label: 'x', address: { line1: 'a', area: 'b', city: 'c' } }));
  await deny('default', await C.B.post(`/api/customer/addresses/${fx.addrA}/default`)); await deny('archive', await C.B.post(`/api/customer/addresses/${fx.addrA}/archive`)); return '404';
});
await check('B cannot modify, cancel or complain about A\'s booking with a guessed id', async () => {
  await deny('patch', await C.B.patch(`/api/customer/bookings/${fx.bClean.id}`, { customer_notes: 'x' })); await deny('cancel', await C.B.post(`/api/customer/bookings/${fx.bClean.id}/cancel`));
  await deny('complaint', await C.B.post('/api/customer/complaints', { kind: 'complaint', booking_id: fx.b1.id, category: 'other', description: 'x' }));
  await deny('ticket link', await C.B.post('/api/customer/support', { category: 'general', subject: 'abc', message: 'x', booking_id: fx.b1.id }));
  const notes = (await admin.query(`SELECT customer_notes FROM public.bookings WHERE id=$1`, [fx.bClean.id])).rows[0].customer_notes; expect(notes !== 'x', 'changed'); return 'refused';
});
await check('B cannot approve A\'s quotation', async () => {
  const q = await must(await C.A.post('/api/customer/quotes', { service_id: fx.laundry, fulfilment_mode: 'branch_dropoff', branch_id: fx.branch, scope: { note: 'q' } }), 201);
  await must(await S.bm.post(`/api/admin/quotes/${q.quote.id}/revision`, { subtotal: '500.00', total: '500.00', change_reason: 'fixture' }), 201);
  await deny('decision', await C.B.post(`/api/customer/quotes/${q.quote.id}/decision`, { decision: 'approved' }));
  const doc = await C.A.get(`/api/customer/documents/quote/${q.quote.id}`); expectStatus(doc, 200, 'owner doc'); await deny('doc', await C.B.get(`/api/customer/documents/quote/${q.quote.id}`));
  const st = (await admin.query(`SELECT status FROM public.quotes WHERE id=$1`, [q.quote.id])).rows[0].status; expect(st === 'awaiting_approval', st);
  await must(await C.A.post(`/api/customer/quotes/${q.quote.id}/decision`, { decision: 'declined' }), 200, 'A declines'); return 'B refused, A declined';
});
await check('Customers cannot reach staff or admin endpoints', async () => {
  for (const [m, p, b] of [['GET', '/api/ops/complaints'], ['PATCH', `/api/ops/complaints/${fx.complaint.id}`, { status: 'resolved', customer_note: 'x' }], ['GET', '/api/admin/finance'], ['GET', '/api/ops/support'], ['POST', '/api/admin/invoices', { service_order_id: fx.order1 }]])
    await deny(p, await C.A.req(m, p, b), [403]);
  return '403';
});
await check('Customer cannot change account permissions or impersonate staff', async () => {
  const r = await sql({ context: 'customer', customer_id: fx.custA, user_id: fx.userA }, `UPDATE public.auth_users SET account_type='staff' WHERE id=$1`, [fx.userA]); expect(!r.ok, 'changed');
  const r2 = await sql({ context: 'customer', customer_id: fx.custA, user_id: fx.userA }, `INSERT INTO public.staff_user_roles(staff_id,role_id) VALUES($1,$2)`, [fx.super.staff_id, (await admin.query(`SELECT id FROM public.staff_roles WHERE code='SUPER_ADMIN'`)).rows[0].id]); expect(!r2.ok, 'role');
  return `${r.code}/${r2.code}`;
});
await check('RLS: customer context sees only own progress, complaint history and reviews', async () => {
  const ctxB = { context: 'customer', customer_id: fx.custB, user_id: (await admin.query(`SELECT id FROM public.auth_users WHERE customer_id=$1`, [fx.custB])).rows[0].id };
  for (const t of ['service_progress_events', 'complaint_events', 'complaints', 'customer_reviews', 'rework_tasks']) {
    const r = await sql(ctxB, `SELECT count(*)::int n FROM public.${t} x WHERE ${t === 'service_progress_events' || t === 'rework_tasks' ? `x.service_order_id='${fx.order1}'` : t === 'customer_reviews' ? `x.service_order_id='${fx.order1}'` : `x.customer_id='${fx.custA}'`}`);
    expect(r.ok && r.rows[0].n === 0, `${t}: ${JSON.stringify(r)}`);
  }
  const ins = await sql(ctxB, `INSERT INTO public.complaint_events(complaint_id,customer_id,to_status,actor_type,actor_user_id) VALUES($1,$2,'open','customer',$3)`, [fx.complaint.id, fx.custA, ctxB.user_id]); expect(!ins.ok, 'insert other');
  const upd = await sql({ context: 'staff', staff_id: fx.bm.staff_id }, `UPDATE public.service_progress_events SET to_status='closed' WHERE service_order_id=$1`, [fx.order1]); expect(!upd.ok, 'progress mutable');
  return 'isolated, append-only';
});
await check('Anonymous requests to every new endpoint are refused', async () => {
  const anon = new Session('anon');
  for (const p of ['/api/customer/overview', '/api/customer/activity', '/api/customer/sessions', '/api/customer/complaints', `/api/customer/payments/${fx.payPaid.id}`]) expectStatus(await anon.get(p), 401, p);
  return '401';
});
await check('Cross-origin state change refused', async () => expectStatus(await C.A.req('POST', `/api/customer/bookings/${fx.bClean.id}/cancel`, {}, { origin: 'https://evil.example' }), 403));

// ---------------------------------------------------------------- fixture retirement
// The synthetic branch is deactivated (not deleted) so later suites that pick "the first branch
// offering a service" on the same disposable database are not affected by this run's price book.
group('teardown');
await check('synthetic branch, price book and slots retired (rows kept)', async () => {
  await admin.query(`UPDATE public.branch_service_availability SET is_enabled=false WHERE branch_id=ANY($1::uuid[])`, [[fx.branch, fx.otherBranch]]);
  await admin.query(`UPDATE public.price_books SET status='retired' WHERE code=$1`, [`${RUN}-PB`]);
  await admin.query(`UPDATE public.service_capacity_slots SET status='closed' WHERE branch_id=ANY($1::uuid[]) AND status='open'`, [[fx.branch, fx.otherBranch]]);
  await admin.query(`UPDATE public.branches SET is_active=false WHERE id=ANY($1::uuid[])`, [[fx.branch, fx.otherBranch]]);
  return 'retired';
});

// ---------------------------------------------------------------- summary
const pass = results.filter(r => r.status === 'PASS').length, fail = results.length - pass;
console.log(`\nPhase 6 customer portal suite ${RUN}: ${pass} passed, ${fail} failed, ${results.length} total`);
if (process.env.MGT_PHASE6_RESULTS) fs.writeFileSync(process.env.MGT_PHASE6_RESULTS, JSON.stringify({ run: RUN, api: API, finished_at: new Date().toISOString(), pass, fail, results }, null, 2));
await admin.end(); await app.end();
process.exit(fail ? 1 : 0);
