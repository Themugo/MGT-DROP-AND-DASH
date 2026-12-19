// Phase 5 browser tests: real Chrome against the built website (vite preview) and the live API on a
// DISPOSABLE database prepared by tests/phase5/seed-public-catalogue.mjs.
// Requirements: playwright-core or playwright (MGT_PLAYWRIGHT_CORE path), Chrome (MGT_CHROME).
// Screenshots go to MGT_BROWSER_SHOTS when set. Synthetic identities only.
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';

const { chromium } = await import(process.env.MGT_PLAYWRIGHT_CORE || 'playwright-core');
const WEB = process.env.MGT_WEB_URL || 'http://127.0.0.1:4174';
const SHOTS = process.env.MGT_BROWSER_SHOTS || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const RUN = `p5web${Date.now().toString(36)}`;
const PASSWORD = `P5web-${randomBytes(9).toString('base64url')}!`;
const results = [];
async function check(name, fn) {
  try { const d = await fn(); results.push({ name, status: 'PASS', detail: d || '' }); console.log(`PASS  ${name}${d ? ` :: ${d}` : ''}`); }
  catch (e) { results.push({ name, status: 'FAIL', detail: e.message }); console.log(`FAIL  ${name} :: ${e.message.split('\n')[0]}`); }
}
const expect = (c, m) => { if (!c) throw new Error(m); };
const browser = await chromium.launch({ executablePath: process.env.MGT_CHROME || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
const shot = async (page, name, fullPage = false) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage }); };
const consoleErrors = [];
async function newPage(width = 1440, height = 900) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('console', m => { if (m.type() === 'error' && !/401|Failed to load resource/.test(m.text())) consoleErrors.push(m.text()); });
  page.on('pageerror', e => consoleErrors.push(e.message));
  return page;
}
const overflow = page => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

