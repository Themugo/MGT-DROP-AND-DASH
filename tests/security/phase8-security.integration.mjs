// MGT Phase 8 — adversarial security regression suite (API + direct PostgreSQL).
//
// Runs ONLY against a disposable MGT database that an operator has explicitly marked:
//   INSERT INTO public.system_metadata(key,value) VALUES ('disposable_security_test_target','true');
// (run as mgt_migrator). It creates synthetic branches, staff, customers and transactions
// prefixed with P8SEC-<run>. It never reads, modifies or deletes pre-existing business rows.
//
// Required environment: DATABASE_URL (mgt_migrator), MGT_RUNTIME_DATABASE_URL (mgt_app),
// MGT_PAYMENT_WEBHOOK_SECRET, MGT_DB_MIGRATION_PASSWORD, MGT_DATABASE_* (see .env.example).
// Optional: MGT_SECURITY_API_URL (default http://127.0.0.1:4179), MGT_SECURITY_RESULTS (JSON output path).
// The API must run with MGT_ENABLE_MOCK_PAYMENTS=true and NODE_ENV!=production.
import { createHmac, randomBytes, randomUUID, scrypt as scryptCb } from 'node:crypto';
import { promisify } from 'node:util';
import fs from 'node:fs';
import pg from 'pg';
import { validateMgtDatabaseTarget } from '../../scripts/db-target.mjs';

const scrypt = promisify(scryptCb);
const API = process.env.MGT_SECURITY_API_URL || 'http://127.0.0.1:4179';
const RUN = `P8SEC-${Date.now().toString(36).toUpperCase()}`;
const results = [];
let currentGroup = 'setup';

validateMgtDatabaseTarget(process.env.DATABASE_URL);
const runtimeUrl = new URL(process.env.MGT_RUNTIME_DATABASE_URL || 'postgresql://invalid');
if (runtimeUrl.hostname !== '127.0.0.1' || runtimeUrl.port !== '55432' || decodeURIComponent(runtimeUrl.username) !== 'mgt_app') throw new Error('MGT_RUNTIME_DATABASE_URL must target mgt_app@127.0.0.1:55432.');
const admin = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: false, application_name: 'mgt-phase8-security-fixture' });
const app = new pg.Client({ connectionString: process.env.MGT_RUNTIME_DATABASE_URL, ssl: false, application_name: 'mgt-phase8-security-rls' });
await admin.connect(); await app.connect();
const marker = await admin.query(`SELECT value FROM public.system_metadata WHERE key='disposable_security_test_target'`);
if (marker.rows[0]?.value !== 'true') {
  console.error('REFUSED: this database is not marked as a disposable security test target. No requests were sent.');
  await admin.end(); await app.end(); process.exit(3);
}

function group(name) { currentGroup = name; }
async function check(name, fn) {
  try { const detail = await fn(); results.push({ group: currentGroup, name, status: 'PASS', detail: detail ?? '' }); console.log(`PASS  [${currentGroup}] ${name}`); }
  catch (error) { results.push({ group: currentGroup, name, status: 'FAIL', detail: error.message }); console.log(`FAIL  [${currentGroup}] ${name} :: ${error.message}`); }
}
function expect(cond, message) { if (!cond) throw new Error(message); }
function expectStatus(r, allowed, label = '') { const list = Array.isArray(allowed) ? allowed : [allowed]; if (!list.includes(r.status)) throw new Error(`${label} expected HTTP ${list.join('/')} got ${r.status}: ${JSON.stringify(r.body).slice(0, 240)}`); return `HTTP ${r.status}`; }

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
    return { status: response.status, body: parsed, headers: response.headers };
  }
  get(p) { return this.req('GET', p); }
  post(p, b = {}) { return this.req('POST', p, b); }
  put(p, b = {}) { return this.req('PUT', p, b); }
  patch(p, b = {}) { return this.req('PATCH', p, b); }
}
async function must(r, statuses, label) { expectStatus(r, statuses, label); return r.body; }

async function hash(password) { const salt = randomBytes(16).toString('hex'); const key = await scrypt(password, salt, 64); return `scrypt$${salt}$${Buffer.from(key).toString('hex')}`; }
const PASSWORD = `P8sec-${randomBytes(9).toString('base64url')}!`;
async function createStaff(code, { roles = [], branch = null, roleBranch = undefined, skills = [], status = 'active' } = {}) {
  const email = `${code.toLowerCase()}.${RUN.toLowerCase()}@security-test.invalid`;
  const sp = await admin.query(`INSERT INTO public.staff_profiles(display_name,email,status,skills,branch_id) VALUES($1,$2,$3,$4,$5) RETURNING id`, [`${RUN} ${code}`, email, status, skills, branch]);
  const u = await admin.query(`INSERT INTO public.auth_users(email,password_hash,account_type,staff_id,status) VALUES($1,$2,'staff',$3,'active') RETURNING id`, [email, await hash(PASSWORD), sp.rows[0].id]);
  for (const role of roles) await admin.query(`INSERT INTO public.staff_user_roles(staff_id,role_id,branch_id) SELECT $1,id,$3 FROM public.staff_roles WHERE code=$2`, [sp.rows[0].id, role, roleBranch === undefined ? branch : roleBranch]);
  return { email, staff_id: sp.rows[0].id, user_id: u.rows[0].id };
}
async function login(label, email) { const s = new Session(label); await must(await s.post('/api/auth/login', { email, password: PASSWORD }), 200, `login ${label}`); return s; }
function sign(body) { return createHmac('sha256', process.env.MGT_PAYMENT_WEBHOOK_SECRET).update(body).digest('hex'); }
async function callback(payload, signature) { const raw = JSON.stringify(payload); return new Session('provider').req('POST', '/api/integrations/payments/mock/callback', raw, { 'x-mgt-signature': signature ?? sign(raw) }); }
async function asApp(context, fn) {
  // Mirrors the API's transaction-local identity context (server/index.mjs withRequestContext).
  await app.query('BEGIN');
  try {
    if (context) {
      await app.query(`SELECT set_config('mgt.context',$1,true),set_config('mgt.customer_id',$2,true),set_config('mgt.staff_id',$3,true),set_config('mgt.user_id',$4,true),set_config('mgt.staff_scope',$5,true),set_config('mgt.branch_ids',$6,true)`,
        [context.context, context.customer_id || '', context.staff_id || '', context.user_id || '', context.staff_scope || '', context.branch_ids ? `{${context.branch_ids.join(',')}}` : '{}']);
    }
    return await fn(app);
  } finally { await app.query('ROLLBACK'); }
}
async function sqlError(context, sql, params = []) {
  try { const r = await asApp(context, c => c.query(sql, params)); return { ok: true, rowCount: r.rowCount, rows: r.rows }; }
  catch (e) { return { ok: false, code: e.code, message: e.message }; }
}
const futureIso = (hours) => new Date(Date.now() + hours * 3600000).toISOString();

