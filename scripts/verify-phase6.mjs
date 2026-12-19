import fs from 'node:fs';
import assert from 'node:assert/strict';
const server=fs.readFileSync(new URL('../server/index.mjs',import.meta.url),'utf8');
const migration=fs.readFileSync(new URL('../database/migrations/0006_customer_portal.sql',import.meta.url),'utf8');
// Phase 6 completion (2026-12-19): the portal is split into src/CustomerPortal.tsx (shell) and
// src/portal/*.tsx (sections). The checks below read all of them together; their intent is unchanged.
const portalDir=new URL('../src/portal/',import.meta.url);
const portal=[fs.readFileSync(new URL('../src/CustomerPortal.tsx',import.meta.url),'utf8'),...fs.readdirSync(portalDir).filter(f=>/\.tsx?$/.test(f)).map(f=>fs.readFileSync(new URL(f,portalDir),'utf8'))].join('\n');
const completion=fs.readFileSync(new URL('../database/migrations/0009_customer_portal_completion.sql',import.meta.url),'utf8');
const support=fs.readFileSync(new URL('../src/CustomerSupportInbox.tsx',import.meta.url),'utf8');
const portalDomain=fs.readFileSync(new URL('../server/lib/customer-portal.mjs',import.meta.url),'utf8');
const checks=[
  ['customer booking detail is owner scoped',/WHERE b\.id=\$1 AND b\.customer_id=\$2/.test(server)],
  ['customer invoice detail is owner scoped',/WHERE i\.id=\$1 AND i\.customer_id=\$2/.test(server)],
  ['customer support list is owner scoped',/FROM public\.support_tickets t LEFT JOIN public\.bookings b ON b\.id=t\.booking_id AND b\.customer_id=t\.customer_id WHERE t\.customer_id=\$1/.test(server)],
  ['customer support messages hide internal notes',/ticket_id=\$1 AND is_internal=false/.test(server)],
  ['notification read action is owner scoped',/WHERE id=\$1 AND customer_id=\$2 AND channel='in_app'/.test(server)],
  ['password change revokes other sessions',/id<>\$2 AND revoked_at IS NULL/.test(server)],
  ['server-side invoice balances are calculated',/outstanding_balance/.test(server)],
  ['dashboard financial summary is calculated server-side by currency',/api\/customer\/overview/.test(server)&&/outstanding_balances/.test(server)&&/GROUP BY currency/.test(server)],
  ['support message and event history are append-only',/support_messages_immutable/.test(migration)&&/support_ticket_events_immutable/.test(migration)],
  ['support ticket transitions are guarded in PostgreSQL',/mgt_guard_support_ticket_transition/.test(migration)&&/support_ticket_status_guard/.test(migration)],
  ['support references are ownership constrained',/support_ticket_booking_customer_fk/.test(migration)&&/support_ticket_invoice_customer_fk/.test(migration)&&/support_ticket_invoice_order_customer_fk/.test(migration)],
  ['notification read state is persisted',/ADD COLUMN IF NOT EXISTS read_at timestamptz/.test(migration)],
  ['customer portal includes all primary sections',['Overview','My Bookings','Track Services','Quotations','Invoices & Payments','Addresses','Support Centre','Notifications','My Account','Sign Out'].every(label=>portal.includes(`'${label}'`)||portal.includes(`>${label}<`))],
  ['customer portal uses existing customer APIs',/\/api\/customer\/bookings/.test(portal)&&/\/api\/customer\/quotes/.test(portal)&&/\/api\/customer\/invoices/.test(portal)],
  ['support staff inbox is integrated',/\/api\/ops\/support/.test(support)&&/is_internal/.test(support)],
  ['support staff APIs require existing support permission',/requirePermission\(actor,'customer\.support'\)/.test(server)],
  ['password changes verify current password and revoke other sessions',/verifyPassword\(currentPassword/.test(server)&&/id<>\$2 AND revoked_at IS NULL/.test(server)],
  ['quote and cancellation notifications are enqueued',/template:'quote_requested'/.test(server)&&/template:'booking_cancelled'/.test(server)],
  ['customer-safe notification allow-list exists',/notificationKeys/.test(portalDomain)&&/quote_number/.test(portalDomain)],
  ['notifications can open their related customer record',/function linkFor/.test(portal)&&/p\.booking_id/.test(portal)&&/p\.invoice_id/.test(portal)&&/p\.ticket_id/.test(portal)],
  // ---- Phase 6 completion
  ['0009 is additive (no DROP TABLE / DELETE of business rows)',!/DROP TABLE|DELETE FROM public\.(bookings|customers|invoices|payments)/i.test(completion)],
  ['tracking is recorded by database triggers, not simulated',/mgt_record_service_progress/.test(completion)&&/zz_laundry_jobs_progress/.test(completion)&&/zz_cleaning_jobs_progress/.test(completion)&&/zz_fulfilment_legs_progress/.test(completion)],
  ['complaint transitions are guarded in PostgreSQL',/mgt_guard_complaint_transition/.test(completion)&&/complaints_status_guard/.test(completion)],
  ['new trigger functions are not executable by PUBLIC or mgt_app',/REVOKE EXECUTE ON FUNCTION public\.mgt_record_service_progress\(\), public\.mgt_guard_complaint_transition\(\) FROM PUBLIC, mgt_app/.test(completion)],
  ['booking changes are re-checked by server capabilities',/bookingCapabilities/.test(server)&&/modification_not_allowed/.test(server)],
  ['documents are owner-checked, no-store and CSP-locked',/\/api\/customer\/documents\//.test(server)&&/no-store, private/.test(server)&&/default-src 'none'/.test(server)],
  ['password reset stores only a token hash and answers generically',/password-reset\/request/.test(server)&&/delivery_configured:/.test(server)&&/auth_password_reset_tokens\(user_id,token_hash,expires_at\)/.test(server)],
  ['portal never marks a payment received before the server does',/waiting for confirmation/.test(portal)&&!/payment (was )?successful/i.test(portal)],
  ['portal does not hard-code prices',!/unit_rate|KES\s?\d/.test(portal)],
  ['support authors are relationally linked to auth/staff identities',/author_user_id uuid REFERENCES public.auth_users/.test(migration)&&/author_staff_id uuid REFERENCES public.staff_profiles/.test(migration)],
  ['live payment initiation is not enabled by Phase 6',/live_providers_enabled:false/.test(server)],
];
for(const [name,ok] of checks){console.log(`${ok?'PASS':'FAIL'} ${name}`);assert.ok(ok,name);}
console.log(`Phase 6 verification: ${checks.length}/${checks.length} passed.`);
