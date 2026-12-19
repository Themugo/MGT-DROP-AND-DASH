// Phase 8 browser security checks (real Chrome against the built frontend and the live API).
//
// Proves in a browser that hidden actions are not the control: the UI hides what a role cannot do,
// and the API still refuses the same request when it is sent directly from the page; that an
// expired/revoked/idle session clears protected views; and that refusals are shown clearly.
//
// Requirements: a DISPOSABLE database (system_metadata.disposable_security_test_target = 'true'),
// the API on 127.0.0.1:4179, `vite preview` on 127.0.0.1:4174, Chrome, and playwright-core
// (not a project dependency: set MGT_PLAYWRIGHT_CORE to its path or install it separately).
// Synthetic identities only (@security-test.invalid).
import pg from 'pg';
import fs from 'node:fs';
import { randomBytes, scrypt as scryptCb } from 'node:crypto';
import { promisify } from 'node:util';

const { chromium } = await import(process.env.MGT_PLAYWRIGHT_CORE || 'playwright-core');
const scrypt = promisify(scryptCb);
const WEB = process.env.MGT_WEB_URL || 'http://127.0.0.1:4174';
const CHROME = process.env.MGT_CHROME || '/usr/bin/google-chrome';
const RUN = `P8WEB-${Date.now().toString(36).toUpperCase()}`;
const PASSWORD = `P8web-${randomBytes(9).toString('base64url')}!`;
const SHOTS = process.env.MGT_BROWSER_SHOTS || '';
const admin = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: false, application_name: 'mgt-phase8-browser-fixture' });
await admin.connect();
const marker = await admin.query(`SELECT value FROM public.system_metadata WHERE key='disposable_security_test_target'`).catch(() => ({ rows: [] }));
if (marker.rows[0]?.value !== 'true') { console.error('REFUSED: target is not marked as a disposable security test database.'); process.exit(3); }

const results = [];
async function check(name, fn) {
  try { const detail = await fn(); results.push({ name, status: 'PASS', detail: detail ?? '' }); console.log(`PASS  ${name}${detail ? ` :: ${detail}` : ''}`); }
  catch (error) { results.push({ name, status: 'FAIL', detail: error.message }); console.log(`FAIL  ${name} :: ${error.message}`); }
}
const expect = (cond, msg) => { if (!cond) throw new Error(msg); };
const hash = async p => { const salt = randomBytes(16).toString('hex'); return `scrypt$${salt}$${Buffer.from(await scrypt(p, salt, 64)).toString('hex')}`; };

// ---------------------------------------------------------------- fixtures (system context, migrator)
await admin.query('BEGIN');
await admin.query(`SELECT set_config('mgt.context','system',true), set_config('mgt.change_reason','Phase 8 browser security fixture',true)`);
async function staff(code, role, branch = null) {
  const email = `${code.toLowerCase()}.${RUN.toLowerCase()}@security-test.invalid`;
  const sp = await admin.query(`INSERT INTO public.staff_profiles(display_name,email,status,branch_id) VALUES($1,$2,'active',$3) RETURNING id`, [`${RUN} ${code}`, email, branch]);
  await admin.query(`INSERT INTO public.auth_users(email,password_hash,account_type,staff_id,status) VALUES($1,$2,'staff',$3,'active')`, [email, await hash(PASSWORD), sp.rows[0].id]);
  await admin.query(`INSERT INTO public.staff_user_roles(staff_id,role_id,branch_id) SELECT $1,id,$3 FROM public.staff_roles WHERE code=$2`, [sp.rows[0].id, role, branch]);
  return { email, staff_id: sp.rows[0].id };
}
const fin = await staff('FIN', 'FINANCE_OFFICER');
const cashier = await staff('CASH', 'CASHIER');
const pay = await admin.query(`SELECT p.id, p.amount FROM public.payments p WHERE p.status = 'succeeded' AND p.amount > 5
  AND p.amount - COALESCE((SELECT sum(r.amount) FROM public.refunds r WHERE r.payment_id=p.id AND r.status<>'rejected'),0) > 2 ORDER BY p.created_at DESC LIMIT 1`);
if (!pay.rowCount) { console.error('No captured payment on the disposable target; run tests/security/phase8-security.integration.mjs first.'); process.exit(4); }
const refund = await admin.query(`INSERT INTO public.refunds(payment_id,amount,reason,status,requested_by) VALUES($1,1.00,'Browser maker-checker check','requested',$2) RETURNING id`, [pay.rows[0].id, fin.staff_id]);
await admin.query('COMMIT');
const customerEmail = `cust.${RUN.toLowerCase()}@security-test.invalid`;

