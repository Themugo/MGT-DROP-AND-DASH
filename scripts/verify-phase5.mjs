import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

const root = process.cwd();
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const checks = [];
const check = (name, condition, detail = '') => checks.push({ name, pass: Boolean(condition), detail });
const app = read('src/App.tsx');
const site = read('src/PublicWebsite.tsx');
const styles = read('src/styles.css');
const api = read('server/index.mjs');
const seed = read('database/migrations/0002_service_business_domain.sql');
const html = read('index.html');

const serviceSeed = seed.match(/FROM \(VALUES([\s\S]*?)\) AS v\(category_code, code, name/);
const serviceRows = serviceSeed ? [...serviceSeed[1].matchAll(/\('(?:LAUNDRY|RESIDENTIAL_CLEANING|COMMERCIAL_CLEANING|SPECIALIST_CLEANING)'\s*,\s*'[^']+'/g)].length : 0;
check('Canonical 15-service seed remains present', serviceRows === 15, `Detected ${serviceRows} canonical service seed rows.`);
check('Public service catalogue uses canonical public view', /FROM public\.public_service_catalogue/.test(api) && /GET' && path === '\/api\/public\/services'/.test(api));
check('Public service catalogue pages render only API-provided services', /services\.filter\(s => s\.service_family/.test(site) && /publicServices/.test(app));
check('Individual service detail route is code-slug based', /\/services\/\$\{slug\}/.test(app) && /service-detail/.test(app) && /slugify\(s\.code\)/.test(site));
check('Public routes include home, services, pricing, how-it-works and contact', ['/services','/pricing','/how-it-works','/contact'].every(route => app.includes(`'${route}'`)));
check('Public pricing avoids fabricated amounts', /approved MGT rates/.test(site) && !/KES\s*[0-9]/.test(site));
check('Existing server pricing preview is preserved', /\/api\/customer\/pricing\/preview/.test(app) && /\/api\/customer\/pricing\/preview/.test(api));
check('Existing booking and quotation APIs are reused', /\/api\/customer\/bookings/.test(app) && /\/api\/customer\/quotes/.test(app) && /\/api\/customer\/bookings/.test(api) && /\/api\/customer\/quotes/.test(api));
check('No second cart or retail checkout introduced', !/shopping cart|add to cart|product checkout/i.test(site));
check('Responsive public navigation and mobile layout exist', /mgt-menu-toggle/.test(app) && /aria-expanded/.test(app) && /@media\(max-width:760px\)/.test(styles));
check('SEO metadata and robots policy exist', /og:title/.test(html) && /name="description"/.test(html) && existsSync(resolve(root, 'public/robots.txt')));
check('Accessibility foundations exist', /aria-label="Main navigation"/.test(app) && /aria-expanded/.test(app) && /:focus-visible/.test(styles));
check('No Phase 5 migration added', !existsSync(resolve(root, 'database/migrations/0006_phase5_public_website.sql')));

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