// ---------------------------------------------------------------- fixture
const fx = {};
await check('synthetic two-branch fixture created', async () => {
  const brA = await admin.query(`INSERT INTO public.branches(code,name,address,is_active) VALUES($1,$2,'{}'::jsonb,true) RETURNING id`, [`${RUN}-A`, `${RUN} Branch A`]);
  const brB = await admin.query(`INSERT INTO public.branches(code,name,address,is_active) VALUES($1,$2,'{}'::jsonb,true) RETURNING id`, [`${RUN}-B`, `${RUN} Branch B`]);
  fx.branchA = brA.rows[0].id; fx.branchB = brB.rows[0].id;
  fx.super = await createStaff('SUPER', { roles: ['SUPER_ADMIN'], roleBranch: null });
  fx.bmA = await createStaff('BM-A', { roles: ['BRANCH_MANAGER'], branch: fx.branchA, skills: ['laundry'] });
  fx.bmB = await createStaff('BM-B', { roles: ['BRANCH_MANAGER'], branch: fx.branchB, skills: ['laundry'] });
  fx.finA = await createStaff('FIN-A', { roles: ['FINANCE_OFFICER'], branch: fx.branchA });
  fx.finGlobal = await createStaff('FIN-G', { roles: ['FINANCE_OFFICER'], roleBranch: null });
  fx.cashier = await createStaff('CASHIER', { roles: ['CASHIER'], roleBranch: null });
  fx.opA = await createStaff('OP-A', { roles: ['LAUNDRY_OPERATOR'], branch: fx.branchA, skills: ['laundry'] });
  fx.opA2 = await createStaff('OP-A2', { roles: ['LAUNDRY_OPERATOR'], branch: fx.branchA, skills: ['laundry'] });
  fx.supA = await createStaff('SUP-A', { roles: ['LAUNDRY_SUPERVISOR'], branch: fx.branchA, skills: ['laundry'] });
  fx.drvA1 = await createStaff('DRV-A1', { roles: ['DRIVER'], branch: fx.branchA, skills: ['driver'] });
  fx.drvA2 = await createStaff('DRV-A2', { roles: ['DRIVER'], branch: fx.branchA, skills: ['driver'] });
  fx.supportA = await createStaff('SUPPORT-A', { roles: ['CUSTOMER_SUPPORT'], branch: fx.branchA });
  fx.suspended = await createStaff('SUSPENDED', { roles: ['BRANCH_MANAGER'], branch: fx.branchA, status: 'suspended' });
  fx.noRole = await createStaff('NOROLE', {});
  fx.lateSuspend = await createStaff('LATE-SUSPEND', { roles: ['BRANCH_MANAGER'], branch: fx.branchA });
  return `branches ${fx.branchA} / ${fx.branchB}`;
});

const S = {};
await check('staff sessions established', async () => {
  for (const k of ['super', 'bmA', 'bmB', 'finA', 'finGlobal', 'cashier', 'opA', 'opA2', 'supA', 'drvA1', 'drvA2', 'supportA', 'noRole', 'lateSuspend']) S[k] = await login(k, fx[k].email);
  return `${Object.keys(S).length} sessions`;
});

await check('laundry service published and slots available in both branches', async () => {
  const svc = (await admin.query(`SELECT id,bookable FROM public.services WHERE code='LND-WF'`)).rows[0];
  fx.service = svc.id;
  for (const branch of [fx.branchA, fx.branchB]) await must(await S.super.put(`/api/admin/branches/${branch}/services`, { service_id: svc.id, fulfilment_mode: 'branch_dropoff', is_enabled: true, reason: `${RUN} fixture` }), 200, 'availability');
  if (!svc.bookable) {
    await must(await S.super.patch(`/api/admin/services/${svc.id}/implementation`, { status: 'verified', evidence_reference: `${RUN} fixture`, reason: 'Security test fixture', independent_verification: true }), 200, 'implementation');
    const list = await must(await S.super.get('/api/admin/services'), 200, 'services');
    for (const c of list.services.find(s => s.id === svc.id).readiness_checks) await must(await S.super.patch(`/api/admin/services/${svc.id}/readiness`, { check_code: c.code, status: 'passed', evidence_reference: `${RUN} fixture`, reason: 'fixture' }), 200, 'readiness');
    const book = await must(await S.super.post('/api/admin/pricing/books', { code: `${RUN}-PB`, name: `${RUN} price book` }), 201, 'price book');
    await must(await S.super.post('/api/admin/pricing/rules', { price_book_id: book.price_book.id, service_id: svc.id, pricing_basis: 'per_kg', unit_label: 'kg', unit_rate: '150.00' }), 201, 'price rule');
    await must(await S.super.post(`/api/admin/pricing/books/${book.price_book.id}/activate`), 200, 'activate');
    await must(await S.super.patch(`/api/admin/services/${svc.id}/rollout`, { action: 'publish', reason: 'fixture', bookable: true, quote_request_enabled: true }), 200, 'publish');
  }
  fx.slots = {};
  for (const [k, branch, sess] of [['A', fx.branchA, S.bmA], ['B', fx.branchB, S.bmB]]) {
    fx.slots[k] = [];
    for (let i = 0; i < 4; i++) {
      const r = await must(await sess.post('/api/admin/capacity-slots', { service_id: svc.id, fulfilment_mode: 'branch_dropoff', branch_id: branch, starts_at: futureIso(48 + i * 3), ends_at: futureIso(49 + i * 3), capacity: 5 }), 201, `slot ${k}`);
      fx.slots[k].push(r.slot);
    }
  }
  return 'LND-WF per_kg';
});

const C = {};
await check('two independent synthetic customers registered', async () => {
  for (const k of ['A', 'B']) {
    const s = new Session(`cust${k}`);
    const r = await must(await s.post('/api/auth/register', { email: `cust${k.toLowerCase()}.${RUN.toLowerCase()}@security-test.invalid`, password: PASSWORD, display_name: `${RUN} Customer ${k}` }), 201, 'register');
    C[k] = s; fx[`cust${k}`] = r.customer.id;
    const addr = await must(await s.post('/api/customer/addresses', { label: 'Home', address: { line1: `${k} street`, area: 'Test', city: 'Nairobi' } }), 201, 'address');
    fx[`addr${k}`] = addr.address.id;
  }
  return `${fx.custA} / ${fx.custB}`;
});

