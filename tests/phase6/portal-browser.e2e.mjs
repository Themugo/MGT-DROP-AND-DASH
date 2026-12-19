// Phase 6 customer portal browser tests: real Chrome against the built app (vite preview on 4174,
// proxying /api to the API on 4179) and a DISPOSABLE database marked
// system_metadata.disposable_security_test_target='true'.
//
// The fixture is created through the real API (staff confirm bookings, move jobs, issue invoices,
// reply to support) so every screen shows data produced by the same workflows production uses.
// Requirements: the Phase 5 seed (npm run test:website:seed), DATABASE_URL (mgt_migrator),
// MGT_PAYMENT_WEBHOOK_SECRET, an API started with MGT_ENABLE_MOCK_PAYMENTS=true and
// MGT_DEV_LOG_PASSWORD_RESET_LINKS=true writing its console to MGT_API_LOG,
// playwright-core (MGT_PLAYWRIGHT_CORE) and Chrome (MGT_CHROME). Screenshots go to MGT_BROWSER_SHOTS.
import { createHmac, randomBytes, randomUUID, scrypt as scryptCb } from 'node:crypto';
import { promisify } from 'node:util';
import fs from 'node:fs';
import pg from 'pg';
import { validateMgtDatabaseTarget } from '../../scripts/db-target.mjs';

const { chromium } = await import(process.env.MGT_PLAYWRIGHT_CORE || 'playwright-core');
const API = process.env.MGT_API_URL || 'http://127.0.0.1:4179';
const WEB = process.env.MGT_WEB_URL || 'http://127.0.0.1:4174';
const SHOTS = process.env.MGT_BROWSER_SHOTS || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const RUN = `P6UI-${Date.now().toString(36).toUpperCase()}`;
const PASSWORD = `P6ui-${randomBytes(9).toString('base64url')}!`;
const WIDTHS = [360, 390, 430, 768, 1024, 1366, 1440, 1920];
const SECTIONS = ['overview', 'bookings', 'tracking', 'quotes', 'payments', 'addresses', 'support', 'notifications', 'account'];

validateMgtDatabaseTarget(process.env.DATABASE_URL);
const admin = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: false, application_name: 'mgt-phase6-browser' });
await admin.connect();
const marker = await admin.query(`SELECT value FROM public.system_metadata WHERE key='disposable_security_test_target'`);
if (marker.rows[0]?.value !== 'true') { console.error('REFUSED: not a disposable test database.'); await admin.end(); process.exit(3); }

const results = [];
async function check(name, fn) {
  try { const d = await fn(); results.push({ name, status: 'PASS', detail: d || '' }); console.log(`PASS  ${name}${d ? ` :: ${d}` : ''}`); }
  catch (e) { results.push({ name, status: 'FAIL', detail: e.message }); console.log(`FAIL  ${name} :: ${e.message.split('\n').slice(0, 3).join(' | ')}`); }
}
const expect = (c, m) => { if (!c) throw new Error(m); };
class Session {
  constructor() { this.cookie = ''; }
  async req(method, path, body, headers = {}) {
    const h = { ...headers }; if (this.cookie) h.cookie = this.cookie;
    let payload; if (body !== undefined) { h['content-type'] = 'application/json'; payload = typeof body === 'string' ? body : JSON.stringify(body); }
    const r = await fetch(`${API}${path}`, { method, headers: h, body: payload });
    const sc = r.headers.get('set-cookie'); if (sc) this.cookie = sc.split(';')[0];
    const text = await r.text(); let parsed; try { parsed = JSON.parse(text); } catch { parsed = text; }
    if (r.status >= 400) throw new Error(`${method} ${path} -> ${r.status} ${text.slice(0, 200)}`);
    return parsed;
  }
  get(p) { return this.req('GET', p); } post(p, b = {}) { return this.req('POST', p, b); } put(p, b = {}) { return this.req('PUT', p, b); } patch(p, b = {}) { return this.req('PATCH', p, b); }
}
const scrypt = promisify(scryptCb);
async function hash(pw) { const salt = randomBytes(16).toString('hex'); return `scrypt$${salt}$${Buffer.from(await scrypt(pw, salt, 64)).toString('hex')}`; }
async function staff(code, role, branch) {
  const email = `${code.toLowerCase()}.${RUN.toLowerCase()}@security-test.invalid`;
  const sp = await admin.query(`INSERT INTO public.staff_profiles(display_name,email,status,skills,branch_id) VALUES($1,$2,'active',$3,$4) RETURNING id`, [`${RUN} ${code}`, email, ['laundry', 'cleaning'], branch]);
  await admin.query(`INSERT INTO public.auth_users(email,password_hash,account_type,staff_id,status) VALUES($1,$2,'staff',$3,'active')`, [email, await hash(PASSWORD), sp.rows[0].id]);
  await admin.query(`INSERT INTO public.staff_user_roles(staff_id,role_id,branch_id) SELECT $1,id,$3 FROM public.staff_roles WHERE code=$2`, [sp.rows[0].id, role, role === 'SUPER_ADMIN' ? null : branch]);
  const s = new Session(); await s.post('/api/auth/login', { email, password: PASSWORD }); return s;
}
const future = h => new Date(Date.now() + h * 3600000).toISOString();
const sign = raw => createHmac('sha256', process.env.MGT_PAYMENT_WEBHOOK_SECRET).update(raw).digest('hex');
async function callback(payload) { const raw = JSON.stringify(payload); return new Session().req('POST', '/api/integrations/payments/mock/callback', raw, { 'x-mgt-signature': sign(raw) }); }