// ---------------------------------------------------------------- browser
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false }); };
const alertText = async page => (await page.locator('[role="alert"]').allInnerTexts()).join(' | ');
const inPageFetch = (page, path, method = 'GET') => page.evaluate(async ([p, m]) => {
  const r = await fetch(p, { method: m, credentials: 'same-origin', headers: m === 'GET' ? {} : { 'content-type': 'application/json' }, body: m === 'GET' ? undefined : '{}' });
  const body = await r.json().catch(() => ({})); return { status: r.status, body };
}, [path, method]);
// Phase 5 (website) note: "Sign in" and "My account" are now links in the site header and the sign-in
// form lives at /sign-in. Selectors were updated; every security assertion is unchanged.
const signInOrAccount = (page, name) => page.locator('header').getByRole('link', { name, exact: true });
async function signIn(page, email) {
  await page.goto(`${WEB}/`); await signInOrAccount(page, 'Sign in').first().click();
  const form = page.locator('#signin form');
  await form.locator('input[type="email"]').fill(email); await form.locator('input[type="password"]').fill(PASSWORD);
  await form.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('button', { name: 'Sign out' }).first().waitFor({ timeout: 10000 });
}

await check('Anonymous visitor opening /account gets the public site, not the portal', async () => {
  const ctx = await browser.newContext(); const page = await ctx.newPage();
  await page.goto(`${WEB}/account`); await page.waitForLoadState('networkidle');
  // Phase 5: /account now shows the public sign-in page to anonymous visitors (previously a redirect to /).
  expect(await page.getByRole('heading', { name: 'Sign in to continue' }).isVisible(), `no sign-in page on ${page.url()}`);
  expect(await page.locator('.mgt-portal, .mgt-customer-portal').count() === 0, 'customer portal rendered for anonymous visitor');
  expect(await signInOrAccount(page, 'My account').count() === 0 && await page.getByRole('button', { name: 'Sign out' }).count() === 0, 'portal navigation shown to anonymous visitor');
  const api = await inPageFetch(page, '/api/customer/profile'); expect(api.status === 401, `API returned ${api.status}`);
  await shot(page, '01-anonymous-account'); await ctx.close(); return 'public sign-in page, no portal, API 401';
});

await check('Customer sees no staff navigation and staff APIs refuse the customer session', async () => {
  const ctx = await browser.newContext(); const page = await ctx.newPage();
  await page.goto(`${WEB}/`);
  const reg = await page.evaluate(async ([email, password, name]) => (await fetch('/api/auth/register', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password, display_name: name }) })).status, [customerEmail, PASSWORD, `${RUN} Customer`]);
  expect(reg === 201 || reg === 200, `register ${reg}`);
  await page.reload(); await page.getByRole('button', { name: 'Sign out' }).first().waitFor();
  expect(await page.getByRole('button', { name: 'Operations' }).count() === 0, 'Operations shown to customer');
  expect(await page.getByRole('button', { name: 'Administration' }).count() === 0, 'Administration shown to customer');
  const fin = await inPageFetch(page, '/api/admin/finance'); expect(fin.status === 403, `finance ${fin.status}`);
  const appr = await inPageFetch(page, `/api/admin/refunds/${refund.rows[0].id}/approve`, 'POST'); expect(appr.status === 403, `approve ${appr.status}`);
  const book = await inPageFetch(page, '/api/admin/bookings'); expect(book.status === 403, `bookings ${book.status}`);
  await signInOrAccount(page, 'My account').first().click(); await page.waitForLoadState('networkidle');
  await shot(page, '02-customer-portal');
  // Revoke the session server-side, then use the portal: the UI must drop the protected view.
  await admin.query(`UPDATE public.auth_sessions SET revoked_at=now() WHERE user_id=(SELECT id FROM public.auth_users WHERE email=$1) AND revoked_at IS NULL`, [customerEmail]);
  // In-app navigation (no reload): leave the portal, then open it again so it reloads its data.
  await page.locator('header').getByRole('link', { name: 'Home', exact: true }).first().click(); await page.waitForURL(`${WEB}/`);
  await signInOrAccount(page, 'My account').first().click();
  await page.getByText('Your session has ended. Please sign in again to continue.').waitFor({ timeout: 10000 });
  expect(await page.getByRole('button', { name: 'Sign out' }).count() === 0, 'still shown as signed in');
  expect(await signInOrAccount(page, 'My account').count() === 0, 'portal navigation still shown');
  await shot(page, '03-customer-session-revoked'); await ctx.close();
  return 'nav hidden; finance/bookings/approve 403; revoked session cleared the portal';
});