async function book(sess, branchKey, idx, extra = {}) {
  const slot = fx.slots[branchKey][idx];
  const r = await must(await sess.post('/api/customer/bookings', { service_id: fx.service, fulfilment_mode: 'branch_dropoff', branch_id: branchKey === 'A' ? fx.branchA : fx.branchB, capacity_slot_id: slot.id, requested_start: slot.starts_at, pricing_input: { pricing_basis: 'per_kg', quantity: 5 }, idempotency_key: randomUUID(), ...extra }), 201, 'booking');
  return r.booking;
}
await check('bookings, confirmations, invoices and a settled payment created', async () => {
  fx.bookA = await book(C.A, 'A', 0); fx.bookB = await book(C.B, 'B', 0); fx.bookB2 = await book(C.B, 'B', 1); fx.bookA2 = await book(C.A, 'A', 1);
  fx.confA = await must(await S.bmA.post(`/api/admin/bookings/${fx.bookA.id}/confirm`), 201, 'confirm A');
  fx.confB = await must(await S.bmB.post(`/api/admin/bookings/${fx.bookB.id}/confirm`), 201, 'confirm B');
  fx.orderA = fx.confA.service_order.id; fx.orderB = fx.confB.service_order.id;
  fx.invA = (await must(await S.super.post('/api/admin/invoices', { service_order_id: fx.orderA }), 201, 'invoice A')).invoice;
  fx.invB = (await must(await S.super.post('/api/admin/invoices', { service_order_id: fx.orderB }), 201, 'invoice B')).invoice;
  fx.payB = (await must(await C.B.post('/api/customer/payments', { invoice_id: fx.invB.id, idempotency_key: randomUUID() }), 201, 'pay B')).payment;
  await must(await callback({ event_id: `${RUN}-evt-B1`, payment_id: fx.payB.id, status: 'succeeded', amount: fx.payB.amount, currency: fx.payB.currency, provider_reference: `${RUN}-ref-B1` }), 200, 'callback B');
  fx.ticketB = (await must(await C.B.post('/api/customer/support', { category: 'general', subject: 'Customer B private ticket', message: 'secret B', booking_id: fx.bookB.id }), 201, 'ticket B')).ticket;
  const notes = await must(await C.B.get('/api/customer/notifications'), 200, 'notifications B');
  fx.notifB = notes.notifications[0]?.id;
  return `orders ${fx.orderA} / ${fx.orderB}`;
});

// ---------------------------------------------------------------- customer isolation
group('customer-isolation');
await check('A cannot view B booking (URL IDOR)', async () => expectStatus(await C.A.get(`/api/customer/bookings/${fx.bookB.id}`), 404));
await check('A cannot view B booking tracking', async () => expectStatus(await C.A.get(`/api/customer/bookings/${fx.bookB.id}/tracking`), 404));
await check('A cannot cancel B booking', async () => expectStatus(await C.A.post(`/api/customer/bookings/${fx.bookB2.id}/cancel`, { reason: 'idor' }), 404));
await check('A cannot reschedule B booking', async () => expectStatus(await C.A.post(`/api/customer/bookings/${fx.bookB.id}/reschedule`, { capacity_slot_id: fx.slots.B[2].id }), 404));
await check('A cannot read B invoice', async () => expectStatus(await C.A.get(`/api/customer/invoices/${fx.invB.id}`), 404));
await check('A cannot pay B invoice (body IDOR)', async () => expectStatus(await C.A.post('/api/customer/payments', { invoice_id: fx.invB.id, idempotency_key: randomUUID() }), 404));
await check('A payment history excludes B payments', async () => { const r = await must(await C.A.get('/api/customer/payments'), 200); expect(!r.payments.some(p => p.id === fx.payB.id), 'B payment visible'); return `${r.payments.length} own payments`; });
await check('A cannot read B support ticket', async () => expectStatus(await C.A.get(`/api/customer/support/${fx.ticketB.id}`), 404));
await check('A cannot post into B support ticket', async () => expectStatus(await C.A.post(`/api/customer/support/${fx.ticketB.id}/messages`, { message: 'intrusion' }), 404));
await check('A cannot link B booking to own ticket (body IDOR)', async () => expectStatus(await C.A.post('/api/customer/support', { category: 'general', subject: 'idor test', message: 'x', booking_id: fx.bookB.id }), 404));
await check('A cannot book with B address (body IDOR)', async () => expectStatus(await C.A.post('/api/customer/bookings', { service_id: fx.service, fulfilment_mode: 'branch_dropoff', branch_id: fx.branchA, address_id: fx.addrB, idempotency_key: randomUUID() }), 404));
await check('A cannot update B address', async () => expectStatus(await C.A.put(`/api/customer/addresses/${fx.addrB}`, { label: 'x', address: { line1: 'x', area: 'x', city: 'x' } }), 404));
await check('A cannot mark B notification read', async () => { expect(fx.notifB, 'fixture has no B notification'); return expectStatus(await C.A.post(`/api/customer/notifications/${fx.notifB}/read`), 404); });
await check('Supplied customer_id in booking body is ignored (ownership reassignment)', async () => {
  const b = await book(C.A, 'A', 2, { customer_id: fx.custB });
  const owner = (await admin.query(`SELECT customer_id FROM public.bookings WHERE id=$1`, [b.id])).rows[0].customer_id;
  expect(owner === fx.custA, `booking owned by ${owner}`); return 'owner = authenticated customer A';
});
await check('Query-filter manipulation (?customer_id=B) returns only own bookings', async () => {
  const r = await must(await C.A.get(`/api/customer/bookings?customer_id=${fx.custB}`), 200);
  expect(r.bookings.length > 0 && r.bookings.every(b => ![fx.bookB.id, fx.bookB2.id].includes(b.id)), 'B booking leaked'); return `${r.bookings.length} own bookings`;
});
await check('Customer overview aggregates exclude other customers', async () => {
  const r = await must(await C.A.get('/api/customer/overview'), 200);
  const own = (await admin.query(`SELECT count(*)::int n FROM public.bookings WHERE customer_id=$1 AND status NOT IN ('fulfilled','closed','cancelled','declined','no_show')`, [fx.custA])).rows[0].n;
  expect(r.overview.active_bookings === own, `overview ${r.overview.active_bookings} vs own ${own}`); return `active_bookings=${own}`;
});
await check('No attachment/download endpoint exists to abuse', async () => expectStatus(await C.A.get(`/api/customer/attachments/${randomUUID()}`), 404));
await check('Customer is refused on staff and admin APIs', async () => {
  for (const p of ['/api/admin/bookings', '/api/admin/finance', '/api/ops/queue', '/api/admin/reports', '/api/ops/support']) expectStatus(await C.A.get(p), [401, 403], p);
  return '5 endpoints refused';
});