// ================================================================ fixture through the real API
const fx = {};
await check('fixture: branch, staff, admin pricing, slots and a business customer with real records', async () => {
  fx.branch = (await admin.query(`INSERT INTO public.branches(code,name,address,is_active) VALUES($1,$2,'{}'::jsonb,true) RETURNING id`, [`${RUN}-BR`, `${RUN} Branch`])).rows[0].id;
  const sup = await staff('SUPER', 'SUPER_ADMIN', null), bm = await staff('BM', 'BRANCH_MANAGER', fx.branch), care = await staff('CARE', 'CUSTOMER_SUPPORT', fx.branch);
  Object.assign(fx, { sup, bm, care });
  const svc = code => admin.query(`SELECT id FROM public.services WHERE code=$1 AND bookable`, [code]).then(r => r.rows[0]?.id);
  fx.laundry = await svc('LND-WF'); fx.cleaning = await svc('CLN-RD');
  expect(fx.laundry && fx.cleaning, 'Phase 5 seed required (npm run test:website:seed)');
  fx.zone = (await admin.query(`SELECT id FROM public.service_zones WHERE code='P5-TEST-N' AND is_active`)).rows[0]?.id; expect(fx.zone, 'zone P5-TEST-N');
  for (const [s, m] of [[fx.laundry, 'branch_dropoff'], [fx.cleaning, 'onsite']]) await sup.put(`/api/admin/branches/${fx.branch}/services`, { service_id: s, fulfilment_mode: m, is_enabled: true, reason: `${RUN} fixture` });
  // Prices come from an admin-configured price book, as in production.
  const book = await sup.post('/api/admin/pricing/books', { code: `${RUN}-PB`, name: `${RUN} price book`, branch_id: fx.branch });
  await sup.post('/api/admin/pricing/rules', { price_book_id: book.price_book.id, service_id: fx.laundry, pricing_basis: 'per_kg', unit_label: 'kg', unit_rate: '150.00' });
  await sup.post('/api/admin/pricing/rules', { price_book_id: book.price_book.id, service_id: fx.cleaning, pricing_basis: 'per_room', unit_label: 'room', unit_rate: '1000.00' });
  await sup.post(`/api/admin/pricing/books/${book.price_book.id}/activate`);
  fx.slots = { laundry: [], cleaning: [] };
  for (const [k, s, m] of [['laundry', fx.laundry, 'branch_dropoff'], ['cleaning', fx.cleaning, 'onsite']])
    for (let i = 0; i < 6; i++) fx.slots[k].push((await bm.post('/api/admin/capacity-slots', { service_id: s, fulfilment_mode: m, branch_id: fx.branch, starts_at: future(30 + i * 3), ends_at: future(31 + i * 3), capacity: 5 })).slot);
  // Business customer (the account the browser signs in to).
  fx.email = `biz.${RUN.toLowerCase()}@security-test.invalid`;
  const c = new Session(); fx.c = c;
  await c.post('/api/auth/register', { email: fx.email, password: PASSWORD, display_name: `Wanjiru Kamau ${RUN}`, account_type: 'business', business_name: `${RUN} Offices Ltd` });
  fx.addr = (await c.post('/api/customer/addresses', { label: 'Office', zone_id: fx.zone, address: { building: 'Westlands Square', floor_unit: '4th floor', line1: 'Suite 12', area: 'Westlands', city: 'Nairobi', county: 'Nairobi', premises_type: 'commercial' } })).address;
  let li = 0, ci = 0;
  const bookL = () => { const s = fx.slots.laundry[li++]; return c.post('/api/customer/bookings', { service_id: fx.laundry, fulfilment_mode: 'branch_dropoff', branch_id: fx.branch, capacity_slot_id: s.id, requested_start: s.starts_at, pricing_input: { pricing_basis: 'per_kg', quantity: 4 }, idempotency_key: randomUUID() }).then(r => r.booking); };
  const bookC = () => { const s = fx.slots.cleaning[ci++]; return c.post('/api/customer/bookings', { service_id: fx.cleaning, fulfilment_mode: 'onsite', branch_id: fx.branch, capacity_slot_id: s.id, requested_start: s.starts_at, address_id: fx.addr.id, pricing_input: { pricing_basis: 'per_room', quantity: 3 }, scope: { customer_segment: 'residential' }, idempotency_key: randomUUID() }).then(r => r.booking); };
  // b1 laundry: confirmed and processed to finishing, weighed, pick-up scheduled.
  fx.b1 = await bookL(); fx.o1 = (await bm.post(`/api/admin/bookings/${fx.b1.id}/confirm`)).service_order.id;
  const job = (await admin.query(`SELECT id FROM public.laundry_jobs WHERE service_order_id=$1`, [fx.o1])).rows[0].id;
  await admin.query(`UPDATE public.laundry_jobs SET measured_weight_kg=4.2 WHERE id=$1`, [job]);
  for (const s of ['inspection', 'sorting', 'washing', 'drying', 'finishing']) await bm.patch(`/api/ops/laundry/${job}/status`, { status: s, reason: `${RUN} INTERNAL note ${s}` });
  const leg = (await admin.query(`SELECT id FROM public.fulfilment_legs WHERE service_order_id=$1 AND leg_type='branch_pickup'`, [fx.o1])).rows[0].id;
  await bm.patch(`/api/ops/fulfilment/${leg}/status`, { status: 'scheduled', scheduled_start: future(60), scheduled_end: future(61) });
  // b2 laundry: requested only (cancellable). b3 laundry: confirmed with an issued invoice.
  fx.b2 = await bookL();
  fx.b3 = await bookL(); fx.o3 = (await bm.post(`/api/admin/bookings/${fx.b3.id}/confirm`)).service_order.id;
  fx.inv3 = (await sup.post('/api/admin/invoices', { service_order_id: fx.o3 })).invoice;
  // bC cleaning: team assigned and working.
  fx.bC = await bookC(); fx.oC = (await bm.post(`/api/admin/bookings/${fx.bC.id}/confirm`)).service_order.id;
  const cj = (await admin.query(`SELECT id FROM public.cleaning_jobs WHERE service_order_id=$1`, [fx.oC])).rows[0].id;
  for (const s of ['quoted', 'scheduled', 'assigned', 'in_progress']) await bm.patch(`/api/ops/cleaning/${cj}/status`, { status: s });
  // A quotation issued by staff and awaiting the customer's decision.
  fx.q = (await c.post('/api/customer/quotes', { service_id: fx.laundry, fulfilment_mode: 'branch_dropoff', branch_id: fx.branch, scope: { note: `${RUN} 40 office uniforms` } })).quote;
  await bm.post(`/api/admin/quotes/${fx.q.id}/revision`, { subtotal: '7500.00', total: '7500.00', change_reason: 'Assessed on site' });
  // A support conversation with a staff reply and an internal note the customer must never see.
  fx.t = (await c.post('/api/customer/support', { category: 'booking', subject: `${RUN} gate access`, message: 'Which gate should we use?', booking_id: fx.b1.id })).ticket;
  await care.post(`/api/ops/support/${fx.t.id}/messages`, { message: `${RUN} INTERNAL ONLY do not show`, is_internal: true });
  await care.post(`/api/ops/support/${fx.t.id}/messages`, { message: 'Please use the main gate on Mpaka Road.' });
  return `${RUN}, 4 bookings, invoice ${fx.inv3.invoice_number}, quote ${fx.q.quote_number}`;
});

