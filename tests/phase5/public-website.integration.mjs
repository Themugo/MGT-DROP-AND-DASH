// Phase 5 public website API integration and security suite.
// Runs against the live API and a DISPOSABLE database prepared by tests/phase5/seed-public-catalogue.mjs
// (LND-ST published then paused, CLN-PC never published, LND-DC public prices hidden).
// Synthetic identities only (@security-test.invalid).
import pg from 'pg';
import { randomBytes } from 'node:crypto';

const API = process.env.MGT_API_URL || 'http://127.0.0.1:4179';
const db = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: false });
await db.connect();
const marker = await db.query(`SELECT value FROM public.system_metadata WHERE key='disposable_security_test_target'`).catch(() => ({ rows: [] }));
if (marker.rows[0]?.value !== 'true') { console.error('REFUSED: target is not marked as a disposable test database.'); process.exit(3); }

const results = [];
async function check(name, fn) {
  try { const d = await fn(); results.push({ name, ok: true }); console.log(`PASS  ${name}${d ? ` :: ${d}` : ''}`); }
  catch (e) { results.push({ name, ok: false }); console.log(`FAIL  ${name} :: ${e.message}`); }
}
const expect = (c, m) => { if (!c) throw new Error(m); };
function session() {
  let cookie = '';
  return async (method, path, body) => {
    const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = r.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
    const text = await r.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
    return { status: r.status, data, headers: r.headers };
  };
}
const anon = session();
const RUN = `p5api${Date.now().toString(36)}`;
const PASSWORD = `P5api-${randomBytes(9).toString('base64url')}!`;
async function customer(tag) {
  const s = session();
  const r = await s('POST', '/api/auth/register', { email: `${tag}.${RUN}@security-test.invalid`, password: PASSWORD, display_name: `${RUN} ${tag}`, phone: '' });
  if (r.status !== 201) throw new Error(`register ${tag}: ${r.status}`);
  return s;
}
const { data: { services } } = await anon('GET', '/api/public/services');
const all = (await db.query(`SELECT id,code,public_visible,paused FROM public.services`)).rows;
const id = code => all.find(s => s.code === code).id;
const pub = code => services.find(s => s.code === code);

// ---------------------------------------------------------------- public catalogue exposure
await check('Public catalogue lists only published, unpaused services', () => {
  const visible = all.filter(s => s.public_visible && !s.paused).map(s => s.code).sort();
  const listed = services.map(s => s.code).sort();
  expect(JSON.stringify(visible) === JSON.stringify(listed), `listed ${listed} vs published ${visible}`);
  return `${listed.length} listed`;
});
await check('Paused service (LND-ST) is hidden', () => expect(!pub('LND-ST'), 'paused service exposed'));
await check('Unpublished service (CLN-PC) is hidden', () => expect(!pub('CLN-PC'), 'unpublished service exposed'));
await check('Public payload carries no internal configuration', () => {
  const banned = ['readiness_checks', 'implementation_status', 'readiness_status', 'public_visible', 'paused', 'capability_requirements', 'public_price_visible', 'public_content', 'version'];
  for (const s of services) for (const k of banned) expect(!(k in s), `${s.code} exposes ${k}`);
  for (const s of services) for (const p of s.pricing) expect(!('id' in p) && !('price_book_id' in p) && !('price_rule_id' in p), `${s.code} exposes price ids`);
});
await check('Public price visibility is honoured (LND-DC hidden)', () => { const s = pub('LND-DC'); expect(s && s.prices_public === false && s.pricing.length === 0, 'hidden prices exposed'); });
await check('Indicative prices equal active approved rules', async () => {
  const r = await db.query(`SELECT s.code,r.pricing_basis,min(r.unit_rate)::text AS rate FROM public.price_rules r JOIN public.price_books b ON b.id=r.price_book_id JOIN public.services s ON s.id=r.service_id
    WHERE r.is_active AND b.status='active' AND s.public_price_visible AND r.unit_rate IS NOT NULL GROUP BY 1,2`);
  for (const s of services) for (const p of s.pricing) {
    const db = r.rows.find(x => x.code === s.code && x.pricing_basis === p.pricing_basis);
    expect(db && db.rate === p.from_rate, `${s.code} ${p.pricing_basis} ${p.from_rate} vs ${db?.rate}`);
  }
  return `${services.reduce((n, s) => n + s.pricing.length, 0)} public price lines verified`;
});
await check('Slugs are unique and URL-safe', () => {
  const slugs = services.map(s => s.slug);
  expect(new Set(slugs).size === slugs.length && slugs.every(x => /^[a-z0-9-]+$/.test(x)), 'bad slugs');
  expect(pub('LND-WF').slug === 'wash-and-fold', 'wash-and-fold slug');
});
await check('Availability mirrors branch and zone coverage', () => {
  const wf = pub('LND-WF');
  expect(wf.available_modes.includes('branch_dropoff') && wf.availability.branch_dropoff.branches >= 1, 'drop-off');
  expect(wf.available_modes.includes('collection_delivery') && wf.availability.collection_delivery.zones.length >= 1, 'collection');
});
await check('Sitemap lists published services only', async () => {
  const r = await anon('GET', '/api/public/sitemap.xml');
  expect(r.status === 200 && String(r.headers.get('content-type')).includes('xml'), 'not xml');
  for (const s of services) expect(r.data.includes(`/${s.service_family}/${s.slug}<`), `missing ${s.slug}`);
  expect(!r.data.includes('stain-and-special-treatment') && !r.data.includes('post-construction'), 'hidden service in sitemap');
});