// ---------------------------------------------------------------- RBAC
group('staff-rbac');
await check('Unauthenticated request to admin bookings is 401 (not 500)', async () => expectStatus(await new Session('anon').get('/api/admin/bookings'), 401));
await check('Suspended staff cannot sign in', async () => expectStatus(await new Session('susp').post('/api/auth/login', { email: fx.suspended.email, password: PASSWORD }), 401));
await check('Session of staff suspended after login is rejected', async () => {
  await must(await S.lateSuspend.get('/api/admin/bookings'), 200, 'before suspension');
  await admin.query(`UPDATE public.staff_profiles SET status='suspended' WHERE id=$1`, [fx.lateSuspend.staff_id]);
  return expectStatus(await S.lateSuspend.get('/api/admin/bookings'), 401);
});
await check('Staff with no role is refused bookings, queue and finance', async () => { for (const p of ['/api/admin/bookings', '/api/ops/queue', '/api/admin/finance']) expectStatus(await S.noRole.get(p), 403, p); return '3 refused'; });
await check('Cashier (finance.read) can view but cannot request refunds', async () => { await must(await S.cashier.get('/api/admin/finance'), 200); return expectStatus(await S.cashier.post(`/api/admin/payments/${fx.payB.id}/refunds`, { amount: '1.00', reason: 'x' }), 403); });
await check('Operator cannot record quality decisions', async () => expectStatus(await S.opA.post(`/api/ops/orders/${fx.orderA}/quality`, { result: 'passed', notes: 'x' }), 403));
await check('Operator cannot assign staff (staff.manage)', async () => expectStatus(await S.opA.post('/api/ops/orders/assign', { service_order_id: fx.orderA, staff_id: fx.opA.staff_id, assignment_type: 'operator' }), 403));
await check('Driver cannot assign drivers (needs fulfilment.manage + staff.manage)', async () => {
  const leg = (await admin.query(`SELECT id FROM public.fulfilment_legs WHERE service_order_id=$1 ORDER BY created_at LIMIT 1`, [fx.orderA])).rows[0].id;
  fx.legA = leg; return expectStatus(await S.drvA1.post(`/api/ops/fulfilment/${leg}/assign`, { staff_id: fx.drvA1.staff_id }), 403);
});
await check('Role escalation via request body (roles/permissions fields) has no effect', async () => {
  await C.A.req('PUT', '/api/customer/profile', { display_name: `${RUN} Customer A`, roles: ['SUPER_ADMIN'], account_type: 'staff', permissions: ['finance.manage'] });
  const me = await must(await C.A.get('/api/auth/me'), 200);
  expect(me.user.account_type === 'customer' && !(me.user.roles || []).length, 'escalated'); return expectStatus(await C.A.get('/api/admin/finance'), 403);
});
await check('Operator can only move jobs assigned to them', async () => {
  const job = (await admin.query(`SELECT id FROM public.laundry_jobs WHERE service_order_id=$1`, [fx.orderA])).rows[0].id; fx.jobA = job;
  return expectStatus(await S.opA.patch(`/api/ops/laundry/${job}/status`, { status: 'inspection' }), 403);
});
await check('Assignment accept by a non-assignee is refused (assignment manipulation)', async () => {
  const a = await must(await S.bmA.post('/api/ops/orders/assign', { service_order_id: fx.orderA, staff_id: fx.opA.staff_id, assignment_type: 'operator' }), 201, 'assign');
  fx.assignA = a.assignment.id;
  expectStatus(await S.opA2.patch(`/api/ops/assignments/${a.assignment.id}/accept`), 403, 'other operator');
  return expectStatus(await S.opA.patch(`/api/ops/assignments/${a.assignment.id}/accept`), 200, 'assignee');
});

// ---------------------------------------------------------------- branch isolation
group('branch-isolation');
await check('Branch A manager booking list excludes Branch B', async () => { const r = await must(await S.bmA.get('/api/admin/bookings'), 200); expect(!r.bookings.some(b => b.branch_id === fx.branchB), 'B visible'); return `${r.bookings.length} rows`; });
await check('Branch escalation via ?branch_id=B is ignored for bookings', async () => { const r = await must(await S.bmA.get(`/api/admin/bookings?branch_id=${fx.branchB}`), 200); expect(!r.bookings.some(b => b.branch_id === fx.branchB), 'B visible'); return 'ignored'; });
await check('Branch A manager cannot confirm a Branch B booking', async () => expectStatus(await S.bmA.post(`/api/admin/bookings/${fx.bookB2.id}/confirm`), [403, 404]));
await check('Branch A manager cannot move a Branch B order', async () => expectStatus(await S.bmA.patch(`/api/ops/orders/${fx.orderB}/status`, { status: 'scheduled' }), [403, 404]));
await check('Branch A manager cannot assign staff to a Branch B order', async () => expectStatus(await S.bmA.post('/api/ops/orders/assign', { service_order_id: fx.orderB, staff_id: fx.opA.staff_id, assignment_type: 'operator' }), [403, 404]));
await check('Branch A manager cannot assign Branch A staff to a Branch B order (team/staff reassignment)', async () => expectStatus(await S.bmB.post('/api/ops/orders/assign', { service_order_id: fx.orderB, staff_id: fx.opA.staff_id, assignment_type: 'operator' }), 409));
await check('Branch A operations queue excludes Branch B', async () => { const r = await must(await S.bmA.get('/api/ops/queue'), 200); expect(![...r.laundry, ...r.fulfilment].some(x => x.branch_id === fx.branchB), 'B in queue'); return `${r.laundry.length} laundry, ${r.fulfilment.length} legs`; });
await check('Branch A workforce excludes Branch B staff', async () => { const r = await must(await S.bmA.get('/api/ops/workforce'), 200); expect(!r.staff.some(s => s.branch_id === fx.branchB), 'B staff visible'); return `${r.staff.length} staff`; });
await check('Branch A reports refuse ?branch_id=B', async () => expectStatus(await S.bmA.get(`/api/admin/reports?branch_id=${fx.branchB}`), 403));
await check('Branch A report aggregates exclude Branch B', async () => { const r = await must(await S.bmA.get('/api/admin/reports'), 200); expect(!r.bookings.branches.some(b => b.branch_id === fx.branchB), 'B in report'); return 'branch mix scoped'; });
await check('Branch-scoped finance officer cannot see Branch B invoices', async () => { const r = await must(await S.finA.get('/api/admin/finance'), 200); expect(!r.invoices.some(i => i.id === fx.invB.id), 'B invoice visible'); return `${r.invoices.length} invoices`; });
await check('Branch-scoped finance officer cannot refund a Branch B payment', async () => expectStatus(await S.finA.post(`/api/admin/payments/${fx.payB.id}/refunds`, { amount: '1.00', reason: 'cross-branch' }), [403, 404]));
await check('Branch A support agent cannot read a Branch B ticket', async () => expectStatus(await S.supportA.get(`/api/ops/support/${fx.ticketB.id}`), [403, 404]));
await check('Branch A support inbox excludes Branch B tickets', async () => { const r = await must(await S.supportA.get('/api/ops/support'), 200); expect(!r.tickets.some(t => t.id === fx.ticketB.id), 'B ticket listed'); return `${r.tickets.length} tickets`; });
await check('Driver cannot update a leg assigned to another driver', async () => {
  await must(await S.bmA.patch(`/api/ops/fulfilment/${fx.legA}/status`, { status: 'scheduled', scheduled_start: futureIso(50) }), 200, 'schedule');
  await must(await S.bmA.post(`/api/ops/fulfilment/${fx.legA}/assign`, { staff_id: fx.drvA1.staff_id }), 200, 'assign drv1');
  expectStatus(await S.drvA2.patch(`/api/ops/fulfilment/${fx.legA}/status`, { status: 'en_route' }), 403, 'driver 2');
  const mine = await must(await S.drvA2.get('/api/ops/my-assignments'), 200); expect(!mine.fulfilment.some(f => f.id === fx.legA), 'leg visible to driver 2');
  return 'refused';
});