// ================================================================ browser
const browser = await chromium.launch({ executablePath: process.env.MGT_CHROME || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
const consoleErrors = [];
async function newPage(width = 1440, height = 900) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  const page = await ctx.newPage();
  page.on('console', m => { if (m.type() === 'error' && !/401|404|409|Failed to load resource/.test(m.text())) consoleErrors.push(`${width}: ${m.text()}`); });
  page.on('pageerror', e => consoleErrors.push(`${width}: ${e.message}`));
  return page;
}
const shot = async (page, name, fullPage = false) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage }); };
const overflow = page => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
// Names the widest element that sticks out of the viewport, to make an overflow failure actionable.
const culprit = page => page.evaluate(() => { const w = document.documentElement.clientWidth; let worst = null;
  const clipped = el => { for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) if (getComputedStyle(n).overflowX !== 'visible') return true; return false; };
  for (const el of document.querySelectorAll('body *')) { const r = el.getBoundingClientRect(); if (r.right > w + 0.5 && !clipped(el) && (!worst || r.right > worst.r)) worst = { r: r.right, d: `${el.tagName.toLowerCase()}.${String(el.className).split(' ').join('.')}` }; }
  if (!worst) return 'none';
  const el = [...document.querySelectorAll('body *')].find(e => e.getBoundingClientRect().right === worst.r);
  const chain = []; for (let n = el; n && n !== document.body; n = n.parentElement) chain.push(`${n.tagName.toLowerCase()}.${String(n.className).split(' ')[0]}:${Math.round(n.getBoundingClientRect().width)}`);
  return `${worst.d} right=${Math.round(worst.r)} [${chain.join(' < ')}]`; });