// ---------------------------------------------------------------- administrator content control
const adminS = session();
await adminS('POST', '/api/auth/login', { email: process.env.MGT_TEST_ADMIN_EMAIL, password: process.env.MGT_TEST_ADMIN_PASSWORD });
const custA = await customer('a'), custB = await customer('b');
await check('Anonymous cannot change public content', async () => { const r = await anon('PATCH', `/api/admin/services/${id('LND-WF')}/public-content`, { content: {}, reason: 'x' }); expect(r.status === 401, `status ${r.status}`); });
await check('Customer cannot change public content', async () => { const r = await custA('PATCH', `/api/admin/services/${id('LND-WF')}/public-content`, { content: {}, reason: 'x' }); expect(r.status === 403, `status ${r.status}`); });
await check('Unsafe image URLs are rejected', async () => {
  for (const url of ['javascript:alert(1)', '//evil.example/x.png', 'http://insecure.example/x.png', 'data:image/png;base64,AAAA']) {
    const r = await adminS('PATCH', `/api/admin/services/${id('LND-IO')}/public-content`, { content: { image_url: url }, reason: 'Phase 5 test' });
    expect(r.status === 400, `${url} -> ${r.status}`);
  }
});
await check('Public content change is audited and reaches the website', async () => {
  const r = await adminS('PATCH', `/api/admin/services/${id('LND-IO')}/public-content`, { content: { summary: `Pressed and inspected ${RUN}` }, public_price_visible: true, reason: 'Phase 5 test' });
  expect(r.status === 200, `status ${r.status}`);
  const p = await anon('GET', '/api/public/services');
  expect(p.data.services.find(s => s.code === 'LND-IO').content.summary.includes(RUN), 'summary not public');
  const a = await db.query(`SELECT 1 FROM public.audit_events WHERE action='service.public_content.updated' AND entity_id=$1`, [id('LND-IO')]);
  expect(a.rowCount > 0, 'no audit event');
});
await check('Public content cannot publish a service', async () => {
  const r = await adminS('PATCH', `/api/admin/services/${id('CLN-PC')}/public-content`, { content: { summary: 'x' }, public_price_visible: true, reason: 'Phase 5 test' });
  expect(r.status === 200, `status ${r.status}`);
  const p = await anon('GET', '/api/public/services');
  expect(!p.data.services.some(s => s.code === 'CLN-PC'), 'content update published the service');
});