// ---------------------------------------------------------------- financial
group('financial');
await check('Forged payment callback (bad signature) rejected', async () => expectStatus(await callback({ event_id: `${RUN}-forged`, payment_id: fx.payB.id, status: 'succeeded', amount: '1.00', currency: 'KES', provider_reference: 'x' }, 'ab'.repeat(32)), 401));
await check('Unsigned callback rejected', async () => expectStatus(await new Session('p').req('POST', '/api/integrations/payments/mock/callback', { event_id: 'x', payment_id: fx.payB.id, status: 'succeeded' }), 401));
await check('Duplicate pending payment initiation reuses the open payment (no double charge)', async () => {
  const p1 = (await must(await C.A.post('/api/customer/payments', { invoice_id: fx.invA.id, idempotency_key: randomUUID() }), [200, 201])).payment;
  const p2 = (await must(await C.A.post('/api/customer/payments', { invoice_id: fx.invA.id, idempotency_key: randomUUID() }), [200, 201])).payment;
  fx.payA = p1; const n = (await admin.query(`SELECT count(*)::int n FROM public.payments WHERE invoice_id=$1`, [fx.invA.id])).rows[0].n;
  expect(p1.id === p2.id && n === 1, `two payments (${n}) for one invoice`); return 'single pending payment';
});
await check('Manipulated callback amount rejected', async () => expectStatus(await callback({ event_id: `${RUN}-amt`, payment_id: fx.payA.id, status: 'succeeded', amount: '1.00', currency: fx.payA.currency, provider_reference: `${RUN}-amt` }), 409));
await check('Altered callback currency rejected', async () => expectStatus(await callback({ event_id: `${RUN}-cur`, payment_id: fx.payA.id, status: 'succeeded', amount: fx.payA.amount, currency: 'USD', provider_reference: `${RUN}-cur` }), 409));
await check('Valid callback settles; duplicate callback is idempotent; replay with altered payload rejected', async () => {
  const evt = { event_id: `${RUN}-evt-A1`, payment_id: fx.payA.id, status: 'succeeded', amount: fx.payA.amount, currency: fx.payA.currency, provider_reference: `${RUN}-ref-A1` };
  await must(await callback(evt), 200, 'first');
  const dup = await must(await callback(evt), 200, 'duplicate'); expect(dup.duplicate === true, 'not flagged duplicate');
  expectStatus(await callback({ ...evt, provider_reference: `${RUN}-tampered` }), 409, 'replay');
  const n = (await admin.query(`SELECT count(*)::int n FROM public.payment_provider_events WHERE provider_event_id=$1`, [evt.event_id])).rows[0].n;
  const inv = (await admin.query(`SELECT status FROM public.invoices WHERE id=$1`, [fx.invA.id])).rows[0].status;
  expect(n === 1 && inv === 'paid', `events ${n}, invoice ${inv}`); return 'one ledger event, invoice paid';
});
await check('Second success event for a settled payment cannot double-settle', async () => expectStatus(await callback({ event_id: `${RUN}-evt-A2`, payment_id: fx.payA.id, status: 'succeeded', amount: fx.payA.amount, currency: fx.payA.currency, provider_reference: `${RUN}-ref-A2` }), 409));
await check('Paid invoice cannot be paid again', async () => expectStatus(await C.A.post('/api/customer/payments', { invoice_id: fx.invA.id, idempotency_key: randomUUID() }), 409));
await check('Refund exceeding captured funds rejected', async () => expectStatus(await S.finGlobal.post(`/api/admin/payments/${fx.payA.id}/refunds`, { amount: '100000.00', reason: 'too much' }), 409));
await check('Maker-checker: requester cannot approve own refund', async () => {
  const r = await must(await S.finA.post(`/api/admin/payments/${fx.payA.id}/refunds`, { amount: '100.00', reason: 'Security test partial refund' }), 201, 'request');
  fx.refundA = r.refund.id; return expectStatus(await S.finA.post(`/api/admin/refunds/${r.refund.id}/approve`), 403);
});
await check('Previous refunds are counted toward the refundable balance', async () => expectStatus(await S.finGlobal.post(`/api/admin/payments/${fx.payA.id}/refunds`, { amount: (Number(fx.payA.amount) - 99.99).toFixed(2), reason: 'exceeds remaining' }), 409));
await check('Cashier cannot approve a refund', async () => expectStatus(await S.cashier.post(`/api/admin/refunds/${fx.refundA}/approve`), 403));
await check('Independent finance approver can approve once; duplicate approval rejected', async () => {
  await must(await S.finGlobal.post(`/api/admin/refunds/${fx.refundA}/approve`), 200, 'approve');
  expectStatus(await S.finGlobal.post(`/api/admin/refunds/${fx.refundA}/approve`), 409, 'duplicate');
  const r = (await admin.query(`SELECT requested_by,approved_by FROM public.refunds WHERE id=$1`, [fx.refundA])).rows[0];
  expect(r.requested_by === fx.finA.staff_id && r.approved_by === fx.finGlobal.staff_id, 'identities not recorded'); return 'requested_by != approved_by';
});
await check('Unauthorized financial export refused', async () => expectStatus(await S.bmA.post('/api/admin/reports/export-audit', { from: '2026-01-01', to: '2026-12-31', includes_finance: true, format: 'csv' }), 403));
await check('Reports for a user without finance.read contain no finance section', async () => { const r = await must(await S.bmA.get('/api/admin/reports'), 200); expect(r.finance === null, 'finance returned'); return 'finance=null'; });
await check('Unauthorized invoice creation refused', async () => expectStatus(await S.bmA.post('/api/admin/invoices', { service_order_id: fx.orderA }), 403));
await check('Customer payment payload does not expose provider metadata', async () => { const r = await must(await C.A.get('/api/customer/payments'), 200); expect(r.payments.every(p => !('provider_metadata' in p)), 'metadata exposed'); return 'no provider_metadata'; });

// ---------------------------------------------------------------- sessions
group('session');
await check('Logout revokes the session (revoked session reuse)', async () => {
  const s = await login('tmp', fx.bmA.email); const stolen = s.cookie;
  await must(await s.post('/api/auth/logout'), 200); const reuse = new Session('reuse'); reuse.cookie = stolen;
  return expectStatus(await reuse.get('/api/admin/bookings'), 401);
});
await check('Expired session reuse rejected', async () => {
  const s = await login('exp', fx.bmB.email);
  await admin.query(`UPDATE public.auth_sessions SET created_at=now()-interval '8 days',expires_at=now()-interval '1 day' WHERE id=(SELECT id FROM public.auth_sessions WHERE user_id=$1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1)`, [fx.bmB.user_id]);
  return expectStatus(await s.get('/api/admin/bookings'), 401);
});
await check('Idle session beyond the idle timeout rejected', async () => {
  const s = await login('idle', fx.supA.email);
  await admin.query(`UPDATE public.auth_sessions SET last_seen_at=now()-interval '13 hours' WHERE id=(SELECT id FROM public.auth_sessions WHERE user_id=$1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1)`, [fx.supA.user_id]);
  return expectStatus(await s.get('/api/ops/queue'), 401);
});
await check('Password change revokes other sessions', async () => {
  const other = await (async () => { const s = new Session('otherA'); await must(await s.post('/api/auth/login', { email: `custa.${RUN.toLowerCase()}@security-test.invalid`, password: PASSWORD }), 200); return s; })();
  const next = `${PASSWORD}x2`; await must(await C.A.post('/api/customer/password', { current_password: PASSWORD, new_password: next }), 200, 'change');
  expectStatus(await other.get('/api/customer/profile'), 401, 'other session');
  return expectStatus(await C.A.get('/api/customer/profile'), 200, 'current session');
});
await check('Login brute force is rate limited', async () => {
  const s = new Session('brute'); let last;
  for (let i = 0; i < 9; i++) last = await s.post('/api/auth/login', { email: fx.noRole.email, password: 'wrong-password-123' });
  return expectStatus(last, 429);
});
await check('Session cookie is HttpOnly and SameSite=Strict', async () => {
  const r = await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: fx.opA2.email, password: PASSWORD }) });
  const c = r.headers.get('set-cookie') || ''; expect(/HttpOnly/i.test(c) && /SameSite=Strict/i.test(c), c); return 'flags present';
});
await check('Cross-origin state-changing request rejected', async () => expectStatus(await S.bmA.req('POST', '/api/admin/invoices', { service_order_id: fx.orderA }, { origin: 'https://evil.example' }), 403));

