// Phase 5 test fixture: configure a published service catalogue on a DISPOSABLE database through the
// real administrator API (readiness evidence, verification, branch/zone coverage, price books,
// publication, public content), exactly as an administrator would. Used for website, booking and
// browser verification. All names, rates and copy are SYNTHETIC TEST DATA, not MGT business values.
//
// Requires: API on MGT_API_URL (default http://127.0.0.1:4179), a staff SUPER_ADMIN whose
// credentials are in MGT_TEST_ADMIN_EMAIL / MGT_TEST_ADMIN_PASSWORD, and DATABASE_URL pointing at a
// database marked system_metadata.disposable_security_test_target = 'true'.
import pg from 'pg';

const API = process.env.MGT_API_URL || 'http://127.0.0.1:4179';
const admin = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: false });
await admin.connect();
const marker = await admin.query(`SELECT value FROM public.system_metadata WHERE key='disposable_security_test_target'`).catch(() => ({ rows: [] }));
await admin.end();
if (marker.rows[0]?.value !== 'true') { console.error('REFUSED: target is not marked as a disposable test database.'); process.exit(3); }

let cookie = '';
async function call(method, path, body) {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const set = r.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${method} ${path} -> ${r.status} ${data?.error?.message || ''}`);
  return data;
}
const reason = 'Phase 5 disposable test fixture';
await call('POST', '/api/auth/login', { email: process.env.MGT_TEST_ADMIN_EMAIL, password: process.env.MGT_TEST_ADMIN_PASSWORD });
const { services } = await call('GET', '/api/admin/services');
const byCode = Object.fromEntries(services.map(s => [s.code, s]));

// Coverage: one drop-off branch, two collection / on-site zones.
const branches = (await call('GET', '/api/admin/branches')).branches;
let branch = branches.find(b => b.code === 'P5-TEST-BR');
if (!branch) branch = (await call('POST', '/api/admin/branches', { code: 'P5-TEST-BR', name: 'Test Branch (Phase 5)', address: { line1: 'Synthetic test address', city: 'Test City' } })).branch;
await call('PATCH', `/api/admin/branches/${branch.id}`, { is_active: true, reason });
const zonesNow = (await call('GET', '/api/admin/zones')).zones;
const zone = async (code, name) => zonesNow.find(z => z.code === code) || (await call('POST', '/api/admin/zones', { code, name })).zone;
const north = await zone('P5-TEST-N', 'Test Zone North'), south = await zone('P5-TEST-S', 'Test Zone South');
for (const z of [north, south]) await call('PATCH', `/api/admin/zones/${z.id}`, { is_active: true, reason });

// Synthetic indicative rates (KES) for the price book.
const RATES = {
  'LND-WF': [['per_kg', 'kg', '150.00']], 'LND-WI': [['per_kg', 'kg', '200.00'], ['per_garment', 'garment', '60.00']], 'LND-IO': [['per_garment', 'garment', '50.00']],
  'LND-DC': [['per_garment', 'garment', '350.00']], 'LND-BB': [['per_item', 'item', '800.00']], 'LND-ST': [['per_item', 'item', '300.00']], 'LND-DL': [['per_garment', 'garment', '120.00']],
  'LND-CL': [['per_kg', 'kg', '130.00']], 'CLN-RS': [['per_room', 'room', '1500.00']], 'CLN-RD': [['per_room', 'room', '2500.00']], 'CLN-RM': [['per_area', 'sq m', '90.00']],
  'CLN-OF': [['hourly', 'hour', '900.00']], 'CLN-UP': [['per_item', 'item', '2000.00']],
};
const priceState = await call('GET', '/api/admin/pricing');
if (!priceState.price_books.some(b => b.code === 'P5-TEST-PUBLIC' && b.status === 'active')) {
  const book = (await call('POST', '/api/admin/pricing/books', { code: 'P5-TEST-PUBLIC', name: 'Phase 5 test rates (synthetic)', customer_segment: 'both' })).price_book;
  for (const [code, rules] of Object.entries(RATES)) for (const [basis, unit, rate] of rules)
    await call('POST', '/api/admin/pricing/rules', { price_book_id: book.id, service_id: byCode[code].id, pricing_basis: basis, unit_label: unit, unit_rate: rate, ...(code === 'LND-WF' ? { minimum_charge: '450.00' } : {}) });
  await call('POST', `/api/admin/pricing/books/${book.id}/activate`, {});
}

// Services to publish (CLN-PC stays unpublished: not verified, must never appear publicly).
// LND-WF also accepts quotes: the Phase 8 regression suite reuses it as its quote fixture.
const PUBLISH = {
  'LND-WF': { bookable: true, quote_request_enabled: true }, 'LND-WI': { bookable: true }, 'LND-IO': { bookable: true }, 'LND-DC': { bookable: true }, 'LND-BB': { bookable: true },
  'LND-ST': { bookable: true }, 'LND-DL': { bookable: true }, 'LND-CL': { bookable: true, quote_request_enabled: true },
  'CLN-RS': { bookable: true }, 'CLN-RD': { bookable: true }, 'CLN-RM': { bookable: true, quote_request_enabled: true },
  'CLN-OF': { bookable: true, quote_request_enabled: true }, 'CLN-CP': { quote_request_enabled: true }, 'CLN-UP': { bookable: true, quote_request_enabled: true },
};
for (const [code, flags] of Object.entries(PUBLISH)) {
  const s = (await call('GET', '/api/admin/services')).services.find(x => x.code === code);
  // Known workflow order (documented Phase 4 finding): readiness is recalculated when a check changes,
  // so the implementation is verified first and the readiness checks are recorded afterwards.
  if (s.implementation_status !== 'verified') await call('PATCH', `/api/admin/services/${s.id}/implementation`, { status: 'verified', evidence_reference: `P5-TEST-VERIFY-${code}`, independent_verification: true, reason });
  const required = s.readiness_checks.filter(c => c.required);
  const pending = required.filter(c => c.status !== 'passed');
  for (const check of pending.length || s.readiness_status === 'ready' ? pending : required.slice(0, 1))
    await call('PATCH', `/api/admin/services/${s.id}/readiness`, { check_code: check.code, status: 'passed', evidence_reference: `P5-TEST-EVIDENCE-${code}-${check.code}`, reason });
  const modes = s.fulfilment_modes;
  if (modes.includes('branch_dropoff')) await call('PUT', `/api/admin/branches/${branch.id}/services`, { service_id: s.id, fulfilment_mode: 'branch_dropoff', is_enabled: true, reason });
  if (modes.includes('collection_delivery')) await call('PUT', `/api/admin/zones/${north.id}/services`, { service_id: s.id, fulfilment_mode: 'collection_delivery', is_enabled: true, reason });
  if (modes.includes('onsite')) for (const z of [north, south]) await call('PUT', `/api/admin/zones/${z.id}/services`, { service_id: s.id, fulfilment_mode: 'onsite', is_enabled: true, reason });
  if (!s.public_visible) await call('PATCH', `/api/admin/services/${s.id}/rollout`, { action: 'publish', reason, bookable: flags.bookable === true, quote_request_enabled: flags.quote_request_enabled === true });
  // Synthetic public copy; LND-DC keeps public prices hidden to exercise the visibility control.
  await call('PATCH', `/api/admin/services/${s.id}/public-content`, { reason, public_price_visible: code !== 'LND-DC', content: code === 'LND-WF' ? {
    summary: 'Everyday laundry washed, dried, folded and packed, ready to put away.',
    overview: 'Wash & Fold is our everyday laundry service. Your items are sorted, washed and dried, then folded, inspected and packed.\n\n[Synthetic Phase 5 test copy.]',
    inclusions: ['Sorting by colour and fabric', 'Washing and drying', 'Folding and packing', 'Quality inspection before return'],
    preparation: ['Empty all pockets', 'Separate items that need special care'],
    faqs: [{ question: 'Is my laundry weighed?', answer: 'Yes. Weight-based services are weighed at intake. [Synthetic test FAQ]' }],
  } : {} });
}
// Open capacity for wash & fold drop-off over the next days.
for (let d = 1; d <= 3; d++) {
  const start = new Date(Date.now() + d * 86400000); start.setUTCHours(6, 0, 0, 0);
  await call('POST', '/api/admin/capacity-slots', { service_id: byCode['LND-WF'].id, branch_id: branch.id, fulfilment_mode: 'branch_dropoff', starts_at: start.toISOString(), ends_at: new Date(start.getTime() + 2 * 3600000).toISOString(), capacity: 5 }).catch(() => undefined);
}
// Pause one published service: it must disappear from the website and refuse bookings.
const st = (await call('GET', '/api/admin/services')).services.find(x => x.code === 'LND-ST');
if (!st.paused) await call('PATCH', `/api/admin/services/${st.id}/rollout`, { action: 'pause', reason });
const pub = await (await fetch(`${API}/api/public/services`)).json();
console.log(JSON.stringify({ published: pub.services.map(s => s.code), branch: branch.id, zones: [north.id, south.id], paused: 'LND-ST', unpublished: 'CLN-PC' }));