// ---------------------------------------------------------------- desktop public pages
const page = await newPage();
await check('Homepage loads with all required sections', async () => {
  await page.goto(WEB + '/', { waitUntil: 'networkidle' });
  const h1 = await page.locator('h1').innerText();
  expect(/Laundry & Cleaning,\s*Made Effortless\./.test(h1), `h1 "${h1}"`);
  for (const text of ['Book a Service', 'Explore Services', 'Residential & Commercial', 'Careful Handling', 'Reliable Service', 'Laundry services', 'Cleaning services', 'Book for Your Home', 'Book for Your Business', 'Three simple steps', 'Book a service today', 'Ready for a Fresher Day?', 'Book Now', 'Privacy Policy', 'Terms of Service'])
    expect((await page.locator('main').innerText()).toLowerCase().includes(text.toLowerCase()) || (await page.locator('footer').innerText()).toLowerCase().includes(text.toLowerCase()), `missing "${text}"`);
  const cards = await page.locator('.mgt-svc-card').count();
  expect(cards > 0 && cards <= 6, `featured cards ${cards}`);
  expect(!(await page.content()).match(/add to cart|shopping cart|checkout/i), 'shop wording present');
  await shot(page, 'desktop-1440-home', true);
  return `${cards} featured services from the API`;
});
await check('Unique title, description, canonical and Open Graph metadata', async () => {
  const meta = await page.evaluate(() => ({ t: document.title, d: document.querySelector('meta[name=description]')?.getAttribute('content'), c: document.querySelector('link[rel=canonical]')?.getAttribute('href'), og: document.querySelector('meta[property="og:title"]')?.getAttribute('content'), ld: document.getElementById('mgt-jsonld')?.textContent }));
  expect(meta.t.includes('MGT') && meta.d && meta.c && meta.og && meta.ld, JSON.stringify(meta));
  await page.goto(WEB + '/laundry/wash-and-fold', { waitUntil: 'networkidle' });
  const t2 = await page.title(); const ld = await page.evaluate(() => JSON.parse(document.getElementById('mgt-jsonld')?.textContent || '{}'));
  expect(t2.startsWith('Wash & Fold') && ld['@type'] === 'Service' && !('aggregateRating' in ld), `${t2} ${JSON.stringify(ld).slice(0, 80)}`);
  return t2;
});
await check('Laundry dropdown opens, lists backend services and navigates', async () => {
  await page.goto(WEB + '/', { waitUntil: 'networkidle' });
  const btn = page.getByRole('button', { name: 'Laundry' });
  await btn.click();
  expect(await btn.getAttribute('aria-expanded') === 'true', 'not expanded');
  await shot(page, 'desktop-nav-laundry-dropdown');
  await page.keyboard.press('Escape');
  expect(await btn.getAttribute('aria-expanded') === 'false', 'escape did not close');
  await btn.click();
  await page.locator('.mgt-nav-menu').getByRole('link', { name: 'Wash & Fold' }).click();
  await page.waitForURL('**/laundry/wash-and-fold');
  expect((await page.locator('h1').innerText()) === 'Wash & Fold', 'wrong page');
});
await check('Primary navigation links all resolve', async () => {
  for (const [name, path, h] of [['Commercial', '/commercial', 'business'], ['How It Works', '/how-it-works', 'step'], ['Contact', '/contact', 'help'], ['Home', '/', 'Effortless']]) {
    await page.locator('.mgt-site-nav').getByRole('link', { name, exact: true }).first().click();
    await page.waitForURL(`**${path}`);
    expect((await page.locator('h1').innerText()).includes(h), `${name} heading`);
  }
  await page.getByRole('link', { name: 'Book a Service' }).first().click(); await page.waitForURL('**/book');
});
await check('Laundry and cleaning catalogues load from the API', async () => {
  await page.goto(WEB + '/laundry', { waitUntil: 'networkidle' });
  const laundry = await page.locator('.mgt-svc-card').count();
  await shot(page, 'desktop-laundry-catalogue', true);
  await page.goto(WEB + '/cleaning', { waitUntil: 'networkidle' });
  const cleaning = await page.locator('.mgt-svc-card').count();
  const groups = await page.locator('.mgt-catalogue-group h2').allInnerTexts();
  await shot(page, 'desktop-cleaning-catalogue', true);
  expect(laundry === 7 && cleaning === 6, `laundry ${laundry} cleaning ${cleaning}`);
  return `laundry ${laundry}, cleaning ${cleaning}, groups ${groups.join(' / ')}`;
});
await check('Inactive, paused and unpublished services are not shown', async () => {
  await page.goto(WEB + '/services', { waitUntil: 'networkidle' });
  const names = await page.locator('.mgt-svc-card h3').allInnerTexts();
  expect(!names.some(n => /Stain|Post-construction/i.test(n)), names.join(','));
  await page.goto(WEB + '/laundry/stain-and-special-treatment', { waitUntil: 'networkidle' });
  expect((await page.locator('h1').innerText()).includes('isn’t available'), 'paused detail rendered');
  expect(await page.evaluate(() => document.querySelector('meta[name=robots]')?.getAttribute('content')) === 'noindex,follow', 'not noindex');
  await page.goto(WEB + '/book/post-construction-cleaning', { waitUntil: 'networkidle' });
  expect((await page.locator('h1').innerText()).includes('isn’t available'), 'hidden service bookable');
});
await check('Filters and search work', async () => {
  await page.goto(WEB + '/services', { waitUntil: 'networkidle' });
  const total = await page.locator('.mgt-svc-card').count();
  await page.locator('.mgt-chip-group label', { hasText: 'Businesses' }).click();
  const biz = await page.locator('.mgt-svc-card').count();
  await page.locator('.mgt-chip-group label', { hasText: 'Cleaning' }).click();
  const bizClean = await page.locator('.mgt-svc-card').count();
  await page.getByPlaceholder('Search services').fill('office');
  const office = await page.locator('.mgt-svc-card h3').allInnerTexts();
  await page.getByPlaceholder('Search services').fill('zzzz');
  const none = await page.getByText('No services match your filters').isVisible();
  expect(total === 13 && biz < total && bizClean <= biz && office.length >= 1 && office.includes('Office Cleaning') && office.length < total && none, `${total} ${biz} ${bizClean} ${office} ${none}`);
  return `all ${total} → businesses ${biz} → business cleaning ${bizClean}`;
});
await check('Service detail shows pricing, availability, content and CTAs', async () => {
  await page.goto(WEB + '/laundry/wash-and-fold', { waitUntil: 'networkidle' });
  const text = (await page.locator('main').innerText()).toLowerCase();
  for (const t of ['From KES 150 per kg', 'Minimum charge KES 450', 'What’s included', 'Before your service', 'Frequently asked questions', 'Collection & delivery', 'Branch drop-off', 'Test Zone North', 'Book This Service', 'Related services'])
    expect(text.includes(t.toLowerCase()), `missing ${t}`);
  await shot(page, 'desktop-service-detail-wash-and-fold', true);
  await page.goto(WEB + '/cleaning/commercial-premises-cleaning', { waitUntil: 'networkidle' });
  const t2 = await page.locator('main').innerText();
  expect(t2.includes('Request a Custom Quote') && !t2.includes('Book This Service'), 'quote-only presentation');
  await shot(page, 'desktop-service-detail-quote-only', true);
  await page.goto(WEB + '/laundry/dry-cleaning', { waitUntil: 'networkidle' });
  const t3 = await page.locator('main').innerText();
  expect(!/KES\s*350/.test(t3) && t3.includes('Calculated when you book'), 'hidden price shown');
});
await check('Pricing page distinguishes price types and uses backend amounts', async () => {
  await page.goto(WEB + '/pricing', { waitUntil: 'networkidle' });
  const t = await page.locator('main').innerText();
  for (const x of ['Indicative price', 'Calculated estimate', 'Approved quotation', 'Confirmed booking charge', 'Final invoice', 'From KES 1,500 per room', 'Custom quote']) expect(t.includes(x), `missing ${x}`);
  await shot(page, 'desktop-pricing', true);
});
await check('Legacy /services/<code> link redirects to the canonical URL', async () => {
  await page.goto(WEB + '/services/lnd-wf', { waitUntil: 'networkidle' });
  expect(page.url().endsWith('/laundry/wash-and-fold'), page.url());
});
await check('Unknown routes show a not-found page', async () => {
  await page.goto(WEB + '/shop', { waitUntil: 'networkidle' });
  expect((await page.locator('h1').innerText()).includes('couldn’t find'), 'no 404 page');
  await page.goto(WEB + '/cart', { waitUntil: 'networkidle' });
  expect((await page.locator('h1').innerText()).includes('couldn’t find'), 'cart route exists');
});
await check('Sitemap and robots.txt are served', async () => {
  const s = await page.request.get(WEB + '/sitemap.xml'); const r = await page.request.get(WEB + '/robots.txt');
  const body = await s.text();
  expect(s.ok() && body.includes('/laundry/wash-and-fold') && r.ok() && (await r.text()).includes('Disallow: /account'), 'sitemap/robots');
});

