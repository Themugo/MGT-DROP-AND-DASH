import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const migration = fs.readFileSync(path.join(root, 'database/migrations/0002_service_business_domain.sql'), 'utf8');
const app = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
const staffPortal = fs.readFileSync(path.join(root, 'src/AdminOperationsPortal.tsx'), 'utf8');
const api = fs.readFileSync(path.join(root, 'server/index.mjs'), 'utf8');
const authMigration = fs.readFileSync(path.join(root, 'database/migrations/0003_authenticated_identity.sql'), 'utf8');
const css = fs.readFileSync(path.join(root, 'src/styles.css'), 'utf8');
const csv = fs.readFileSync(path.join(root, 'docs/mgt-reconstruction/phase-02/PHASE-02-SERVICE-ROLLOUT-AND-READINESS-MATRIX.csv'), 'utf8').trim().split(/\r?\n/);
const catalogueCsv = fs.readFileSync(path.join(root, 'docs/mgt-reconstruction/phase-02/PHASE-02-SERVICE-CATALOGUE-DRAFT.csv'), 'utf8').trim().split(/\r?\n/);
const docs = fs.readFileSync(path.join(root, 'docs/mgt-reconstruction/phase-02/PHASE-02-TECHNICAL-DOMAIN-AND-DATABASE-DESIGN.md'), 'utf8');
const roleCsv = fs.readFileSync(path.join(root, 'docs/mgt-reconstruction/phase-02/PHASE-02-ROLE-PERMISSION-MATRIX.csv'), 'utf8').trim().split(/\r?\n/);

const requiredTables = [
  'branches','service_zones','service_categories','services','service_variants',
  'branch_service_availability','service_zone_availability','service_capacity_slots',
  'service_readiness_checks','service_readiness_events','service_publication_events','service_category_events','price_books','price_rules',
  'customers','customer_addresses','cleaning_contracts','quotes','quote_revisions',
  'quote_approvals','scope_change_requests','bookings','booking_events','service_orders',
  'laundry_jobs','laundry_items','laundry_batches','laundry_batch_items','cleaning_recurring_schedules',
  'cleaning_jobs','cleaning_checklist_templates','cleaning_checklist_items',
  'cleaning_occurrences','cleaning_checklist_responses','fulfilment_legs','staff_profiles',
  'staff_roles','staff_permissions','staff_role_permissions','staff_user_roles','teams',
  'team_members','service_assignments','equipment_assets','equipment_assignments',
  'consumable_items','inventory_movements','quality_inspections','invoices','payments',
  'refunds','notifications','audit_events','complaints','rework_tasks','customer_reviews'
];
for (const table of requiredTables) {
  assert.match(migration, new RegExp(`CREATE TABLE public\\.${table}\\s*\\(`), `missing table ${table}`);
}

const requiredServices = ['LND-WF','LND-WI','LND-IO','LND-DC','LND-BB','LND-ST','LND-DL','LND-CL','CLN-RS','CLN-RD','CLN-RM','CLN-OF','CLN-CP','CLN-PC','CLN-UP'];
for (const code of requiredServices) {
  assert.ok(migration.includes(`'${code}'`), `missing seeded service ${code}`);
  assert.ok(csv.some((line) => line.startsWith(`${code},`)), `missing rollout matrix service ${code}`);
}
assert.equal(csv.length - 1, requiredServices.length, 'rollout matrix must contain exactly 15 services');
assert.equal(catalogueCsv.length - 1, requiredServices.length, 'service catalogue must contain exactly 15 services');
assert.equal(roleCsv.length - 1, 13, 'role matrix must contain 13 role definitions');
assert.ok(roleCsv.every((line) => line.split(',').length === roleCsv[0].split(',').length), 'role matrix CSV rows must have consistent columns');
for (const code of requiredServices) assert.ok(catalogueCsv.some((line) => line.startsWith(`${code},`)), `catalogue CSV missing ${code}`);