await check('Cashier is not offered refund approval and a direct approval request is refused', async () => {
  const ctx = await browser.newContext(); const page = await ctx.newPage();
  await signIn(page, cashier.email);
  await page.getByRole('button', { name: 'Operations' }).click();
  await page.locator('.mgt-ops-nav').getByRole('button', { name: 'Finance' }).click();
  await page.getByRole('heading', { name: 'Invoices' }).waitFor();
  expect(await page.getByRole('button', { name: 'Approve request' }).count() === 0, 'Approve request shown to cashier');
  expect(await page.getByRole('button', { name: 'Administration' }).count() === 0, 'Administration shown to cashier');
  const appr = await inPageFetch(page, `/api/admin/refunds/${refund.rows[0].id}/approve`, 'POST');
  expect(appr.status === 403 && appr.body?.error?.request_id, `approve ${appr.status}`);
  await shot(page, '04-cashier-finance'); await ctx.close();
  return `hidden in UI; direct POST 403 (request ${String(appr.body.error.request_id).slice(0, 8)})`;
});

await check('Finance officer cannot approve their own refund request (maker-checker shown in UI)', async () => {
  const ctx = await browser.newContext(); const page = await ctx.newPage();
  await signIn(page, fin.email);
  await page.getByRole('button', { name: 'Operations' }).click();
  await page.locator('.mgt-ops-nav').getByRole('button', { name: 'Finance' }).click();
  await page.getByRole('heading', { name: 'Invoices' }).waitFor();
  const listed = await inPageFetch(page, '/api/admin/finance');
  expect(listed.status === 200 && listed.body.refunds.some(r => r.id === refund.rows[0].id), `refund not listed for finance officer (status ${listed.status}, ${listed.body.refunds?.length} refunds)`);
  const row = page.locator('tr', { hasText: refund.rows[0].id.slice(0, 8) });
  await row.getByRole('button', { name: 'Approve request' }).click();
  await page.locator('[role="alert"]').first().waitFor({ timeout: 10000 });
  const text = await alertText(page);
  expect(/different staff member|maker|not permitted/i.test(text) && /reference [0-9a-f]{8}/.test(text), `alert: ${text}`);
  const db = await admin.query(`SELECT status, approved_by FROM public.refunds WHERE id=$1`, [refund.rows[0].id]);
  expect(db.rows[0].status === 'requested' && !db.rows[0].approved_by, `refund changed: ${JSON.stringify(db.rows[0])}`);
  await shot(page, '05-finance-maker-checker');
  // Idle timeout: age the session beyond the idle window; a reload must not restore the portal.
  await admin.query(`UPDATE public.auth_sessions SET last_seen_at=now()-interval '13 hours' WHERE user_id=(SELECT id FROM public.auth_users WHERE email=$1) AND revoked_at IS NULL`, [fin.email]);
  await page.reload(); await page.waitForLoadState('networkidle');
  expect(await page.getByRole('button', { name: 'Operations' }).count() === 0, 'idle session still shows Operations');
  expect(await signInOrAccount(page, 'Sign in').count() > 0, 'sign-in not offered after idle timeout');
  await shot(page, '06-finance-idle-timeout'); await ctx.close();
  return `UI refusal: "${text.replace('×', '').trim().slice(0, 90)}"; refund unchanged; idle session signed out`;
});

await check('Refusals were audited with request correlation', async () => {
  const r = await admin.query(`SELECT count(*)::int n FROM public.audit_events WHERE action='security.access_denied' AND outcome='denied' AND correlation_id IS NOT NULL AND created_at > now()-interval '10 minutes'`);
  expect(r.rows[0].n >= 4, `only ${r.rows[0].n} denial audits`); return `${r.rows[0].n} denial audits in the last 10 minutes`;
});

await browser.close(); await admin.end();
const pass = results.filter(r => r.status === 'PASS').length;
console.log(`\nPhase 8 browser security checks ${RUN}: ${pass}/${results.length} passed`);
if (process.env.MGT_BROWSER_RESULTS) fs.writeFileSync(process.env.MGT_BROWSER_RESULTS, JSON.stringify({ run: RUN, web: WEB, finished_at: new Date().toISOString(), results }, null, 2));
process.exit(pass === results.length ? 0 : 1);
