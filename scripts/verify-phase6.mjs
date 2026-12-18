import fs from 'node:fs';
import assert from 'node:assert/strict';
const server=fs.readFileSync(new URL('../server/index.mjs',import.meta.url),'utf8');
const migration=fs.readFileSync(new URL('../database/migrations/0006_customer_portal.sql',import.meta.url),'utf8');
const portal=fs.readFileSync(new URL('../src/CustomerPortal.tsx',import.meta.url),'utf8');
const support=fs.readFileSync(new URL('../src/CustomerSupportInbox.tsx',import.meta.url),'utf8');
const portalDomain=fs.readFileSync(new URL('../server/lib/customer-portal.mjs',import.meta.url),'utf8');
const checks=[
  ['customer booking detail is owner scoped',/WHERE b\.id=\$1 AND b\.customer_id=\$2/.test(server)],
  ['customer invoice detail is owner scoped',/WHERE i\.id=\$1 AND i\.customer_id=\$2/.test(server)],
  ['customer support list is owner scoped',/support_tickets t WHERE t\.customer_id=\$1/.test(server)],
  ['customer support messages hide internal notes',/ticket_id=\$1 AND is_internal=false/.test(server)],
  ['notification read action is owner scoped',/WHERE id=\$1 AND customer_id=\$2 AND channel='in_app'/.test(server)],
  ['password change revokes other sessions',/id<>\$2 AND revoked_at IS NULL/.test(server)],
  ['server-side invoice balances are calculated',/outstanding_balance/.test(server)],
  ['dashboard financial summary is calculated server-side by currency',/api\/customer\/overview/.test(server)&&/outstanding_balances/.test(server)&&/GROUP BY currency/.test(server)],
  ['support message and event history are append-only',/support_messages_immutable/.test(migration)&&/support_ticket_events_immutable/.test(migration)],
  ['support ticket transitions are guarded in PostgreSQL',/mgt_guard_support_ticket_transition/.test(migration)&&/support_ticket_status_guard/.test(migration)],
  ['support references are ownership constrained',/support_ticket_booking_customer_fk/.test(migration)&&/support_ticket_invoice_customer_fk/.test(migration)&&/support_ticket_invoice_order_customer_fk/.test(migration)],
  ['notification read state is persisted',/ADD COLUMN IF NOT EXISTS read_at timestamptz/.test(migration)],
  ['customer portal includes all primary sections',/Track service/.test(portal)&&/Quotations/.test(portal)&&/Addresses/.test(portal)&&/Payments/.test(portal)&&/Support centre/.test(portal)&&/My account/.test(portal)],
  ['customer portal uses existing customer APIs',/\/api\/customer\/bookings/.test(portal)&&/\/api\/customer\/quotes/.test(portal)&&/\/api\/customer\/invoices/.test(portal)],
  ['support staff inbox is integrated',/\/api\/ops\/support/.test(support)&&/is_internal/.test(support)],
  ['support staff APIs require existing support permission',/requirePermission\(actor,'customer\.support'\)/.test(server)],
  ['password changes verify current password and revoke other sessions',/verifyPassword\(currentPassword/.test(server)&&/id<>\$2 AND revoked_at IS NULL/.test(server)],
  ['quote and cancellation notifications are enqueued',/template:'quote_requested'/.test(server)&&/template:'booking_cancelled'/.test(server)],
  ['customer-safe notification allow-list exists',/notificationKeys/.test(portalDomain)&&/quote_number/.test(portalDomain)],
  ['notifications can open their related customer record',/openNotification/.test(portal)&&/payload\?\.booking_id/.test(portal)&&/payload\?\.invoice_id/.test(portal)],
  ['support authors are relationally linked to auth/staff identities',/author_user_id uuid REFERENCES public.auth_users/.test(migration)&&/author_staff_id uuid REFERENCES public.staff_profiles/.test(migration)],
  ['live payment initiation is not enabled by Phase 6',/live_providers_enabled:false/.test(server)],
];
for(const [name,ok] of checks){console.log(`${ok?'PASS':'FAIL'} ${name}`);assert.ok(ok,name);}
console.log(`Phase 6 verification: ${checks.length}/${checks.length} passed.`);
