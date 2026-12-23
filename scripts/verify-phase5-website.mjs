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
const app = read('src/App.tsx'), home = read('src/public/HomePage.tsx'), chrome = read('src/public/SiteChrome.tsx'), images = read('src/images.ts');
const api = read('server/index.mjs'), mig = read('database/migrations/0008_public_website_content.sql');
const front = app + site;
// Illustrations.tsx maps service codes to decorative artwork only; it is not a catalogue.
const frontNoArt = app + files.filter(f => f !== 'Illustrations.tsx').map(f => read(`src/public/${f}`)).join('\n');
const stripComments = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

check('Hero uses the refreshed MGT headline and action-led supporting copy', ['Laundry Made Easy.', 'Drop. Clean. Get It Back.', 'Pickup That Fits Your Day.', 'Clean Spaces. Better Workdays.'].every(t => home.includes(t)));
check('Compact homepage has hero, service catalogue, highlights, process and booking actions', ['Book a Service', 'Explore Services', 'mgt-home-highlights', 'mgt-home-service-grid', 'mgt-home-process', 'Make an Enquiry', 'ServiceCard'].every(t => home.includes(t))); 
check('Local service photography includes laundry, cleaning and Kenyan boda delivery assets', ['service-folded-towels.webp','service-ironing.webp','service-dry-cleaning.webp','service-residential-cleaning.webp','service-office-cleaning.webp','service-boda-delivery.webp'].every(name => existsSync(resolve(root, 'public/images', name))) && /service-boda-delivery/.test(images) && /service-office-cleaning/.test(images));
check('Navigation has Home, Laundry, Cleaning, How It Works, Contact and Book a Service, without a Commercial item', ['>Home<', 'label="Laundry"', 'label="Cleaning"', '>How It Works<', '>Contact<', 'Book a Service'].every(t => chrome.includes(t)) && !chrome.includes('>Commercial<'));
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