const main = page => page.locator('.cp-main');
async function signIn(page, email = fx.email, password = PASSWORD) {
  await page.goto(`${WEB}/sign-in`, { waitUntil: 'networkidle' });
  await page.getByLabel('Email').fill(email); await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL('**/account**'); if (!email.startsWith('care.')) await page.locator('.cp-shell').waitFor();
}
async function open(page, hash) {
  const target = `${WEB}/account#/${hash}`;
  if (page.url() === target) await page.reload({ waitUntil: 'networkidle' }); else await page.goto(target, { waitUntil: 'networkidle' });
  await page.waitForLoadState('networkidle'); await page.waitForTimeout(100);
  await page.locator('.cp-loading').first().waitFor({ state: 'detached', timeout: 10000 }).catch(() => undefined);
}

const page = await newPage(1440);
await check('Customer signs in and lands on the portal overview with real figures', async () => {
  await signIn(page);
  await main(page).getByRole('heading', { level: 2, name: /Welcome back, Wanjiru/ }).waitFor();
  const text = await main(page).innerText();
  expect(/A quotation needs your decision/.test(text), 'quote callout');
  expect(/Outstanding balance: KES 600\.00/.test(text), `balance missing: ${text.slice(0, 400)}`);
  const stat = async label => (await main(page).locator('.cp-stat', { hasText: label }).locator('b').innerText()).trim();
  expect(await stat('Active bookings') === '4', `active ${await stat('Active bookings')}`);
  expect(await stat('Services in progress') === '2', `in progress ${await stat('Services in progress')}`);
  const quick = await page.getByRole('navigation', { name: 'Quick actions' }).innerText();
  for (const q of ['Book a Service', 'Track a Booking', 'View Payments', 'Request Support']) expect(quick.includes(q), `quick action ${q}`);
  expect(/business account/i.test(await main(page).innerText()), 'account type');
  await shot(page, 'desktop-1440-overview', true);
  return 'quote callout, KES 600.00 outstanding (admin price 150/kg x 4 kg), 4 active, 2 in progress';
});
await check('Desktop sidebar lists all ten destinations and marks the current page', async () => {
  const nav = page.getByRole('navigation', { name: 'Customer portal navigation' });
  const links = await nav.getByRole('link').allInnerTexts();
  for (const label of ['Overview', 'My Bookings', 'Track Services', 'Quotations', 'Invoices & Payments', 'Addresses', 'Support Centre', 'Notifications', 'My Account']) expect(links.some(l => l.includes(label)), `missing ${label}`);
  expect(await nav.getByRole('button', { name: 'Sign Out' }).isVisible(), 'sign out');
  expect(await nav.locator('[aria-current="page"]').innerText().then(t => t.includes('Overview')), 'aria-current');
  expect(!(await page.locator('.cp-menu-btn').isVisible()), 'menu button visible on desktop');
  return 'sidebar ok';
});
await check('Bookings list filters by canonical status and paginates from the API', async () => {
  await open(page, 'bookings');
  const rows = () => main(page).locator('tbody tr').count();
  expect(await rows() === 4, `rows ${await rows()}`);
  await main(page).getByLabel('Show').selectOption('requested');
  await page.waitForResponse(r => r.url().includes('status=requested'));
  await main(page).locator('tbody tr').first().waitFor();
  expect(await rows() === 1 && (await main(page).locator('tbody').innerText()).includes(fx.b2.booking_number), 'requested filter');
  await main(page).getByLabel('Show').selectOption('cancelled');
  await main(page).getByText('No bookings match this filter').waitFor();
  await shot(page, 'desktop-1440-bookings');
  return 'requested 1, cancelled 0';
});
await check('Cancelling shows the server preview, then records the cancellation', async () => {
  await open(page, `bookings/${fx.b2.id}`);
  await main(page).getByRole('button', { name: 'Cancel booking' }).click();
  const dlg = page.getByRole('dialog', { name: 'Cancel this booking?' });
  await dlg.getByText('No cancellation fee is configured').waitFor();
  await shot(page, 'desktop-cancel-dialog');
  await dlg.getByLabel(/Reason/).fill('Plans changed');
  await dlg.getByRole('button', { name: 'Cancel booking' }).click();
  await main(page).getByText('Your booking has been cancelled').waitFor();
  const st = (await admin.query(`SELECT status FROM public.bookings WHERE id=$1`, [fx.b2.id])).rows[0].status;
  expect(st === 'cancelled', st); await main(page).locator('.cp-page-head .cp-badge', { hasText: 'Cancelled' }).waitFor();
  return 'cancelled in DB, badge updated';
});
await check('Booking instructions can be changed when the server allows it', async () => {
  await open(page, `bookings/${fx.b3.id}`);
  await main(page).getByRole('button', { name: 'Change details' }).click();
  const dlg = page.getByRole('dialog', { name: 'Change booking details' });
  await dlg.getByLabel('Instructions for our team').fill('Please fold shirts separately.');
  await dlg.getByRole('button', { name: 'Save changes' }).click();
  await main(page).getByText('Booking details updated.').waitFor();
  await main(page).locator('dd', { hasText: 'Please fold shirts separately.' }).waitFor();
  return 'saved';
});
await check('Dialogs close with Escape and return focus', async () => {
  const btn = main(page).getByRole('button', { name: 'Change details' }); await btn.click();
  await page.getByRole('dialog').waitFor(); await page.keyboard.press('Escape');
  expect(await page.getByRole('dialog').count() === 0, 'dialog open');
  expect(await btn.evaluate(el => el === document.activeElement), 'focus not returned');
  return 'ok';
});
await check('Laundry tracking shows recorded stages, weight and the scheduled pick-up only', async () => {
  await open(page, `tracking/${fx.b1.id}`);
  const t = await main(page).innerText();
  for (const s of ['Ironing and finishing', 'Washing', 'Drying', 'Booking confirmed', 'Quality control', '4.2 kg', 'Branch pick-up scheduled', 'Live location of our team is not available'])
    expect(t.includes(s), `missing ${s}`);
  expect(!t.includes('INTERNAL'), 'internal note leaked');
  await shot(page, 'desktop-1440-tracking-laundry', true);
  return 'current stage Ironing and finishing, next Quality control';
});
await check('Cleaning tracking shows the team stages', async () => {
  await open(page, `tracking/${fx.bC.id}`);
  const t = await main(page).innerText();
  expect(/Cleaning team assigned/.test(t) && /Cleaning in progress/.test(t), t.slice(0, 600));
  return 'team assigned, in progress';
});
await check('Quotation approval asks for confirmation and then offers booking', async () => {
  await open(page, `quotes/${fx.q.id}`);
  expect((await main(page).innerText()).includes('KES 7,500.00'), 'staff price missing');
  await main(page).getByRole('button', { name: 'Approve' }).click();
  await page.getByRole('dialog', { name: /Approve KES 7,500\.00/ }).getByRole('button', { name: 'Approve quotation' }).click();
  await main(page).getByText('Quotation approved').waitFor();
  await main(page).getByRole('button', { name: 'Book this service' }).waitFor();
  const st = (await admin.query(`SELECT status FROM public.quotes WHERE id=$1`, [fx.q.id])).rows[0].status; expect(st === 'approved', st);
  return 'approved';
});
await check('Invoice payment never shows success before the backend confirms it', async () => {
  await open(page, `payments/invoice.${fx.inv3.id}`);
  expect((await main(page).innerText()).includes('KES 600.00'), 'balance');
  await main(page).getByRole('button', { name: /Start test payment/ }).click();
  await main(page).getByText(/waiting for confirmation/).waitFor();
  expect(!(await main(page).innerText()).includes('fully paid'), 'claimed paid');
  const p = (await admin.query(`SELECT id,amount,currency FROM public.payments WHERE invoice_id=$1 AND status='pending'`, [fx.inv3.id])).rows[0];
  await callback({ event_id: `${RUN}-evt`, payment_id: p.id, status: 'succeeded', amount: p.amount, currency: p.currency, provider_reference: `${RUN}-ref` });
  await open(page, `payments/invoice.${fx.inv3.id}`);
  await main(page).getByText('This invoice is fully paid').waitFor();
  expect(await main(page).getByRole('link', { name: /Receipt/ }).count() === 1, 'receipt link');
  await shot(page, 'desktop-1440-invoice-paid');
  return 'pending until signed callback, then paid with receipt';
});
await check('Owner-only documents open as HTML', async () => {
  const r = await page.request.get(`${WEB}/api/customer/documents/invoice/${fx.inv3.id}`);
  expect(r.status() === 200 && (r.headers()['content-type'] || '').startsWith('text/html') && (await r.text()).includes(fx.inv3.invoice_number), `status ${r.status()}`);
  return 'invoice document';
});
await check('Address form takes Kenyan fields; removing archives', async () => {
  await open(page, 'addresses');
  await main(page).getByRole('button', { name: 'Add address' }).click();
  const dlg = page.getByRole('dialog', { name: 'Add an address' });
  await dlg.getByLabel('Label').fill('Home'); await dlg.getByLabel('Building or estate name').fill('Kileleshwa Gardens');
  await dlg.getByLabel('Address', { exact: true }).fill('House 7, Othaya Road'); await dlg.getByLabel('Estate or neighbourhood').fill('Kileleshwa');
  await dlg.getByLabel('Nearby landmark').fill('Near Kileleshwa police station'); await dlg.getByLabel('Service area').selectOption(fx.zone);
  await dlg.getByRole('button', { name: 'Save address' }).click();
  await main(page).getByText('Address added.').waitFor();
  const home = main(page).locator('.cp-card', { hasText: 'Kileleshwa Gardens' }); await home.waitFor();
  await home.getByRole('button', { name: /Remove/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove address' }).click();
  await main(page).getByText(/Address removed/).waitFor();
  const row = (await admin.query(`SELECT archived_at, address->>'landmark' AS lm FROM public.customer_addresses WHERE label='Home' AND customer_id=(SELECT customer_id FROM public.auth_users WHERE email=$1)`, [fx.email])).rows[0];
  expect(row.archived_at && row.lm === 'Near Kileleshwa police station', JSON.stringify(row));
  return 'added then archived (row kept)';
});
await check('Support conversation shows staff replies but never internal notes; reply works', async () => {
  await open(page, `support/${fx.t.id}`);
  const t = await main(page).innerText();
  expect(t.includes('Please use the main gate on Mpaka Road.') && !t.includes('INTERNAL ONLY'), 'conversation');
  await main(page).getByLabel('Your reply').fill('Thank you, noted.');
  await main(page).getByRole('button', { name: 'Send reply' }).click();
  await main(page).getByText('Reply sent.').waitFor();
  return 'reply recorded';
});
await check('Complaint form creates a linked complaint and opens its conversation', async () => {
  await open(page, `support/complaint?booking=${fx.b1.id}`);
  await main(page).getByLabel('What went wrong?').selectOption('damage');
  await main(page).getByLabel('Describe the problem').fill('One shirt has a torn collar.');
  await main(page).getByRole('button', { name: 'Submit complaint' }).click();
  await main(page).getByRole('heading', { name: /Complaint status/ }).waitFor();
  const n = (await admin.query(`SELECT count(*)::int n FROM public.complaints c JOIN public.support_tickets t ON t.complaint_id=c.id WHERE c.booking_id=$1 AND c.category='damage'`, [fx.b1.id])).rows[0].n;
  expect(n === 1, `complaints ${n}`);
  await shot(page, 'desktop-1440-complaint');
  return 'complaint + ticket linked';
});
await check('Support staff review the complaint in the staff workspace; the customer sees the outcome', async () => {
  const p = await newPage(1366);
  await signIn(p, `care.${RUN.toLowerCase()}@security-test.invalid`, PASSWORD).catch(() => undefined);
  const panel = p.locator('section', { has: p.getByRole('heading', { name: 'Complaints and rework requests' }) });
  await panel.waitFor({ timeout: 15000 });
  await panel.locator('tr', { hasText: fx.b1.booking_number }).getByRole('button', { name: 'Review' }).click();
  await panel.getByLabel('New status').selectOption('resolved');
  await panel.getByRole('button', { name: 'Save decision' }).click();
  await panel.getByRole('alert').waitFor();
  await panel.getByLabel(/Message to the customer/).fill('We will repair the collar at no cost.');
  await panel.getByRole('button', { name: 'Save decision' }).click();
  await panel.getByText('Complaint updated and the customer notified.').waitFor();
  await shot(p, 'staff-1366-complaints');
  await p.context().close();
  const t = (await admin.query(`SELECT t.id FROM public.support_tickets t JOIN public.complaints c ON c.id=t.complaint_id WHERE c.booking_id=$1`, [fx.b1.id])).rows[0].id;
  await open(page, `support/${t}`);
  await main(page).getByText('We will repair the collar at no cost.').first().waitFor();
  return 'note required, then resolved and shown to the customer';
});
await check('Notifications: unread badge, open related record, mark all read', async () => {
  await open(page, 'notifications');
  const badge = page.getByRole('navigation', { name: 'Customer portal navigation' }).locator('a[href="#/notifications"] .cp-count');
  expect(Number(await badge.innerText()) > 0, 'no unread badge');
  expect((await main(page).innerText()).includes('Support replied to your request'), 'support notification');
  await main(page).getByRole('button', { name: 'Mark all as read' }).click();
  await main(page).getByText('All notifications marked as read.').waitFor();
  await badge.waitFor({ state: 'detached' });
  const unread = (await admin.query(`SELECT count(*)::int n FROM public.notifications WHERE customer_id=(SELECT customer_id FROM public.auth_users WHERE email=$1) AND channel='in_app' AND read_at IS NULL`, [fx.email])).rows[0].n;
  expect(unread === 0, `unread ${unread}`);
  return 'all read';
});
await check('Business details validate the KRA PIN on the server and save', async () => {
  await open(page, 'account');
  const biz = main(page).locator('section', { hasText: 'Business and billing' });
  await biz.getByLabel(/KRA PIN/).fill('12345');
  await biz.getByRole('button', { name: 'Save business details' }).click();
  await biz.getByRole('alert').waitFor();
  await biz.getByLabel(/KRA PIN/).fill('p051234567q');
  await biz.getByRole('button', { name: 'Save business details' }).click();
  await biz.getByText('Business details saved.').waitFor();
  const bd = (await admin.query(`SELECT billing_details FROM public.customers WHERE id=(SELECT customer_id FROM public.auth_users WHERE email=$1)`, [fx.email])).rows[0].billing_details;
  expect(bd.kra_pin === 'P051234567Q', JSON.stringify(bd));
  expect((await main(page).innerText()).includes('(this device)'), 'session list');
  await shot(page, 'desktop-1440-account', true);
  return 'invalid refused, valid stored uppercased';
});

// ---------------------------------------------------------------- responsive sweep
const pageErrors = [];
await check('All nine sections render at 8 widths without horizontal overflow', async () => {
  const report = [];
  for (const width of WIDTHS) {
    const p = await newPage(width, width < 768 ? 800 : 900);
    await signIn(p);
    for (const s of SECTIONS) {
      await open(p, s);
      const o = await overflow(p);
      const errs = await main(p).locator('.cp-alert-error').count();
      if (o > 0) report.push(`${width} ${s} overflow ${o}px (${await culprit(p)})`);
      if (errs) pageErrors.push(`${width} ${s}: ${await main(p).locator('.cp-alert-error').first().innerText()}`);
    }
    await open(p, `bookings/${fx.b1.id}`); if (await overflow(p) > 0) report.push(`${width} booking-detail overflow`);
    await shot(p, `w${width}-booking-detail`, true);
    await open(p, 'bookings'); await shot(p, `w${width}-bookings`, true);
    await open(p, 'overview'); await shot(p, `w${width}-overview`, true);
    await p.context().close();
  }
  expect(!report.length, report.join('; ')); expect(!pageErrors.length, pageErrors.join('; '));
  return `${WIDTHS.length} widths × ${SECTIONS.length + 1} views`;
});
await check('Below 1024px the sidebar becomes a drawer: opens, traps Escape, navigates and closes', async () => {
  for (const width of [390, 768]) {
    const p = await newPage(width, 800); await signIn(p);
    expect(!(await p.locator('.cp-sidebar').isVisible()), `${width} sidebar visible`);
    const btn = p.locator('.cp-menu-btn');
    expect(await btn.getAttribute('aria-expanded') === 'false', 'expanded');
    await btn.click(); const drawer = p.getByRole('dialog', { name: 'Customer portal menu' }); await drawer.waitFor();
    expect(await btn.getAttribute('aria-expanded') === 'true', 'not expanded');
    await shot(p, `w${width}-drawer-open`);
    await p.keyboard.press('Escape'); await drawer.waitFor({ state: 'hidden' });
    expect(await btn.evaluate(el => el === document.activeElement), 'focus not returned');
    await btn.click(); await drawer.getByRole('link', { name: /Invoices & Payments/ }).click();
    await p.waitForURL(/#\/payments/); await drawer.waitFor({ state: 'hidden' });
    await p.locator('.cp-mobilebar b', { hasText: 'Invoices & Payments' }).waitFor({ timeout: 5000 });
    const tap = await p.locator('.cp-menu-btn').boundingBox(); expect(tap.height >= 44, `tap ${tap.height}`);
    await p.context().close();
  }
  return '390 and 768';
});
await check('Tables become labelled cards on phones', async () => {
  const p = await newPage(360, 800); await signIn(p); await open(p, 'bookings');
  const label = await p.locator('tbody td[data-label="Status"]').first().evaluate(el => getComputedStyle(el, '::before').content);
  expect(label.includes('Status'), label); await p.context().close(); return 'data-label shown';
});

// ---------------------------------------------------------------- isolation and auth flows
await check("Another customer cannot open this customer's booking by URL", async () => {
  const p = await newPage(1366);
  await p.goto(`${WEB}/sign-in`, { waitUntil: 'networkidle' });
  await p.getByRole('button', { name: 'New to MGT? Create an account' }).click();
  await p.getByLabel('Personal').check();
  await p.getByLabel('Full name').fill(`Brian Otieno ${RUN}`); await p.getByLabel('Email').fill(`other.${RUN.toLowerCase()}@security-test.invalid`);
  await p.getByLabel(/^Password/).fill(PASSWORD); await p.getByRole('button', { name: 'Create account' }).click();
  await p.waitForURL('**/account**'); await p.locator('.cp-shell').waitFor();
  await open(p, `bookings/${fx.b1.id}`);
  await p.getByText('Booking not found.').waitFor();
  await open(p, `payments/invoice.${fx.inv3.id}`); await p.getByText('Invoice not found.').waitFor();
  const body = await p.locator('body').innerText(); expect(!body.includes(fx.b1.booking_number), 'leaked number');
  await p.context().close(); return 'not found, nothing leaked';
});
await check('Business registration from the sign-in page requires a business name', async () => {
  const p = await newPage(390, 800);
  await p.goto(`${WEB}/sign-in`, { waitUntil: 'networkidle' });
  await p.getByRole('button', { name: 'New to MGT? Create an account' }).click();
  await p.getByLabel('Business').check();
  expect(await p.getByLabel('Business name').isVisible(), 'business name field');
  expect(await overflow(p) <= 0, 'overflow'); await shot(p, 'w390-register-business');
  await p.context().close(); return 'field shown';
});
await check('Forgot password gives a generic answer; reset link sets a new password once', async () => {
  const p = await newPage(430, 860);
  await p.goto(`${WEB}/sign-in`, { waitUntil: 'networkidle' });
  await p.getByRole('button', { name: 'Forgot your password?' }).click();
  await p.getByLabel('Email').fill(fx.email); await p.getByRole('button', { name: 'Send reset link' }).click();
  await p.getByText(/If an account exists for that email/).waitFor();
  const log = fs.readFileSync(process.env.MGT_API_LOG, 'utf8').split('\n').filter(l => l.includes(`password reset link for ${fx.email}`)).pop();
  const link = log.match(/\/sign-in\?reset=[A-Za-z0-9_-]+/)[0];
  await p.goto(`${WEB}${link}`, { waitUntil: 'networkidle' });
  expect(!p.url().includes('reset='), 'token left in address bar');
  const NEW = `${PASSWORD}x2`;
  await p.getByLabel(/^New password/).fill(NEW); await p.getByLabel(/^Confirm new password/).fill(NEW);
  await p.getByRole('button', { name: 'Set new password' }).click();
  await p.getByText('Your password has been reset').waitFor();
  await p.context().close();
  const q = await newPage(1366); await signIn(q, fx.email, NEW); await q.context().close();
  fx.password = NEW;
  return 'reset and signed in with the new password';
});
await check('Signing out from the sidebar ends the session', async () => {
  const p = await newPage(1366); await signIn(p, fx.email, fx.password);
  await p.getByRole('navigation', { name: 'Customer portal navigation' }).getByRole('button', { name: 'Sign Out' }).click();
  await p.waitForURL(u => !u.pathname.startsWith('/account'));
  const r = await p.request.get(`${WEB}/api/customer/profile`); expect(r.status() === 401, `status ${r.status()}`);
  await p.context().close(); return 'session ended';
});
await check('No unexpected browser console errors', async () => { expect(!consoleErrors.length, consoleErrors.slice(0, 5).join(' | ')); return 'none'; });

// ---------------------------------------------------------------- teardown (retire, never delete)
await admin.query(`UPDATE public.branch_service_availability SET is_enabled=false WHERE branch_id=$1`, [fx.branch]).catch(() => undefined);
await admin.query(`UPDATE public.price_books SET status='retired' WHERE code=$1`, [`${RUN}-PB`]).catch(() => undefined);
await admin.query(`UPDATE public.service_capacity_slots SET status='closed' WHERE branch_id=$1 AND status='open'`, [fx.branch]).catch(() => undefined);
await admin.query(`UPDATE public.branches SET is_active=false WHERE id=$1`, [fx.branch]).catch(() => undefined);
await browser.close(); await admin.end();
const pass = results.filter(r => r.status === 'PASS').length, fail = results.length - pass;
console.log(`\nPhase 6 portal browser suite ${RUN}: ${pass} passed, ${fail} failed, ${results.length} total`);
if (process.env.MGT_PHASE6_BROWSER_RESULTS) fs.writeFileSync(process.env.MGT_PHASE6_BROWSER_RESULTS, JSON.stringify({ run: RUN, finished_at: new Date().toISOString(), widths: WIDTHS, pass, fail, results }, null, 2));
process.exit(fail ? 1 : 0);
