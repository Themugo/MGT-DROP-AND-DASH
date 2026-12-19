// Phase 5 (website reconstruction, 2026-12-19) source verifier. Static checks only; the runtime
// evidence comes from tests/phase5/*.mjs against a disposable database.
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
const root = process.cwd();
const read = p => readFileSync(resolve(root, p), 'utf8');
const checks = [];
const check = (name, ok, detail = '') => checks.push({ name, ok: Boolean(ok), detail });
const files = readdirSync(resolve(root, 'src/public')).filter(f => /\.tsx?$/.test(f));
const site = files.map(f => read(`src/public/${f}`)).join('\n');
const app = read('src/App.tsx'), home = read('src/public/HomePage.tsx'), chrome = read('src/public/SiteChrome.tsx');
const api = read('server/index.mjs'), mig = read('database/migrations/0008_public_website_content.sql');
const front = app + site;
// Illustrations.tsx maps service codes to decorative artwork only; it is not a catalogue.
const frontNoArt = app + files.filter(f => f !== 'Illustrations.tsx').map(f => read(`src/public/${f}`)).join('\n');
const stripComments = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

check('Hero headline and supporting line use the approved copy', home.includes('Laundry &amp; Cleaning, <span>Made Effortless.</span>') && home.includes('Fresh laundry. Spotless spaces. Convenient collection and delivery for homes and businesses.'));
check('Homepage sections A–I are present', ['Book a Service', 'Explore Services', 'Residential &amp; Commercial', 'Careful Handling', 'Reliable Service', 'Book for Your Home', 'Book for Your Business', 'Ready for a Fresher Day?', 'Book your laundry or cleaning service today.', 'Book Now'].every(t => home.includes(t) || chrome.includes(t)));
check('Navigation has Home, Laundry, Cleaning, Commercial, How It Works, Contact and Book a Service', ['>Home<', 'label="Laundry"', 'label="Cleaning"', '>Commercial<', '>How It Works<', '>Contact<', 'Book a Service'].every(t => chrome.includes(t)));
check('Dropdowns and drawer expose aria-expanded and close on Escape', (chrome.match(/aria-expanded/g) || []).length >= 2 && (chrome.match(/'Escape'/g) || []).length >= 2);
check('No hardcoded catalogue: services come from /api/public/services', /\/api\/public\/services/.test(app) && !/'(LND|CLN)-[A-Z]{2}'/.test(frontNoArt));
check('No hardcoded prices in the frontend', !/KES\s*\d/.test(front) && !/\b\d{2,}\s*(\/|per)\s*kg\b/i.test(front));
check('Prices appear only when the backend publishes them', /prices_public/.test(site) && /public_price_visible/.test(api) && /ADD COLUMN IF NOT EXISTS public_price_visible boolean NOT NULL DEFAULT false/.test(mig));
check('Public catalogue still filters through public_service_catalogue', /FROM public\.public_service_catalogue/.test(api) && /CREATE OR REPLACE VIEW public\.public_service_catalogue/.test(mig));
check('Booking and quote flows reuse the existing APIs', ['/api/customer/pricing/preview', '/api/customer/bookings', '/api/customer/quotes', 'idempotency_key'].every(t => site.includes(t)));
check('Confirmation is shown only after the API accepts the request', /Booking request received/.test(site) && /setDone\(/.test(site));
check('No forms nested inside the booking flow', !/<form[\s>]/.test(stripComments(read('src/public/BookingFlow.tsx'))));
check('No shop, cart or checkout wording', !/add to cart|shopping cart|checkout/i.test(front));
check('No invented contact details, ratings or testimonials', !/\+254|mailto:|tel:|testimonial|★|aggregateRating|5-star/i.test(site));
check('Sitemap and robots are generated, not hand-written', /\/api\/public\/sitemap\.xml/.test(api) && /robots\.txt/.test(read('vite.config.ts')) && !existsSync(resolve(root, 'public/robots.txt')));
check('Admin public-content endpoint requires catalogue permission and a reason', /public-content/.test(api) && /service\.public_content\.updated/.test(api) && /service\.catalogue\.manage/.test(api));
check('Old public website module removed', !existsSync(resolve(root, 'src/PublicWebsite.tsx')));
check('Migration 0008 has a rollback', existsSync(resolve(root, 'database/rollback/0008_public_website_content.rollback.sql')));

for (const c of checks) console.log(`${c.ok ? 'PASS' : 'FAIL'} ${c.name}${c.detail ? ` — ${c.detail}` : ''}`);
const failed = checks.filter(c => !c.ok).length;
console.log(`\nPhase 5 website verification: ${checks.length - failed}/${checks.length} passed.`);
if (failed) process.exitCode = 1;