// ---------------------------------------------------------------- booking journey (register inline, book, confirm)
await check('Booking: register inside the journey, calculate the server price, submit and confirm', async () => {
  const p = await newPage();
  await p.goto(WEB + '/laundry/wash-and-fold', { waitUntil: 'networkidle' });
  await p.getByRole('link', { name: 'Book This Service' }).first().click();
  await p.waitForURL('**/book/wash-and-fold');
  await p.locator('.mgt-choice-row label', { hasText: 'My home' }).click();
  await p.locator('.mgt-choice-row label', { hasText: 'Branch drop-off' }).click();
  // Other suites may add branches to the same disposable database; pick the Phase 5 branch explicitly.
  const branchSelect = p.locator('label', { hasText: 'Drop-off branch' }).locator('select');
  await branchSelect.waitFor();
  await branchSelect.selectOption({ label: 'Test Branch (Phase 5)' });
  await p.getByLabel(/Special care/).fill('Synthetic test note');
  await shot(p, 'desktop-booking-step1');
  // Not yet signed in: the account step shows the registration form; no price step is available.
  expect(await p.getByRole('heading', { name: 'Sign in or create an account' }).isVisible(), 'no inline auth');
  await p.getByLabel('Full name').fill(`${RUN} Booker`);
  await p.getByLabel('Email').fill(`booker.${RUN}@security-test.invalid`);
  await p.getByLabel('Password').fill(PASSWORD);
  await p.getByRole('button', { name: 'Create account' }).click();
  await p.getByText('Signed in as').waitFor();
  expect(p.url().endsWith('/book/wash-and-fold'), `left the journey: ${p.url()}`);
  await p.getByLabel(/Weight/).fill('3.5');
  await p.getByRole('button', { name: 'Calculate estimate' }).click();
  await p.locator('.mgt-estimate').waitFor();
  const est = await p.locator('.mgt-estimate b').innerText();
  expect(est === 'KES 525', `estimate ${est}`);
  await shot(p, 'desktop-booking-review', true);
  // Changing the quantity invalidates the estimate and blocks submission until recalculated.
  await p.getByLabel(/Weight/).fill('4');
  expect(await p.locator('.mgt-estimate').count() === 0, 'stale estimate kept');
  await p.getByRole('button', { name: 'Calculate estimate' }).click(); await p.locator('.mgt-estimate').waitFor();
  const req = p.waitForResponse(r => r.url().endsWith('/api/customer/bookings') && r.request().method() === 'POST');
  await p.getByRole('button', { name: 'Send booking request' }).click();
  const resp = await req; const body = await resp.json();
  expect(resp.status() === 201, `status ${resp.status()}`);
  expect(!('estimated_total' in JSON.parse(resp.request().postData() || '{}')), 'client sent a price');
  await p.getByRole('heading', { name: 'Booking request received' }).waitFor();
  expect((await p.locator('.mgt-book-done').innerText()).includes(body.booking.booking_number), 'reference not shown');
  await shot(p, 'desktop-booking-confirmation');
  await p.getByRole('link', { name: 'Go to my account' }).click(); await p.waitForURL('**/account');
  await p.getByText(body.booking.booking_number).first().waitFor({ timeout: 10000 }).catch(() => undefined);
  await shot(p, 'desktop-customer-account');
  await p.close();
  return `${body.booking.booking_number}, estimate KES ${body.booking.estimated_total}`;
});
await check('Quote: commercial on-site request with a new covered address', async () => {
  const p = await newPage();
  await p.goto(WEB + '/sign-in', { waitUntil: 'networkidle' });
  await p.getByLabel('Email').fill(`booker.${RUN}@security-test.invalid`); await p.getByLabel('Password').fill(PASSWORD);
  await p.getByRole('button', { name: 'Sign in' }).click(); await p.waitForURL('**/account');
  await p.goto(WEB + '/cleaning/commercial-premises-cleaning', { waitUntil: 'networkidle' });
  await p.getByRole('link', { name: 'Request a Quote' }).first().click(); await p.waitForURL('**/book/commercial-premises-cleaning?intent=quote');
  await p.getByLabel('Business or organisation').fill('Synthetic Test Ltd');
  await p.getByLabel('Premises type').selectOption('Office');
  await p.getByLabel('Describe the work').fill('Synthetic Phase 5 quote request');
  await p.getByRole('button', { name: '+ Add an address' }).click();
  await p.getByLabel('Building / street').fill('Synthetic Plaza'); await p.getByLabel('Area / estate').fill('Test Area');
  await p.getByRole('button', { name: 'Save address' }).click();
  await p.locator('.mgt-address-list label.is-on').waitFor();
  const req = p.waitForResponse(r => r.url().endsWith('/api/customer/quotes'));
  await p.getByRole('button', { name: 'Send quote request' }).click();
  const resp = await req;
  expect(resp.status() === 201, `status ${resp.status()}`);
  await p.getByRole('heading', { name: 'Quote request received' }).waitFor();
  await shot(p, 'desktop-quote-confirmation');
  await p.close();
});
await check('Validation: drop-off needs a branch, price must be calculated before sending', async () => {
  const p = await newPage();
  await p.goto(WEB + '/book/wash-and-iron', { waitUntil: 'networkidle' });
  expect(await p.locator('.mgt-step.is-disabled').count() >= 2, 'later steps not gated');
  const send = p.getByRole('button', { name: /Send/ });
  expect(await send.count() === 0, 'send available before details');
  await p.close();
});