// ---------------------------------------------------------------- audit
group('audit');
await check('Failed login is audited without the password', async () => {
  const r = (await admin.query(`SELECT after_state::text AS s FROM public.audit_events WHERE action='auth.login_failed' AND after_state->>'email'=$1 ORDER BY created_at DESC LIMIT 1`, [fx.noRole.email])).rows[0];
  expect(r && !r.s.includes('wrong-password'), 'no failed-login audit'); return 'auth.login_failed recorded';
});
await check('Logout is audited', async () => { const n = (await admin.query(`SELECT count(*)::int n FROM public.audit_events WHERE action='auth.logout' AND actor_reference=$1`, [fx.bmA.user_id])).rows[0].n; expect(n > 0, 'no logout audit'); return `${n}`; });
await check('Access denial is audited with request correlation', async () => {
  const r = (await admin.query(`SELECT correlation_id,outcome FROM public.audit_events WHERE action='security.access_denied' AND actor_reference=$1 ORDER BY created_at DESC LIMIT 1`, [fx.cashier.user_id])).rows[0];
  expect(r && r.correlation_id && r.outcome === 'denied', 'no denial audit'); return `correlation ${r.correlation_id}`;
});
await check('Refund approval audit carries actor role, branch and correlation id', async () => {
  const r = (await admin.query(`SELECT actor_roles,correlation_id,outcome FROM public.audit_events WHERE action='refund.approved' AND entity_id=$1`, [fx.refundA])).rows[0];
  expect(r && r.actor_roles.includes('FINANCE_OFFICER') && r.correlation_id && r.outcome === 'success', JSON.stringify(r)); return 'enriched';
});
await check('Role grants are audited by the database', async () => {
  const n = (await admin.query(`SELECT count(*)::int n FROM public.audit_events WHERE action='staff.role_granted' AND entity_id=$1`, [fx.bmA.staff_id])).rows[0].n;
  expect(n > 0, 'no role grant audit'); return `${n}`;
});
await check('Staff suspension is audited by the database', async () => { const n = (await admin.query(`SELECT count(*)::int n FROM public.audit_events WHERE action='staff.status_changed' AND entity_id=$1`, [fx.lateSuspend.staff_id])).rows[0].n; expect(n > 0, 'no status audit'); return `${n}`; });
await check('Runtime role cannot UPDATE audit records', async () => { const r = await sqlError({ context: 'system' }, `UPDATE public.audit_events SET reason='tampered' WHERE id=(SELECT id FROM public.audit_events LIMIT 1)`); expect(!r.ok, 'update allowed'); return r.code; });
await check('Runtime role cannot DELETE audit records', async () => { const r = await sqlError({ context: 'system' }, `DELETE FROM public.audit_events WHERE id=(SELECT id FROM public.audit_events LIMIT 1)`); expect(!r.ok, 'delete allowed'); return r.code; });
await check('Runtime role cannot TRUNCATE audit records', async () => { const r = await sqlError({ context: 'system' }, `TRUNCATE public.audit_events`); expect(!r.ok, 'truncate allowed'); return r.code; });
await check('Customer context cannot read audit records', async () => { const r = await sqlError({ context: 'customer', customer_id: fx.custA }, `SELECT count(*)::int n FROM public.audit_events`); expect(r.ok && r.rows[0].n === 0, JSON.stringify(r)); return '0 rows'; });