// ---------------------------------------------------------------- booking and quote boundaries
const branch = (await anon('GET', `/api/public/branches?service_id=${id('LND-WF')}&mode=branch_dropoff`)).data.branches[0];
const zones = pub('LND-WF').availability.collection_delivery.zones;
const southZone = (await anon('GET', '/api/public/zones')).data.zones.find(z => !zones.some(x => x.id === z.id));
await check('Unauthenticated booking is refused', async () => { const r = await anon('POST', '/api/customer/bookings', { service_id: id('LND-WF'), fulfilment_mode: 'branch_dropoff', branch_id: branch.id }); expect(r.status === 401, `status ${r.status}`); });
await check('Paused service cannot be priced or booked', async () => {
  const p = await custA('POST', '/api/customer/pricing/preview', { service_id: id('LND-ST'), pricing_basis: 'per_item', quantity: '1' });
  const b = await custA('POST', '/api/customer/bookings', { service_id: id('LND-ST'), fulfilment_mode: 'branch_dropoff', branch_id: branch.id, pricing_input: { pricing_basis: 'per_item', quantity: '1' } });
  expect(p.status === 409 && b.status === 409, `preview ${p.status} booking ${b.status}`);
});
await check('Unpublished service cannot be booked or quoted', async () => {
  const b = await custA('POST', '/api/customer/bookings', { service_id: id('CLN-PC'), fulfilment_mode: 'onsite' });
  const q = await custA('POST', '/api/customer/quotes', { service_id: id('CLN-PC'), fulfilment_mode: 'onsite' });
  expect(b.status === 409 && q.status === 409, `booking ${b.status} quote ${q.status}`);
});
await check('Invalid service identifiers are rejected', async () => {
  const a = await custA('POST', '/api/customer/bookings', { service_id: 'not-a-uuid', fulfilment_mode: 'branch_dropoff' });
  const b = await custA('POST', '/api/customer/bookings', { service_id: '00000000-0000-4000-8000-000000000000', fulfilment_mode: 'branch_dropoff', branch_id: branch.id });
  expect([400, 409].includes(a.status) && b.status === 409, `${a.status} ${b.status}`);
});
await check('Quote request refused where quotes are not enabled', async () => { const r = await custA('POST', '/api/customer/quotes', { service_id: id('LND-WI'), fulfilment_mode: 'branch_dropoff', branch_id: branch.id }); expect(r.status === 409, `status ${r.status}`); });
let bookingA;
await check('Client-supplied prices are ignored; server calculates', async () => {
  const key = `p5-${RUN}-1`;
  const r = await custA('POST', '/api/customer/bookings', { service_id: id('LND-WF'), fulfilment_mode: 'branch_dropoff', branch_id: branch.id, idempotency_key: key, scope: { customer_segment: 'residential' },
    pricing_input: { pricing_basis: 'per_kg', quantity: '4', unit_rate: '1.00' }, estimated_total: '1.00', price: { total: '1.00' }, total: '1.00' });
  expect(r.status === 201, `status ${r.status} ${JSON.stringify(r.data)}`);
  bookingA = r.data.booking;
  expect(bookingA.estimated_total === '600.00', `estimate ${bookingA.estimated_total}`); // 4 kg x 150.00 (synthetic rate), above 450.00 minimum
  return `estimate ${bookingA.estimated_total}`;
});
await check('Minimum charge from the approved rule is applied', async () => {
  const r = await custA('POST', '/api/customer/pricing/preview', { service_id: id('LND-WF'), pricing_basis: 'per_kg', quantity: '1', branch_id: branch.id, customer_segment: 'residential' });
  expect(r.status === 200 && r.data.price.total === '450.00', `total ${r.data?.price?.total}`);
});
await check('Idempotent resubmission returns the same booking', async () => {
  const r = await custA('POST', '/api/customer/bookings', { service_id: id('LND-WF'), fulfilment_mode: 'branch_dropoff', branch_id: branch.id, idempotency_key: `p5-${RUN}-1`, pricing_input: { pricing_basis: 'per_kg', quantity: '4' } });
  expect([200, 201].includes(r.status) && r.data.booking.id === bookingA.id, `status ${r.status}`);
});
await check('Booking ownership: another customer cannot read or cancel it', async () => {
  const list = await custB('GET', '/api/customer/bookings');
  expect(!list.data.bookings.some(b => b.id === bookingA.id), 'listed for B');
  const d = await custB('GET', `/api/customer/bookings/${bookingA.id}`);
  const c = await custB('POST', `/api/customer/bookings/${bookingA.id}/cancel`, { reason: 'x' });
  expect(d.status === 404 && c.status === 404, `detail ${d.status} cancel ${c.status}`);
});
await check('Collection outside covered zones is refused', async () => {
  const addr = await custB('POST', '/api/customer/addresses', { label: 'South', address: { line1: 'Synthetic 1', area: 'Test', city: 'Test City' }, zone_id: southZone.id });
  expect(addr.status === 201, `address ${addr.status}`);
  const r = await custB('POST', '/api/customer/bookings', { service_id: id('LND-WF'), fulfilment_mode: 'collection_delivery', address_id: addr.data.address.id, pricing_input: { pricing_basis: 'per_kg', quantity: '3' } });
  expect(r.status === 409, `status ${r.status}`);
});
await check('Another customer\'s address cannot be used', async () => {
  const own = (await custB('GET', '/api/customer/addresses')).data.addresses[0];
  const r = await custA('POST', '/api/customer/bookings', { service_id: id('LND-WF'), fulfilment_mode: 'collection_delivery', address_id: own.id });
  expect(r.status === 404, `status ${r.status}`);
});
await check('Covered collection booking and quote request succeed', async () => {
  const addr = await custA('POST', '/api/customer/addresses', { label: 'North', address: { line1: 'Synthetic 2', area: 'Test', city: 'Test City' }, zone_id: zones[0].id });
  const b = await custA('POST', '/api/customer/bookings', { service_id: id('LND-WF'), fulfilment_mode: 'collection_delivery', address_id: addr.data.address.id, idempotency_key: `p5-${RUN}-2`, scope: { customer_segment: 'residential', details: { special_care: 'none' } }, pricing_input: { pricing_basis: 'per_kg', quantity: '5' } });
  const q = await custA('POST', '/api/customer/quotes', { service_id: id('CLN-CP'), fulfilment_mode: 'onsite', address_id: addr.data.address.id, scope: { customer_segment: 'commercial', notes: 'Synthetic', details: { premises_type: 'Office' } } });
  expect(b.status === 201 && q.status === 201, `booking ${b.status} quote ${q.status}`);
});
await check('Customers cannot reach administrator APIs', async () => {
  for (const p of ['/api/admin/services', '/api/admin/pricing', '/api/admin/bookings']) { const r = await custA('GET', p); expect(r.status === 403, `${p} ${r.status}`); }
  for (const p of ['/api/admin/services', '/api/customer/bookings']) { const r = await anon('GET', p); expect(r.status === 401, `anon ${p} ${r.status}`); }
});

await db.end();
const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} Phase 5 API checks passed`);
process.exit(failed ? 1 : 0);