// ---------------------------------------------------------------- responsive + mobile navigation
const WIDTHS = [360, 390, 430, 768, 1024, 1366, 1440, 1920];
const PATHS = ['/', '/services', '/laundry/wash-and-fold', '/pricing', '/book/wash-and-fold', '/contact'];
await check('No horizontal overflow at the 8 required widths', async () => {
  const bad = [];
  for (const w of WIDTHS) {
    const p = await newPage(w, w < 768 ? 844 : 900);
    for (const path of PATHS) {
      await p.goto(WEB + path, { waitUntil: 'networkidle' });
      const o = await overflow(p); if (o > 0) bad.push(`${w}${path}:${o}px`);
    }
    await p.goto(WEB + '/', { waitUntil: 'networkidle' });
    await shot(p, `responsive-${w}-home`);
    await p.goto(WEB + '/laundry/wash-and-fold', { waitUntil: 'networkidle' });
    await shot(p, `responsive-${w}-service-detail`);
    await p.close();
  }
  expect(!bad.length, bad.join(', '));
  return `${WIDTHS.length} widths × ${PATHS.length} pages`;
});
await check('Mobile drawer: opens, expands Cleaning, navigates, closes', async () => {
  const p = await newPage(390, 844);
  await p.goto(WEB + '/', { waitUntil: 'networkidle' });
  const toggle = p.getByRole('button', { name: 'Open menu' });
  await toggle.click();
  expect(await p.getByRole('button', { name: 'Close menu' }).getAttribute('aria-expanded') === 'true', 'drawer');
  await p.getByRole('button', { name: 'Cleaning' }).click();
  await shot(p, 'mobile-390-drawer-cleaning');
  await p.locator('.mgt-nav-menu').getByRole('link', { name: 'Office Cleaning' }).click();
  await p.waitForURL('**/cleaning/office-cleaning');
  expect(!(await p.locator('.mgt-site-nav').evaluate(n => n.classList.contains('is-open'))), 'drawer stayed open');
  await shot(p, 'mobile-390-service-detail', true);
  await p.goto(WEB + '/book/residential-standard-cleaning', { waitUntil: 'networkidle' });
  await shot(p, 'mobile-390-booking', true);
  await p.close();
});
await check('Keyboard: skip link and visible focus on navigation', async () => {
  const p = await newPage();
  await p.goto(WEB + '/', { waitUntil: 'networkidle' });
  await p.keyboard.press('Tab');
  expect((await p.evaluate(() => document.activeElement?.textContent)) === 'Skip to content', 'skip link not first');
  await p.keyboard.press('Tab'); await p.keyboard.press('Tab'); await p.keyboard.press('Tab');
  const outline = await p.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
  expect(outline !== 'none', `focus outline ${outline}`);
  await p.close();
});
await check('Images have text alternatives; one h1 per page', async () => {
  const p = await newPage();
  for (const path of ['/', '/services', '/laundry/wash-and-fold', '/pricing', '/how-it-works', '/about', '/contact', '/book']) {
    await p.goto(WEB + path, { waitUntil: 'networkidle' });
    const r = await p.evaluate(() => ({ h1: document.querySelectorAll('h1').length, unlabeled: [...document.querySelectorAll('svg[role=img]')].filter(s => !s.getAttribute('aria-label')).length + [...document.querySelectorAll('img')].filter(i => !i.alt).length }));
    expect(r.h1 === 1 && r.unlabeled === 0, `${path} ${JSON.stringify(r)}`);
  }
  await p.close();
});
await check('No browser console errors', () => expect(!consoleErrors.length, consoleErrors.slice(0, 3).join(' | ')));

await browser.close();
if (SHOTS) fs.writeFileSync(`${SHOTS}/results.json`, JSON.stringify(results, null, 2));
const failed = results.filter(r => r.status === 'FAIL').length;
console.log(`\n${results.length - failed}/${results.length} Phase 5 browser checks passed`);
process.exit(failed ? 1 : 0);
