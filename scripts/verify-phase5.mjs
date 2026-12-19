import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

const root = process.cwd();
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const checks = [];
const check = (name, condition, detail = '') => checks.push({ name, pass: Boolean(condition), detail });
const app = read('src/App.tsx');
// Phase 5 website reconstruction (2026-12-19) replaced src/PublicWebsite.tsx with the src/public/ module.
// The checks below keep the original intent and read the new structure.
const publicDir = resolve(root, 'src/public');
const site = readdirSync(publicDir).filter(f => /\.(tsx?|css)$/.test(f)).sort().map(f => read(`src/public/${f}`)).join('\n');
const frontend = app + '\n' + site;
const styles = read('src/styles.css') + '\n' + read('src/public/site.css');
const api = read('server/index.mjs');
const seed = read('database/migrations/0002_service_business_domain.sql');
const html = read('index.html');
const vite = read('vite.config.ts');

const serviceSeed = seed.match(/FROM \(VALUES([\s\S]*?)\) AS v\(category_code, code, name/);
const serviceRows = serviceSeed ? [...serviceSeed[1].matchAll(/\('(?:LAUNDRY|RESIDENTIAL_CLEANING|COMMERCIAL_CLEANING|SPECIALIST_CLEANING)'\s*,\s*'[^']+'/g)].length : 0;
check('Canonical 15-service seed remains present', serviceRows === 15, `Detected ${serviceRows} canonical service seed rows.`);
check('Public service catalogue uses canonical public view', /FROM public\.public_service_catalogue/.test(api) && /GET' && path === '\/api\/public\/services'/.test(api));
check('Public service catalogue pages render only API-provided services', /\/api\/public\/services/.test(app) && /service_family === 'laundry'/.test(site) && !existsSync(resolve(root, 'src/PublicWebsite.tsx')));
check('Individual service detail route is slug based', /\/\$\{s\.service_family\}\/\$\{s\.slug\}/.test(site) && /page: 'service'/.test(site) && /publicServiceSlug/.test(api));
check('Public routes include home, services, laundry, cleaning, commercial, pricing, how-it-works and contact', ['/services','/laundry','/cleaning','/commercial','/pricing','/how-it-works','/contact'].every(route => site.includes(`'${route}'`)));
check('Public pricing avoids fabricated amounts', !/KES\s*[0-9]/.test(frontend) && /prices_public/.test(site) && /public_price_visible/.test(api));
check('Existing server pricing preview is preserved', /\/api\/customer\/pricing\/preview/.test(frontend) && /\/api\/customer\/pricing\/preview/.test(api));
check('Existing booking and quotation APIs are reused', /\/api\/customer\/bookings/.test(frontend) && /\/api\/customer\/quotes/.test(frontend) && /\/api\/customer\/bookings/.test(api) && /\/api\/customer\/quotes/.test(api));
check('No second cart or retail checkout introduced', !/shopping cart|add to cart|product checkout/i.test(frontend));
check('Responsive public navigation and mobile layout exist', /Open menu/.test(site) && /aria-expanded/.test(site) && /@media \(max-width: ?1080px\)/.test(styles));
check('SEO metadata and robots policy exist', /og:title/.test(html) && /name="description"/.test(html) && /robots\.txt/.test(vite) && /sitemap\.xml/.test(api) && /applyPageMeta/.test(app));
check('Accessibility foundations exist', /aria-label="Main navigation"/.test(site) && /aria-expanded/.test(site) && /:focus-visible/.test(styles) && /Skip to content/.test(app));
check('Phase 5 website migration is additive only (0008)', (() => {
  if (existsSync(resolve(root, 'database/migrations/0006_phase5_public_website.sql'))) return false;
  const m = read('database/migrations/0008_public_website_content.sql').split('\n').filter(l => !l.trim().startsWith('--')).join('\n');
  return !/\b(DROP\s+(TABLE|COLUMN|SCHEMA)|TRUNCATE|DELETE\s+FROM)\b/i.test(m) && /ADD COLUMN IF NOT EXISTS public_price_visible boolean NOT NULL DEFAULT false/.test(m);
})());

const phase4Commit = '24ee34ee4abce7ca6e6de948d0ea81881e72e677';
let migrationPreservation = true;
let migrationDetail = 'Migrations 0001–0005 match the Phase 4 baseline.';
try {
  for (const file of ['0001_foundation_metadata.sql','0002_service_business_domain.sql','0003_authenticated_identity.sql','0004_relational_integrity.sql','0005_phase4_operational_contracts.sql']) {
    const current = read(`database/migrations/${file}`);
    const prior = execFileSync('git', ['show', `${phase4Commit}:database/migrations/${file}`], { encoding: 'utf8' });
    if (current !== prior) migrationPreservation = false;
  }
} catch (error) {
  migrationPreservation = false;
  migrationDetail = `Could not verify migration baseline: ${error.message}`;
}
check('Phase 4 migrations 0001–0005 unchanged', migrationPreservation, migrationDetail);

const failures = checks.filter(item => !item.pass);
for (const item of checks) console.log(`${item.pass ? 'PASS' : 'FAIL'} ${item.name}${item.detail ? ` — ${item.detail}` : ''}`);
console.log(`\nPhase 5 source verification: ${checks.length - failures.length}/${checks.length} passed.`);
if (failures.length) process.exitCode = 1;