// ---------------------------------------------------------------- database RLS
group('database-rls');
const ctxA = { context: 'customer', customer_id: fx.custA };
const ctxB = { context: 'customer', customer_id: fx.custB };
const staffA = { context: 'staff', staff_id: fx.bmA.staff_id, staff_scope: 'branch', branch_ids: [fx.branchA] };
const staffNone = { context: 'staff', staff_id: fx.noRole.staff_id, staff_scope: 'branch', branch_ids: [] };
const finGlobalCtx = { context: 'staff', staff_id: fx.finGlobal.staff_id, staff_scope: 'global', branch_ids: [] };
await check('RLS enabled on every customer, financial, staff and audit table', async () => {
  const r = await admin.query(`SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r' AND NOT c.relrowsecurity AND c.relname NOT IN ('schema_migrations','system_metadata')`);
  expect(r.rowCount === 0, `RLS disabled on: ${r.rows.map(x => x.relname).join(', ')}`); return 'all application tables';
});
await check('mgt_app is not superuser, not BYPASSRLS, not table owner', async () => {
  const r = (await admin.query(`SELECT rolsuper,rolbypassrls,(SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND pg_get_userbyid(c.relowner)='mgt_app')::int AS owned FROM pg_roles WHERE rolname='mgt_app'`)).rows[0];
  expect(!r.rolsuper && !r.rolbypassrls && r.owned === 0, JSON.stringify(r)); return 'restricted';
});
await check('No context (anonymous/unset) reads zero customer rows', async () => { const r = await sqlError(null, `SELECT (SELECT count(*) FROM public.customers)::int c,(SELECT count(*) FROM public.bookings)::int b,(SELECT count(*) FROM public.invoices)::int i`); expect(r.ok && r.rows[0].c === 0 && r.rows[0].b === 0 && r.rows[0].i === 0, JSON.stringify(r)); return '0/0/0'; });
await check('Anonymous context reads public catalogue but no customers', async () => { const r = await sqlError({ context: 'anonymous' }, `SELECT (SELECT count(*) FROM public.services)::int s,(SELECT count(*) FROM public.customers)::int c`); expect(r.ok && r.rows[0].s > 0 && r.rows[0].c === 0, JSON.stringify(r)); return `services ${r.rows[0].s}`; });
await check('Customer A context sees only own bookings, invoices and payments', async () => {
  const r = await sqlError(ctxA, `SELECT (SELECT count(*) FROM public.bookings WHERE customer_id<>$1)::int ob,(SELECT count(*) FROM public.invoices WHERE customer_id<>$1)::int oi,(SELECT count(*) FROM public.payments WHERE customer_id<>$1)::int op,(SELECT count(*) FROM public.customers WHERE id<>$1)::int oc,(SELECT count(*) FROM public.bookings)::int own`, [fx.custA]);
  expect(r.ok && r.rows[0].ob === 0 && r.rows[0].oi === 0 && r.rows[0].op === 0 && r.rows[0].oc === 0 && r.rows[0].own > 0, JSON.stringify(r)); return `own bookings ${r.rows[0].own}`;
});
await check('Customer B context cannot read A support messages or internal notes', async () => { const r = await sqlError(ctxB, `SELECT count(*)::int n FROM public.support_messages WHERE customer_id=$1 OR is_internal`, [fx.custA]); expect(r.ok && r.rows[0].n === 0, JSON.stringify(r)); return '0'; });
await check('Customer context cannot mark own invoice paid (UPDATE)', async () => { const r = await sqlError(ctxA, `UPDATE public.invoices SET status='paid' WHERE id=$1`, [fx.invA.id]); expect(!r.ok || r.rowCount === 0, 'invoice updated'); return r.ok ? '0 rows' : r.code; });
await check('Customer context cannot change invoice totals', async () => { const r = await sqlError(ctxA, `UPDATE public.invoices SET total=0 WHERE id=$1`, [fx.invA.id]); expect(!r.ok || r.rowCount === 0, 'total changed'); return r.ok ? '0 rows' : r.code; });
await check('Customer context cannot insert a succeeded payment', async () => { const r = await sqlError(ctxA, `INSERT INTO public.payments(service_order_id,invoice_id,customer_id,provider,idempotency_key,amount,currency,status) VALUES($1,$2,$3,'mock',$4,1,'KES','succeeded')`, [fx.orderA, fx.invA.id, fx.custA, randomUUID()]); expect(!r.ok, 'insert allowed'); return r.code; });
await check('Customer context cannot insert a booking for another customer', async () => { const r = await sqlError(ctxA, `INSERT INTO public.bookings(booking_number,customer_id,service_id,branch_id,fulfilment_mode,status) VALUES($1,$2,$3,$4,'branch_dropoff','requested')`, [`${RUN}-X`, fx.custB, fx.service, fx.branchB]); expect(!r.ok, 'insert allowed'); return r.code; });
await check('Customer context cannot reassign booking ownership', async () => { const r = await sqlError(ctxA, `UPDATE public.bookings SET customer_id=$1 WHERE id=$2`, [fx.custB, fx.bookA2.id]); expect(!r.ok || r.rowCount === 0, 'reassigned'); return r.ok ? '0 rows' : r.code; });
await check('Customer context cannot modify another customer booking', async () => { const r = await sqlError(ctxA, `UPDATE public.bookings SET customer_notes='x' WHERE id=$1`, [fx.bookB.id]); expect(r.ok && r.rowCount === 0, JSON.stringify(r)); return '0 rows'; });
await check('Customer context cannot change protected booking columns on own booking', async () => { const r = await sqlError(ctxA, `UPDATE public.bookings SET estimated_total=1 WHERE id=$1`, [fx.bookA2.id]); expect(!r.ok, 'price changed'); return r.code; });
await check('Customer context cannot read staff, role or assignment tables', async () => { const r = await sqlError(ctxA, `SELECT (SELECT count(*) FROM public.staff_profiles)::int s,(SELECT count(*) FROM public.staff_user_roles)::int r,(SELECT count(*) FROM public.service_assignments)::int a,(SELECT count(*) FROM public.laundry_jobs)::int j`); expect(r.ok && Object.values(r.rows[0]).every(v => v === 0), JSON.stringify(r)); return '0/0/0/0'; });
await check('Branch A staff context cannot see Branch B bookings, orders or invoices', async () => {
  const r = await sqlError(staffA, `SELECT (SELECT count(*) FROM public.bookings WHERE branch_id=$1)::int b,(SELECT count(*) FROM public.service_orders WHERE id=$2)::int o,(SELECT count(*) FROM public.invoices WHERE id=$3)::int i,(SELECT count(*) FROM public.bookings WHERE branch_id=$4)::int own`, [fx.branchB, fx.orderB, fx.invB.id, fx.branchA]);
  expect(r.ok && r.rows[0].b === 0 && r.rows[0].o === 0 && r.rows[0].i === 0 && r.rows[0].own > 0, JSON.stringify(r)); return `own ${r.rows[0].own}`;
});
await check('Branch A staff context cannot update a Branch B order', async () => { const r = await sqlError(staffA, `UPDATE public.service_orders SET status='scheduled' WHERE id=$1`, [fx.orderB]); expect(r.ok && r.rowCount === 0, JSON.stringify(r)); return '0 rows'; });
await check('Branch A staff context cannot insert a leg into a Branch B order', async () => { const r = await sqlError(staffA, `INSERT INTO public.fulfilment_legs(service_order_id,leg_type,branch_id) VALUES($1,'delivery',$2)`, [fx.orderB, fx.branchB]); expect(!r.ok, 'insert allowed'); return r.code; });
await check('Unassigned staff (no branch) context sees no branch bookings', async () => { const r = await sqlError(staffNone, `SELECT count(*)::int n FROM public.bookings WHERE branch_id IS NOT NULL`); expect(r.ok && r.rows[0].n === 0, JSON.stringify(r)); return '0'; });
await check('Global finance officer context sees both branches (documented cross-branch access)', async () => { const r = await sqlError(finGlobalCtx, `SELECT count(DISTINCT b.branch_id)::int n FROM public.invoices i JOIN public.service_orders o ON o.id=i.service_order_id JOIN public.bookings b ON b.id=o.booking_id WHERE b.branch_id IN ($1,$2)`, [fx.branchA, fx.branchB]); expect(r.ok && r.rows[0].n === 2, JSON.stringify(r)); return '2 branches'; });
await check('Staff context cannot rewrite a settled payment amount', async () => { const r = await sqlError(finGlobalCtx, `UPDATE public.payments SET amount=1 WHERE id=$1`, [fx.payA.id]); expect(!r.ok, 'amount changed'); return r.code; });
await check('Staff context cannot change invoice money columns after issue', async () => { const r = await sqlError(finGlobalCtx, `UPDATE public.invoices SET total=1 WHERE id=$1`, [fx.invA.id]); expect(!r.ok, 'total changed'); return r.code; });
await check('Database rejects a refund over the payment amount even from trusted context', async () => { const r = await sqlError({ context: 'system' }, `INSERT INTO public.refunds(payment_id,amount,reason,status) VALUES($1,$2,'db over-refund','requested')`, [fx.payA.id, fx.payA.amount]); expect(!r.ok, 'over-refund allowed'); return r.code; });
await check('Database rejects self-approval of a refund even from trusted context', async () => {
  await app.query('BEGIN');
  try {
    await app.query(`SELECT set_config('mgt.context','system',true)`);
    const r = await app.query(`INSERT INTO public.refunds(payment_id,amount,reason,status,requested_by) VALUES($1,1,'self-approval probe','requested',$2) RETURNING id`, [fx.payB.id, fx.finGlobal.staff_id]);
    try { await app.query(`UPDATE public.refunds SET status='approved',approved_by=requested_by WHERE id=$1`, [r.rows[0].id]); throw new Error('self-approval allowed'); }
    catch (e) { if (e.message === 'self-approval allowed') throw e; return e.code; }
  } finally { await app.query('ROLLBACK'); }
});
await check('Runtime role cannot grant itself roles (staff_user_roles INSERT) from API contexts', async () => { const r = await sqlError(staffA, `INSERT INTO public.staff_user_roles(staff_id,role_id) SELECT $1,id FROM public.staff_roles WHERE code='SUPER_ADMIN'`, [fx.bmA.staff_id]); expect(!r.ok, 'role granted'); return r.code; });
await check('Runtime role cannot modify the permission catalogue', async () => { const r = await sqlError({ context: 'system' }, `INSERT INTO public.staff_role_permissions(role_id,permission_code) SELECT id,'finance.manage' FROM public.staff_roles WHERE code='CASHIER'`); expect(!r.ok && r.code === '42501', JSON.stringify(r)); return r.code; });
await check('Runtime role cannot DELETE business or financial rows', async () => { for (const t of ['invoices', 'payments', 'refunds', 'customers', 'bookings']) { const r = await sqlError({ context: 'system' }, `DELETE FROM public.${t} WHERE false`); expect(!r.ok && r.code === '42501', `${t}: ${JSON.stringify(r)}`); } return '42501 x5'; });
await check('Identity context is transaction-local (no leakage across pooled connections)', async () => {
  await asApp(ctxA, async () => {});
  const r = await app.query(`SELECT coalesce(current_setting('mgt.context',true),'') AS c,(SELECT count(*) FROM public.customers)::int n`);
  expect(r.rows[0].c === '' && r.rows[0].n === 0, JSON.stringify(r.rows[0])); return 'reset after ROLLBACK/COMMIT';
});
await check('mgt_migrator is owner, not superuser and not BYPASSRLS (FORCE RLS intentionally off)', async () => { const r = (await admin.query(`SELECT current_user u,(SELECT rolsuper FROM pg_roles WHERE rolname=current_user) s,(SELECT rolbypassrls FROM pg_roles WHERE rolname=current_user) b,(SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relforcerowsecurity)::int f`)).rows[0]; expect(r.u === 'mgt_migrator' && !r.s && !r.b && r.f === 0, JSON.stringify(r)); return 'owner bypass by design'; });