assert.match(migration, /CREATE VIEW public\.public_service_catalogue/);
assert.match(migration, /CREATE VIEW public\.public_service_categories/);
assert.match(migration, /collection_delivery/);
assert.match(migration, /branch_dropoff/);
assert.match(migration, /implementation_status = 'verified'/);
assert.match(migration, /readiness_status = 'ready'/);
assert.match(migration, /CREATE TRIGGER services_guard_public_state/);
assert.match(migration, /CREATE TRIGGER bookings_guard_public_service/);
assert.match(migration, /CREATE TRIGGER quotes_guard_public_service/);
assert.match(migration, /quote_request_enabled boolean NOT NULL DEFAULT false/);
assert.match(migration, /CREATE TRIGGER services_publication_audit/);
assert.match(migration, /CREATE TRIGGER service_categories_publication_audit/);
assert.match(migration, /CREATE TRIGGER service_publication_events_immutable/);
assert.match(migration, /CREATE TRIGGER audit_events_immutable/);
assert.match(migration, /mgt\.actor_id/);
assert.match(migration, /mgt\.change_reason/);
assert.match(migration, /A capacity slot is required before confirming a booking/);
assert.match(migration, /CREATE TRIGGER bookings_status_transition/);
assert.match(migration, /CREATE TRIGGER bookings_capacity_guard/);
assert.match(migration, /CREATE TRIGGER service_readiness_sync/);
assert.match(migration, /CREATE TRIGGER service_readiness_checks_no_delete/);
assert.match(migration, /CREATE TRIGGER laundry_jobs_status_transition/);
assert.match(migration, /CREATE TRIGGER cleaning_jobs_status_transition/);
assert.match(migration, /CREATE TRIGGER fulfilment_legs_status_transition/);
assert.match(migration, /GRANT SELECT, INSERT ON public\.service_publication_events, public\.service_category_events, public\.service_readiness_events, public\.audit_events/);
assert.match(migration, /REVOKE ALL ON public\.system_metadata, public\.schema_migrations FROM mgt_app/);
assert.doesNotMatch(migration, /GRANT\s+ALL\s+ON\s+ALL\s+TABLES/i);
const createdTables = new Set([...migration.matchAll(/CREATE TABLE public\.([a-z_]+)/gi)].map((match) => match[1]));
const runtimeGrant = migration.match(/GRANT SELECT, INSERT, UPDATE, DELETE ON([\s\S]*?)TO mgt_app;/i)?.[1] ?? '';
const runtimeTables = [...runtimeGrant.matchAll(/public\.([a-z_]+)/gi)].map((match) => match[1]);
assert.ok(runtimeTables.length > 0 && runtimeTables.every((table) => createdTables.has(table)), 'every runtime grant target must exist in the migration');
assert.doesNotMatch(migration, /INSERT INTO public\.price_rules[\s\S]*?VALUES\s*\(/i);
assert.match(app, /\/api\/auth\/me/);
assert.match(app, /\/api\/admin\/services/);
assert.match(app, /\/api\/customer\/bookings/);
assert.match(staffPortal, /\/api\/ops\/queue/); // Staff queues are now owned by the dedicated Admin/Operations workspace.
assert.match(app, /Independent verification evidence/);
assert.doesNotMatch(app, /const catalogue: Service\[\]/);
for (const table of ['auth_users','auth_sessions','auth_password_reset_tokens','api_idempotency_keys']) {
  assert.match(authMigration, new RegExp(`CREATE TABLE public\\.${table}\\s*\\(`), `missing auth table ${table}`);
}
for (const route of ['/api/auth/register','/api/auth/login','/api/auth/logout','/api/public/services','/api/public/capacity-slots','/api/admin/services','/api/admin/capacity-slots','/api/admin/quotes','/api/admin/bookings','/api/customer/bookings','/api/customer/quotes','/api/ops/queue']) {
  assert.ok(api.includes(route), `missing API route ${route}`);
}
assert.match(api, /MGT_RUNTIME_DATABASE_URL/);
assert.match(api, /mgt_app/);
assert.match(api, /timingSafeEqual/);
assert.match(api, /service\.rollout\.activate/);
assert.match(api, /customer_id=\$1/);
assert.match(api, /ensureBranchAccess/);
assert.match(api, /setActorContext/);
assert.match(api, /capacity_slot_id/);
assert.match(api, /timingSafeEqual/);
assert.doesNotMatch(authMigration, /DROP\s+(TABLE|SCHEMA|DATABASE)/i, 'auth migration must be additive and non-destructive');
assert.doesNotMatch(css, /fonts\.googleapis\.com|fonts\.gstatic\.com/i, 'local-first design must not require remote fonts');
assert.match(docs, /not applied to a live database/i);
assert.match(docs, /authentication or API service/i);

console.log(`PASS Phase 2 source-domain checks: ${requiredTables.length} table definitions, ${requiredServices.length} service seeds, rollout guards, workflow guards, least-privilege grants, authenticated API wiring and documentation boundary.`);