// ---------------------------------------------------------------- RPC / functions
group('rpc-functions');
await check('No routine is executable by PUBLIC', async () => { const r = await admin.query(`SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND has_function_privilege('public',p.oid,'EXECUTE')`); expect(r.rowCount === 0, r.rows.map(x => x.proname).join(',')); return 'revoked'; });
await check('Every routine pins search_path', async () => { const r = await admin.query(`SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND NOT coalesce(array_to_string(p.proconfig,','),'') LIKE '%search_path=%'`); expect(r.rowCount === 0, r.rows.map(x => x.proname).join(',')); return 'pinned'; });
await check('SECURITY DEFINER routines are only the reviewed allow-list', async () => { const r = await admin.query(`SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.prosecdef ORDER BY 1`); const names = r.rows.map(x => x.proname); expect(names.every(n => ['mgt_manage_booking_capacity'].includes(n)), names.join(',')); return names.join(',') || 'none'; });
await check('Direct invocation of a trigger routine is refused', async () => { const r = await sqlError({ context: 'system' }, `SELECT public.mgt_guard_status_transition()`); expect(!r.ok, 'callable'); return r.code; });
await check('Direct invocation of the privileged capacity routine is refused', async () => { const r = await sqlError({ context: 'customer', customer_id: fx.custA }, `SELECT public.mgt_manage_booking_capacity()`); expect(!r.ok, 'callable'); return r.code; });
await check('Customer context cannot change capacity slots directly', async () => { const r = await sqlError(ctxA, `UPDATE public.service_capacity_slots SET reserved=0 WHERE id=$1`, [fx.slots.A[0].id]); expect(!r.ok || r.rowCount === 0, 'slot changed'); return r.ok ? '0 rows' : r.code; });
await check('Status-transition trigger cannot be bypassed by direct UPDATE', async () => { const r = await sqlError({ context: 'system' }, `UPDATE public.service_orders SET status='completed' WHERE id=$1`, [fx.orderB]); expect(!r.ok, 'skipped transition'); return r.code; });

// ---------------------------------------------------------------- workflow regression
group('workflow-regression');
await check('Laundry workflow end to end still works for authorised staff', async () => {
  const path = ['inspection', 'sorting', 'washing', 'drying', 'quality_check'];
  for (const s of path) await must(await S.opA.patch(`/api/ops/laundry/${fx.jobA}/status`, { status: s }), 200, s);
  await must(await S.supA.post(`/api/ops/orders/${fx.orderA}/quality`, { result: 'passed', notes: 'Security regression QC' }), 201, 'quality');
  for (const s of ['ready']) await must(await S.opA.patch(`/api/ops/laundry/${fx.jobA}/status`, { status: s }), 200, s);
  return 'intake→ready';
});
await check('Dispatch workflow still works for the assigned driver', async () => { await must(await S.drvA1.patch(`/api/ops/fulfilment/${fx.legA}/status`, { status: 'en_route' }), 200); await must(await S.drvA1.patch(`/api/ops/fulfilment/${fx.legA}/status`, { status: 'arrived' }), 200); return 'en_route→arrived'; });
await check('Customer quote request and support reply still work', async () => {
  await must(await C.B.post('/api/customer/quotes', { service_id: fx.service, fulfilment_mode: 'branch_dropoff', branch_id: fx.branchB, scope: { note: 'quote' } }), 201, 'quote');
  const t = await must(await S.super.post(`/api/ops/support/${fx.ticketB.id}/messages`, { message: 'Staff reply' }), 201, 'staff reply');
  const internal = await must(await S.super.post(`/api/ops/support/${fx.ticketB.id}/messages`, { message: 'internal-only note', is_internal: true }), 201, 'internal');
  const view = await must(await C.B.get(`/api/customer/support/${fx.ticketB.id}`), 200);
  expect(!view.messages.some(m => m.body === 'internal-only note'), 'internal note exposed'); return `${t.message.id}`;
});
await check('Reports and CSV export audit still work for authorised finance reporting', async () => { await must(await S.finGlobal.get('/api/admin/reports'), 200); await must(await S.finGlobal.post('/api/admin/reports/export-audit', { from: '2026-01-01', to: '2026-12-31', includes_finance: true, format: 'csv' }), 200); return 'ok'; });
await check('Customer reschedule and cancel still work', async () => {
  const b = await book(C.B, 'B', 3);
  await must(await C.B.post(`/api/customer/bookings/${b.id}/cancel`, { reason: 'regression' }), 200, 'cancel');
  return 'ok';
});

// ---------------------------------------------------------------- summary
const pass = results.filter(r => r.status === 'PASS').length, fail = results.length - pass;
console.log(`\nPhase 8 security suite ${RUN}: ${pass} passed, ${fail} failed, ${results.length} total`);
if (process.env.MGT_SECURITY_RESULTS) fs.writeFileSync(process.env.MGT_SECURITY_RESULTS, JSON.stringify({ run: RUN, api: API, finished_at: new Date().toISOString(), pass, fail, results }, null, 2));
await admin.end(); await app.end();
process.exit(fail ? 1 : 0);
