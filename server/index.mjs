import { createServer } from 'node:http';
import { createHash, createHmac, randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { calculateLinePrice, addMoney } from './lib/pricing.mjs';
import { isSupportTransitionAllowed, customerTrackingLabel, customerNotificationPayload, bookingCapabilities, progressLabel, nextExpectedStep, kenyanAddress, billingDetails,
  ACTIVE_BOOKING_STATUSES, CANONICAL_BOOKING_STATUSES, SUPPORT_CATEGORIES, COMPLAINT_CATEGORIES, invoiceDocument, receiptDocument, quoteDocument, bookingConfirmationDocument } from './lib/customer-portal.mjs';
import { isFulfilmentTransitionAllowed, isJobTransitionAllowed } from './lib/operations.mjs';
import { publicServiceSlug, publicContentValue } from './lib/public-site.mjs';
import { promisify } from 'node:util';
import { Pool } from 'pg';

const scrypt = promisify(scryptCallback);
import { clientIp, healthBody, isSharedAddress, mockPaymentsAllowed, originHost, safeDecode, trimOldest } from './lib/http-security.mjs';
import { createSuperAdmin, setupTokenConfigured, setupTokenMatches, superAdminExists } from './lib/setup-admin.mjs';
const TRUST_PROXY = process.env.MGT_TRUST_PROXY === 'true';
const HOST = process.env.MGT_API_HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 4179);
const COOKIE = 'mgt_session';
const SESSION_DAYS = 7;
const MAX_BODY = 1024 * 1024;
const SESSION_IDLE_MINUTES = Math.min(Math.max(Number(process.env.MGT_SESSION_IDLE_MINUTES || 720), 5), SESSION_DAYS * 1440);
const loginAttempts = new Map();
const registrationAttempts = new Map();
const passwordChangeAttempts = new Map();
const pool = new Pool({ connectionString: process.env.MGT_RUNTIME_DATABASE_URL, max: 10, idleTimeoutMillis: 30000, connectionTimeoutMillis: 5000 });
// Phase 8: every API request runs in ONE transaction on ONE pooled connection with a
// transaction-local identity context (mgt.*) that PostgreSQL RLS policies enforce.
const requestStore = new AsyncLocalStorage();
const db = {
  query(text, params) {
    const store = requestStore.getStore();
    if (!store?.client) throw new Error('Database access outside a request context is not permitted.');
    // One request = one transaction on one client. Handlers that fan out with Promise.all are
    // serialised here so the client never receives overlapping queries (deprecated in pg@9).
    const run = (store.tail || Promise.resolve()).catch(() => {}).then(() => store.client.query(text, params));
    store.tail = run;
    return run;
  }
};
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DUMMY_PASSWORD_HASH = `scrypt$${'0'.repeat(32)}$${'0'.repeat(128)}`;
function rateLimited(map, key, limit, windowMs) {
  const now = Date.now();
  const recent = (map.get(key) || []).filter(t => now - t < windowMs);
  map.set(key, recent);
  trimOldest(map, 50000);
  return recent.length >= limit;
}
function noteAttempt(map, key) { const list = map.get(key) || []; list.push(Date.now()); map.set(key, list); }

class HttpError extends Error {
  constructor(status, message, code = 'request_error') { super(message); this.status = status; this.code = code; }
}
const sha256 = (v) => createHash('sha256').update(v).digest('hex');
const randomToken = () => randomBytes(32).toString('base64url');
const json = (res, status, body, headers = {}) => {
  // Inside a request transaction the response is held until COMMIT succeeds, so a client never
  // receives success for work that was rolled back.
  if (res.mgtDeferred) { res.mgtPending = { status, body, headers }; return; }
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'no-referrer',
    'permissions-policy': 'camera=(), microphone=(), geolocation=()',
    'cross-origin-resource-policy': 'same-origin',
    'content-security-policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
    ...(process.env.NODE_ENV === 'production' ? { 'strict-transport-security': 'max-age=31536000; includeSubDomains' } : {}),
    ...headers
  });
  // Phase 5: a string body with an explicit non-JSON content type (e.g. the XML sitemap) is sent as-is.
  res.end(typeof body === 'string' && headers['content-type'] && !String(headers['content-type']).startsWith('application/json') ? body : JSON.stringify(body));
};
const cookieValue = (req, name) => {
  const raw = req.headers.cookie || '';
  const item = raw.split(';').map(x => x.trim()).find(x => x.startsWith(`${name}=`));
  return item ? safeDecode(item.slice(name.length + 1)) : null;
};
const cookieHeader = (value, maxAge) => `${COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`;
async function readBody(req) {
  const chunks = []; let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new HttpError(413, 'Request body is too large.');
    chunks.push(chunk);
  }
  if (!chunks.length) { req.rawBody=Buffer.from('{}'); return {}; }
  const raw=Buffer.concat(chunks); req.rawBody=raw;
  try { return JSON.parse(raw.toString('utf8')); }
  catch { throw new HttpError(400, 'Request body must be valid JSON.', 'invalid_json'); }
}
const requiredString = (v, field, max = 200) => {
  if (typeof v !== 'string' || !v.trim() || v.trim().length > max) throw new HttpError(400, `${field} is required and must be no longer than ${max} characters.`);
  return v.trim();
};
// Phase 6: Kenyan address fields (county, town, estate, building, street, floor/unit, landmark).
const customerAddressValue = (value) => {
  try { return kenyanAddress(value); } catch (error) { throw new HttpError(400, error.message, 'invalid_address'); }
};
const emailValue = (v) => {
  const email = requiredString(v, 'Email', 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'Enter a valid email address.');
  return email;
};
const passwordValue = (v) => {
  if (typeof v !== 'string' || v.length < 12 || v.length > 200) throw new HttpError(400, 'Password must be between 12 and 200 characters.');
  return v;
};
async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const key = await scrypt(password, salt, 64);
  return `scrypt$${salt}$${Buffer.from(key).toString('hex')}`;
}
async function verifyPassword(password, encoded) {
  const [scheme, salt, hex] = String(encoded || '').split('$');
  if (scheme !== 'scrypt' || !salt || !hex) return false;
  const actual = Buffer.from(await scrypt(password, salt, 64));
  const expected = Buffer.from(hex, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
function assertSameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return;
  const host = req.headers.host;
  const source = originHost(origin);
  const localDevOrigin = process.env.NODE_ENV !== 'production' && ['127.0.0.1:4173','127.0.0.1:4174'].includes(source);
  if (!host || !source || (source !== host && !localDevOrigin)) throw new HttpError(403, 'Cross-origin request rejected.', 'origin_rejected');
}
async function dbIdentityCheck() {
  const raw = process.env.MGT_RUNTIME_DATABASE_URL;
  if (!raw) throw new Error('MGT_RUNTIME_DATABASE_URL is required; the API will not fall back to the migration account.');
  const u = new URL(raw);
  if (u.hostname !== '127.0.0.1' || u.port !== '55432' || u.pathname !== '/mgt_drop_dash' || decodeURIComponent(u.username) !== 'mgt_app') {
    throw new Error('Runtime database target must be mgt_app@127.0.0.1:55432/mgt_drop_dash.');
  }
  const r = await pool.query(`SELECT current_user AS db_user, current_database() AS db_name,
    current_setting('server_version_num')::int AS version_num,
    inet_server_port() AS server_port,
    inet_server_addr()::text AS server_address,
    (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) AS role_superuser,
    (SELECT rolcreatedb FROM pg_roles WHERE rolname=current_user) AS role_createdb,
    (SELECT rolcreaterole FROM pg_roles WHERE rolname=current_user) AS role_createrole,
    (SELECT rolbypassrls FROM pg_roles WHERE rolname=current_user) AS role_bypassrls`);
  const x = r.rows[0];
  const privateServerAddress = /^127\./.test(x.server_address||'') || /^10\./.test(x.server_address||'') ||
    /^192\.168\./.test(x.server_address||'') || /^172\.(1[6-9]|2\d|3[01])\./.test(x.server_address||'');
  if (x.db_user !== 'mgt_app' || x.db_name !== 'mgt_drop_dash' || x.version_num < 170000 || x.version_num >= 180000 ||
      x.server_port !== 5432 || !privateServerAddress || x.role_superuser || x.role_createdb || x.role_createrole || x.role_bypassrls) {
    throw new Error('Connected PostgreSQL identity, role privileges, version, server address or port does not match the authorised restricted MGT runtime target.');
  }
}
// Runs fn on a dedicated pooled connection inside its own transaction with the given context.
// Used for work that must commit independently of the request transaction (session resolution,
// failed-login and access-denial audit records, background workers).
async function withOwnTransaction(context, fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await applyContext(client, context);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; }
  finally { client.release(); }
}
async function applyContext(client, context) {
  const actor = context.actor || null;
  await client.query(`SELECT set_config('mgt.context',$1,true),set_config('mgt.user_id',$2,true),set_config('mgt.customer_id',$3,true),
      set_config('mgt.staff_id',$4,true),set_config('mgt.staff_scope',$5,true),set_config('mgt.branch_ids',$6,true),set_config('mgt.request_id',$7,true)`,
    [context.kind, actor?.id || '', actor?.customer_id || '', actor?.staff_id || '',
      actor?.account_type === 'staff' ? (actor.has_global_assignment ? 'global' : 'branch') : '',
      actor?.branch_ids?.length ? `{${actor.branch_ids.join(',')}}` : '{}', context.requestId || '']);
}
function currentRequest() { return requestStore.getStore() || null; }
// Temporarily elevates the current request transaction to the trusted system context for a
// server-controlled lookup (never for request-supplied SQL), then restores the caller context.
async function asSystem(fn) {
  const store = currentRequest();
  await applyContext(store.client, { kind: 'system', requestId: store.context.requestId });
  try { return await fn(store.client); }
  finally { await applyContext(store.client, store.context); }
}
async function getActor(req, requestId) {
  const token = cookieValue(req, COOKIE);
  if (!token || token.length > 200) return null;
  return withOwnTransaction({ kind: 'auth', requestId }, async client => {
    const result = await client.query(`
      SELECT u.id, u.email, u.account_type, u.customer_id, u.staff_id, u.status,
             c.display_name AS customer_name, sp.display_name AS staff_name, sp.branch_id,
             s.id AS session_id, s.expires_at, (s.last_seen_at < now() - interval '1 minute') AS touch_due
      FROM public.auth_sessions s
      JOIN public.auth_users u ON u.id = s.user_id
      LEFT JOIN public.customers c ON c.id = u.customer_id
      LEFT JOIN public.staff_profiles sp ON sp.id = u.staff_id
      WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now() AND u.status = 'active'
        AND s.last_seen_at > now() - make_interval(mins => $2::int)
        AND ((u.account_type='customer' AND c.status='active') OR (u.account_type='staff' AND sp.status='active'))
      LIMIT 1`, [sha256(token), SESSION_IDLE_MINUTES]);
    if (!result.rowCount) return null;
    const actor = result.rows[0];
    if (actor.touch_due) await client.query(`UPDATE public.auth_sessions SET last_seen_at=now() WHERE id=$1`, [actor.session_id]);
    delete actor.touch_due;
    actor.permissions = new Set();
    actor.global_permissions = new Set();
    actor.roles = [];
    actor.has_global_assignment = false;
    if (actor.account_type === 'staff') {
      actor.branch_ids = [];
      const roles = await client.query(`
        SELECT r.code, r.name, ur.branch_id, p.code AS permission
        FROM public.staff_user_roles ur
        JOIN public.staff_roles r ON r.id = ur.role_id
        LEFT JOIN public.staff_role_permissions rp ON rp.role_id = r.id
        LEFT JOIN public.staff_permissions p ON p.code = rp.permission_code
        WHERE ur.staff_id = $1`, [actor.staff_id]);
      for (const row of roles.rows) {
        if (!actor.roles.includes(row.code)) actor.roles.push(row.code);
        if (row.branch_id === null) actor.has_global_assignment = true;
        if (row.branch_id !== null && !actor.branch_ids.includes(row.branch_id)) actor.branch_ids.push(row.branch_id);
        if (row.permission) {
          actor.permissions.add(row.permission);
          if (row.branch_id === null) actor.global_permissions.add(row.permission);
        }
      }
      if (!actor.branch_ids.length && actor.branch_id) actor.branch_ids.push(actor.branch_id);
    } else {
      actor.permissions.add('customer.self.read');
      actor.permissions.add('customer.self.manage');
    }
    return actor;
  });
}
function requireActor(actor) { if (!actor) throw new HttpError(401, 'Sign in to continue.', 'unauthenticated'); return actor; }
function requireStaff(actor) { requireActor(actor); if (actor.account_type !== 'staff') throw new HttpError(403, 'Staff access is required.', 'forbidden'); }
function requirePermission(actor, permission) {
  requireStaff(actor);
  if (!actor.permissions.has(permission)) throw new HttpError(403, 'You do not have permission to perform this action.', 'forbidden');
}
function ensureBranchAccess(actor, branchId) {
  if (actor.global_permissions?.has('booking.read.all')) return;
  if (!branchId || !actor.branch_ids?.includes(branchId)) throw new HttpError(403,'Record is outside your assigned branch scope.','branch_scope_denied');
}
function ensureFinanceBranchAccess(actor, branchId) {
  if (actor.global_permissions?.has('finance.manage')) return;
  ensureBranchAccess(actor,branchId);
}
function requireGlobalPermission(actor, permission) {
  requirePermission(actor,permission);
  if(!actor.global_permissions?.has(permission)) throw new HttpError(403,'This configuration action requires a global administrator grant.','global_scope_required');
}
async function setActorContext(client, actor, reason) {
  const reference = actor?.account_type === 'staff' ? actor.staff_id : actor?.customer_id;
  await client.query(`SELECT set_config('mgt.actor_id',$1,true),set_config('mgt.change_reason',$2,true)`,
    [reference || '', String(reason || 'Authenticated workflow action').slice(0,500)]);
}
// Audit records are written in the same transaction as the business change they describe.
// actor_reference/actor_roles always come from the authenticated session, never the request body.
async function audit(client, actor, action, entityType, entityId, beforeState, afterState, reason = '', extra = {}) {
  const requestId = currentRequest()?.context?.requestId || extra.requestId || null;
  await client.query(`INSERT INTO public.audit_events(actor_type,actor_reference,action,entity_type,entity_id,before_state,after_state,reason,correlation_id,actor_roles,branch_id,outcome)
    VALUES($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,$9,$10,$11,$12)`,
    [actor?.account_type || 'system', actor?.id || null, action, entityType, entityId || null,
      beforeState == null ? null : JSON.stringify(beforeState), afterState == null ? null : JSON.stringify(afterState), String(reason || '').slice(0,1000),
      requestId && UUID_RE.test(requestId) ? requestId : null, actor?.roles || [], extra.branchId || null, extra.outcome || 'success']);
}
// Security events that must survive a rolled-back request (failed login, access denial).
async function securityAudit({ actor = null, action, entityType = 'security', entityId = null, details = {}, outcome, requestId }) {
  try {
    await withOwnTransaction({ kind: 'system', requestId }, client => audit(client, actor, action, entityType, entityId, null, details, '', { outcome, requestId }));
  } catch (error) { console.error('MGT security audit write failed:', error.message); }
}
async function createSession(client, userId, req, res) {
  const token = randomToken();
  const expires = new Date(Date.now() + SESSION_DAYS * 86400000);
  await client.query(`INSERT INTO public.auth_sessions(user_id,token_hash,expires_at,user_agent,ip_fingerprint)
    VALUES($1,$2,$3,$4,$5)`, [userId, sha256(token), expires, String(req.headers['user-agent'] || '').slice(0,500), sha256(String(req.socket.remoteAddress || ''))]);
  res.setHeader('set-cookie', cookieHeader(token, SESSION_DAYS * 86400));
}
// Existing workflow code calls transaction(fn). The whole request is already one transaction with
// the caller's identity context, so fn runs on that same connection: all business changes and
// their audit records commit or roll back together.
async function transaction(fn) {
  const store = currentRequest();
  if (!store?.client) throw new Error('transaction() called outside a request context.');
  return fn(store.client);
}
async function withRequestContext(context, res, fn) {
  const client = await pool.connect();
  res.mgtDeferred = true; res.mgtPending = null;
  try {
    await client.query('BEGIN');
    await applyContext(client, context);
    await requestStore.run({ client, context }, fn);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    res.mgtDeferred = false; res.mgtPending = null;
    if (!res.headersSent) res.removeHeader('set-cookie');
    throw error;
  } finally { client.release(); }
  res.mgtDeferred = false;
  const pending = res.mgtPending; res.mgtPending = null;
  if (pending) json(res, pending.status, pending.body, pending.headers);
}
const routeMatch = (path, regex) => path.match(regex);

async function configuredPrice(client, { serviceId, branchId = null, segment = 'both', basis, quantity }) {
  const service = await client.query(`SELECT id,code,name,pricing_basis FROM public.services WHERE id=$1`, [serviceId]);
  if (!service.rowCount || !service.rows[0].pricing_basis.includes(basis)) throw new HttpError(409,'The selected pricing basis is not configured for this service.');
  const rule = await client.query(`SELECT r.*,b.id AS book_id,b.code AS book_code,b.currency,b.branch_id AS book_branch_id,b.customer_segment
    FROM public.price_rules r JOIN public.price_books b ON b.id=r.price_book_id
    WHERE r.service_id=$1 AND r.pricing_basis=$2 AND r.is_active AND b.status='active'
      AND b.effective_from<=now() AND (b.effective_until IS NULL OR b.effective_until>now())
      AND (b.branch_id IS NULL OR b.branch_id=$3)
      AND (b.customer_segment='both' OR b.customer_segment=$4)
    ORDER BY (b.branch_id IS NOT NULL) DESC,(b.customer_segment<>'both') DESC,b.effective_from DESC LIMIT 1`,
    [serviceId,basis,branchId,segment]);
  if (!rule.rowCount) throw new HttpError(409,'No currently effective approved price rule is configured. Request a quotation or contact the branch.','pricing_unconfigured');
  if (basis==='site_quote' || basis==='hybrid' || basis==='recurring_package') throw new HttpError(409,'This service requires an individually prepared quotation.','quote_required');
  if(['per_item','per_garment','fixed_package','per_room'].includes(basis)&&!/^\d+$/.test(String(quantity)))throw new HttpError(400,'This pricing basis requires a whole-number quantity.');
  let calculated;
  try { calculated=calculateLinePrice({quantity,unitRate:rule.rows[0].unit_rate,minimumQuantity:rule.rows[0].minimum_quantity,minimumCharge:rule.rows[0].minimum_charge,roundingMode:rule.rows[0].rounding_mode,roundingScale:rule.rows[0].rounding_scale}); }
  catch (error) { throw new HttpError(400,error.message,'invalid_pricing_input'); }
  return { currency:rule.rows[0].currency, subtotal:calculated.subtotal, fees:'0.00', tax:'0.00', total:calculated.subtotal,
    snapshot:{price_book_id:rule.rows[0].book_id,price_book_code:rule.rows[0].book_code,price_rule_id:rule.rows[0].id,service_id:serviceId,branch_id:branchId,customer_segment:segment,basis,unit_label:rule.rows[0].unit_label,quantity:calculated.quantity,unit_rate:String(rule.rows[0].unit_rate),minimum_quantity:rule.rows[0].minimum_quantity,minimum_charge:rule.rows[0].minimum_charge,rounding_mode:rule.rows[0].rounding_mode,rounding_scale:rule.rows[0].rounding_scale,subtotal:calculated.subtotal,fees:'0.00',tax:'0.00',total:calculated.subtotal,currency:rule.rows[0].currency,calculated_at:new Date().toISOString()} };
}
async function enqueueNotification(client, { customerId = null, staffId = null, template, eventType, eventId, payload = {}, key }) {
  if (!customerId && !staffId) return null;
  // Phase 8: under RLS, INSERT ... ON CONFLICT requires the inserting context to be able to SELECT
  // the conflicting row, which staff/customer contexts deliberately cannot do for other recipients'
  // notifications. A savepoint-guarded plain INSERT keeps idempotency (unique index) without
  // widening read access: a duplicate key is rolled back to the savepoint and treated as a no-op.
  await client.query('SAVEPOINT mgt_notification_enqueue');
  try {
    const r=await client.query(`INSERT INTO public.notifications(customer_id,staff_id,channel,template_code,payload,status,idempotency_key,event_type,event_id)
      VALUES($1,$2,'in_app',$3,$4::jsonb,'queued',$5,$6,$7)`,
      [customerId,staffId,template,JSON.stringify(payload),key,eventType,eventId]);
    await client.query('RELEASE SAVEPOINT mgt_notification_enqueue');
    return r.rowCount;
  } catch (error) {
    await client.query('ROLLBACK TO SAVEPOINT mgt_notification_enqueue');
    if (error.code === '23505') return 0;
    throw error;
  }
}

// ---------------------------------------------------------------- Phase 5 public website helpers
const PUBLIC_STATIC_PATHS = ['/','/services','/laundry','/cleaning','/residential','/commercial','/pricing','/how-it-works','/about','/contact','/book','/privacy','/terms'];
const PUBLIC_QUOTE_BASES = ['site_quote','hybrid','recurring_package'];
const xmlEscape = v => String(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
function publicSiteBase(req) {
  const configured = String(process.env.MGT_PUBLIC_SITE_URL || '').trim().replace(/\/+$/,'');
  if (/^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(configured)) return configured;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '127.0.0.1').split(',')[0].trim();
  return `http://${/^[a-z0-9.-]+(:\d+)?$/i.test(host) ? host : '127.0.0.1'}`;
}
const publicContentError = message => new HttpError(400, message, 'invalid_public_content');
async function publicCatalogue(client) {
  const r = await client.query(`SELECT service_id AS id,code,name,description,service_family,customer_segment,fulfilment_modes,pricing_basis,quote_request_enabled,bookable,
      category_code,category_name,public_content,public_price_visible
    FROM public.public_service_catalogue ORDER BY service_family,name`);
  const ids = r.rows.map(s => s.id);
  if (!ids.length) return [];
  const [branchCoverage, zoneCoverage, prices] = await Promise.all([
    client.query(`SELECT a.service_id,a.fulfilment_mode,count(DISTINCT b.id)::int AS branches
      FROM public.branch_service_availability a JOIN public.branches b ON b.id=a.branch_id AND b.is_active
      WHERE a.is_enabled AND a.fulfilment_mode IS NOT NULL AND a.service_id=ANY($1::uuid[]) GROUP BY a.service_id,a.fulfilment_mode`, [ids]),
    client.query(`SELECT a.service_id,a.fulfilment_mode,json_agg(json_build_object('id',z.id,'name',z.name) ORDER BY z.name) AS zones
      FROM public.service_zone_availability a JOIN public.service_zones z ON z.id=a.zone_id AND z.is_active
      WHERE a.is_enabled AND a.fulfilment_mode IS NOT NULL AND a.service_id=ANY($1::uuid[]) GROUP BY a.service_id,a.fulfilment_mode`, [ids]),
    // Indicative starting prices: only active rules in active, currently effective price books, only
    // for services whose administrator enabled public price visibility, only for configured bases.
    client.query(`SELECT r.service_id,r.pricing_basis,r.unit_label,b.currency,b.customer_segment,
        min(r.unit_rate)::text AS from_rate,min(r.minimum_charge)::text AS minimum_charge,bool_or(b.branch_id IS NOT NULL) AS varies_by_branch
      FROM public.price_rules r JOIN public.price_books b ON b.id=r.price_book_id JOIN public.services s ON s.id=r.service_id
      WHERE r.service_id=ANY($1::uuid[]) AND s.public_price_visible AND r.is_active AND r.unit_rate IS NOT NULL AND r.pricing_basis=ANY(s.pricing_basis)
        AND b.status='active' AND b.effective_from<=now() AND (b.effective_until IS NULL OR b.effective_until>now())
      GROUP BY r.service_id,r.pricing_basis,r.unit_label,b.currency,b.customer_segment
      ORDER BY r.service_id,r.pricing_basis,b.customer_segment`, [ids]),
  ]);
  const used = new Map();
  return r.rows.map(s => {
    let slug = publicServiceSlug(s.name) || publicServiceSlug(s.code);
    if (used.has(slug)) slug = `${slug}-${publicServiceSlug(s.code)}`;
    used.set(slug, s.id);
    const availability = {};
    for (const mode of s.fulfilment_modes) {
      const branches = branchCoverage.rows.find(x => x.service_id === s.id && x.fulfilment_mode === mode)?.branches || 0;
      const zones = zoneCoverage.rows.find(x => x.service_id === s.id && x.fulfilment_mode === mode)?.zones || [];
      // Mirrors the booking API: drop-off needs a branch, collection needs zone coverage, on-site needs either.
      const available = mode === 'branch_dropoff' ? branches > 0 : mode === 'collection_delivery' ? zones.length > 0 : branches > 0 || zones.length > 0;
      availability[mode] = { available, branches, zones };
    }
    const pricing = prices.rows.filter(p => p.service_id === s.id).map(({ service_id, ...p }) => p);
    const { public_price_visible, public_content, ...rest } = s;
    return { ...rest, slug, content: publicContentValue(public_content, { strict: false }), availability,
      available_modes: s.fulfilment_modes.filter(m => availability[m]?.available),
      quote_bases: s.pricing_basis.filter(b => PUBLIC_QUOTE_BASES.includes(b)),
      prices_public: public_price_visible === true, pricing };
  });
}


// ---------------------------------------------------------------- Phase 6 customer portal helpers
function requireCustomer(actor) { requireActor(actor); if (actor.account_type !== 'customer') throw new HttpError(403, 'Customer account required.', 'forbidden'); return actor; }
// Loads a booking the customer owns plus the records that decide what they may do with it.
async function customerBookingState(client, bookingId, customerId, lock) {
  if (!UUID_RE.test(String(bookingId))) throw new HttpError(404, 'Booking not found.');
  const b = await client.query(`SELECT * FROM public.bookings WHERE id=$1 AND customer_id=$2${lock ? ' FOR UPDATE' : ''}`, [bookingId, customerId]);
  if (!b.rowCount) throw new HttpError(404, 'Booking not found.');
  const o = await client.query(`SELECT id,status,service_family FROM public.service_orders WHERE booking_id=$1 AND customer_id=$2`, [bookingId, customerId]);
  const order = o.rows[0] || null;
  let succeeded = 0, legsInMotion = 0;
  if (order) {
    succeeded = (await client.query(`SELECT count(*)::int AS n FROM public.payments WHERE service_order_id=$1 AND customer_id=$2 AND status='succeeded'`, [order.id, customerId])).rows[0].n;
    legsInMotion = (await client.query(`SELECT count(*)::int AS n FROM public.fulfilment_legs WHERE service_order_id=$1 AND status IN ('en_route','arrived','handed_over','completed')`, [order.id])).rows[0].n;
  }
  const capabilities = bookingCapabilities({ booking: b.rows[0], order: legsInMotion ? { status: 'in_motion' } : order, succeededPayments: succeeded });
  return { booking: b.rows[0], order, succeeded, legsInMotion, capabilities };
}
// Coarse device description for the session list; the raw user-agent and IP fingerprint stay server-side.
function describeUserAgent(ua) {
  const s = String(ua || '');
  const browser = /Edg\//.test(s) ? 'Edge' : /OPR\//.test(s) ? 'Opera' : /Chrome\//.test(s) ? 'Chrome' : /Firefox\//.test(s) ? 'Firefox' : /Safari\//.test(s) ? 'Safari' : s ? 'Browser' : 'Unknown device';
  const os = /Android/.test(s) ? 'Android' : /iPhone|iPad/.test(s) ? 'iOS' : /Windows/.test(s) ? 'Windows' : /Mac OS X/.test(s) ? 'macOS' : /Linux/.test(s) ? 'Linux' : '';
  return os ? `${browser} on ${os}` : browser;
}
// Staff with customer.support for the booking's branch (or global) get an in-app notice. The staff
// directory is not visible to customers, so the lookup and fan-out are a trusted server step.
async function notifySupportStaff(bookingId, ticketId, ticketNumber, subject) {
  const staff = await asSystem(c => c.query(`SELECT DISTINCT sp.id FROM public.staff_profiles sp JOIN public.staff_user_roles ur ON ur.staff_id=sp.id JOIN public.staff_role_permissions rp ON rp.role_id=ur.role_id
    LEFT JOIN public.bookings linked_booking ON linked_booking.id=$1 WHERE rp.permission_code='customer.support' AND sp.status='active'
      AND (ur.branch_id IS NULL OR linked_booking.branch_id IS NULL OR ur.branch_id=linked_booking.branch_id)`, [bookingId]));
  await asSystem(async c => { for (const s of staff.rows) await enqueueNotification(c, { staffId: s.id, template: 'support_ticket_created', eventType: 'support.ticket.created', eventId: ticketId, payload: { ticket_number: ticketNumber, subject }, key: `support:${ticketId}:created:${s.id}` }); });
}
const passwordResetAttempts = new Map();
const PASSWORD_RESET_MINUTES = 60;

async function handle(req, res, requestId) {
  const url = new URL(req.url, `http://${req.headers.host || '127.0.0.1'}`);
  const path = url.pathname;
  const method = req.method || 'GET';
  if (method === 'OPTIONS') { res.writeHead(204, { 'allow': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' }); return res.end(); }
  if (method !== 'GET') assertSameOrigin(req);
  const body = ['POST','PUT','PATCH','DELETE'].includes(method) ? await readBody(req) : {};
  const actor = await getActor(req, requestId);
  req.mgtActor = actor;
  // Authentication and provider-callback endpoints establish identity themselves and run in
  // narrowly scoped trusted contexts; every other request runs as the authenticated principal.
  const kind = path.startsWith('/api/auth/') ? 'auth'
    : path.startsWith('/api/integrations/') ? 'integration'
    : actor ? (actor.account_type === 'customer' ? 'customer' : 'staff') : 'anonymous';
  return withRequestContext({ kind, actor, requestId }, res, () => routes(req, res, url, path, method, body, actor));
}

async function routes(req, res, url, path, method, body, actor) {

  if (method === 'GET' && path === '/api/health') {
    const r = await db.query(`SELECT current_database() AS database, current_user AS role, current_setting('server_version') AS postgres_version`);
    return json(res, 200, healthBody(process.env, r.rows[0]));
  }

  if (path === '/api/setup/admin' && method === 'GET') {
    const available = setupTokenConfigured(process.env) && await transaction(async client => !(await superAdminExists(client)));
    return json(res, 200, { available });
  }
  if (path === '/api/setup/admin' && method === 'POST') {
    const key = `setup:${clientIp(req, TRUST_PROXY)}`;
    if (rateLimited(registrationAttempts, key, 10, 60 * 60 * 1000)) throw new HttpError(429,'Too many setup attempts. Try again later.','rate_limited');
    noteAttempt(registrationAttempts, key);
    if (!setupTokenMatches(process.env, body.token)) throw new HttpError(403,'The setup code is not valid.','forbidden');
    const email = emailValue(body.email); const password = passwordValue(body.password); const name = requiredString(body.name, 'Name', 160);
    if (password.length < 12) throw new HttpError(400,'The administrator password must be at least 12 characters.','validation_error');
    const passwordHash = await hashPassword(password);
    const created = await transaction(client => createSuperAdmin(client, { name, email, passwordHash, reason: 'One-time web setup' }));
    if (!created) throw new HttpError(409,'An administrator already exists.','conflict');
    return json(res, 201, { created: true });
  }
  if (method === 'POST' && path === '/api/auth/register') {
    const registrationKey = clientIp(req, TRUST_PROXY);
    if (rateLimited(registrationAttempts, registrationKey, 20, 60 * 60 * 1000)) throw new HttpError(429,'Too many registration attempts. Try again later.','rate_limited');
    noteAttempt(registrationAttempts, registrationKey);
    const email = emailValue(body.email); const password = passwordValue(body.password);
    const displayName = requiredString(body.display_name, 'Name', 160);
    const phone = typeof body.phone === 'string' ? body.phone.trim().slice(0,40) : null;
    // Phase 6: business customers use the existing customer_type/business_name fields (no second identity).
    const customerType = body.account_type === 'business' ? 'business' : 'individual';
    const businessName = customerType === 'business' ? requiredString(body.business_name, 'Business name', 160) : null;
    const passwordHash = await hashPassword(password);
    const created = await transaction(async client => {
      const c = await client.query(`INSERT INTO public.customers(display_name,email,phone,customer_type,business_name) VALUES($1,$2,$3,$4,$5) RETURNING id,display_name,email,phone,customer_type,business_name`,
        [displayName,email,phone,customerType,businessName]);
      const u = await client.query(`INSERT INTO public.auth_users(email,password_hash,account_type,customer_id)
        VALUES($1,$2,'customer',$3) RETURNING id,email,account_type,customer_id,status`, [email,passwordHash,c.rows[0].id]);
      await audit(client,{id:u.rows[0].id,account_type:'customer'},'customer.registered','customer',c.rows[0].id,null,{email});
      return { customer:c.rows[0], user:u.rows[0] };
    });
    await createSession(db, created.user.id, req, res);
    return json(res,201,{user:{id:created.user.id,email:created.user.email,account_type:'customer'},customer:created.customer});
  }

  if (method === 'POST' && path === '/api/auth/login') {
    const email = emailValue(body.email);
    const ip = clientIp(req, TRUST_PROXY);
    const attemptKey = `${ip}:${email}`;
    // Phase 8: cap failures per address too (password spraying). Skipped for loopback, where one proxy address stands for everyone.
    const ipFailures = `failures:${ip}`;
    if (!isSharedAddress(ip) && rateLimited(loginAttempts, ipFailures, 50, 15 * 60 * 1000)) throw new HttpError(429,'Too many sign-in attempts. Try again later.','rate_limited');
    const recent = loginAttempts.get(attemptKey) || [];
    const activeAttempts = recent.filter(t => Date.now() - t < 15 * 60 * 1000);
    if (activeAttempts.length >= 8) throw new HttpError(429,'Too many sign-in attempts. Try again later.','rate_limited');
    const result = await db.query(`SELECT u.id,u.email,u.password_hash,u.account_type,u.customer_id,u.staff_id,u.status,
      CASE WHEN u.account_type='customer' THEN c.status ELSE sp.status END AS profile_status
      FROM public.auth_users u LEFT JOIN public.customers c ON c.id=u.customer_id LEFT JOIN public.staff_profiles sp ON sp.id=u.staff_id WHERE lower(u.email)=lower($1)`,[email]);
    const user = result.rows[0];
    // Always run the password KDF so response timing does not reveal whether an account exists.
    const passwordOk = await verifyPassword(String(body.password || '').slice(0,200), user?.password_hash || DUMMY_PASSWORD_HASH);
    if (!user || user.status !== 'active' || user.profile_status !== 'active' || !passwordOk) {
      loginAttempts.set(attemptKey,[...activeAttempts,Date.now()]);
      noteAttempt(loginAttempts, ipFailures);
      await securityAudit({ actor: user ? { id: user.id, account_type: user.account_type } : null, action: 'auth.login_failed', entityType: 'auth_user', entityId: user?.id || null,
        details: { email, reason: !user ? 'unknown_account' : (user.status !== 'active' || user.profile_status !== 'active') ? 'account_inactive' : 'invalid_password' }, outcome: 'failed', requestId: currentRequest()?.context?.requestId });
      throw new HttpError(401,'Email or password is incorrect.','invalid_credentials');
    }
    loginAttempts.delete(attemptKey);
    await transaction(async client => {
      await client.query('UPDATE public.auth_users SET last_login_at=now(),updated_at=now() WHERE id=$1',[user.id]);
      await audit(client,{id:user.id,account_type:user.account_type},'auth.login','auth_user',user.id,null,{account_type:user.account_type});
    });
    await createSession(db,user.id,req,res);
    const roles=user.staff_id?(await db.query(`SELECT DISTINCT r.code FROM public.staff_user_roles ur JOIN public.staff_roles r ON r.id=ur.role_id WHERE ur.staff_id=$1 ORDER BY r.code`,[user.staff_id])).rows.map(x=>x.code):[];
    return json(res,200,{user:{id:user.id,email:user.email,account_type:user.account_type,roles}});
  }
  // Phase 6: password reset. The response never reveals whether an account exists. No outbound email
  // provider is approved yet, so the link cannot be delivered; in local development only, and only when
  // MGT_DEV_LOG_PASSWORD_RESET_LINKS=true, the link is written to the API console for testing.
  if (method === 'POST' && path === '/api/auth/password-reset/request') {
    const email = emailValue(body.email);
    const ip = clientIp(req, TRUST_PROXY);
    const key = `${ip}:${email}`;
    if (rateLimited(passwordResetAttempts, key, 5, 60 * 60 * 1000) || rateLimited(passwordResetAttempts, ip, 20, 60 * 60 * 1000)) throw new HttpError(429, 'Too many reset requests. Try again later.', 'rate_limited');
    noteAttempt(passwordResetAttempts, key); noteAttempt(passwordResetAttempts, ip);
    const deliveryConfigured = false;
    const u = await db.query(`SELECT u.id FROM public.auth_users u JOIN public.customers c ON c.id=u.customer_id WHERE lower(u.email)=lower($1) AND u.account_type='customer' AND u.status='active' AND c.status='active'`, [email]);
    if (u.rowCount) {
      const token = randomToken();
      await db.query(`UPDATE public.auth_password_reset_tokens SET consumed_at=now() WHERE user_id=$1 AND consumed_at IS NULL`, [u.rows[0].id]);
      await db.query(`INSERT INTO public.auth_password_reset_tokens(user_id,token_hash,expires_at) VALUES($1,$2,now()+make_interval(mins=>$3::int))`, [u.rows[0].id, sha256(token), PASSWORD_RESET_MINUTES]);
      await audit(db, { id: u.rows[0].id, account_type: 'customer' }, 'auth.password_reset.requested', 'auth_user', u.rows[0].id, null, { delivery: deliveryConfigured ? 'email' : 'unavailable' });
      if (process.env.NODE_ENV !== 'production' && process.env.MGT_DEV_LOG_PASSWORD_RESET_LINKS === 'true') console.log(`[dev-only] password reset link for ${email}: /sign-in?reset=${token}`);
    }
    return json(res, 202, { ok: true, delivery_configured: deliveryConfigured,
      message: deliveryConfigured ? 'If an account exists for that email, a reset link is on its way.' : 'If an account exists for that email, a reset has been prepared. Email delivery is not switched on yet, so please contact MGT support to complete it.' });
  }
  if (method === 'POST' && path === '/api/auth/password-reset/confirm') {
    const ipKey = `confirm:${clientIp(req, TRUST_PROXY)}`;
    if (rateLimited(passwordResetAttempts, ipKey, 20, 60 * 60 * 1000)) throw new HttpError(429, 'Too many attempts. Try again later.', 'rate_limited');
    noteAttempt(passwordResetAttempts, ipKey);
    const token = typeof body.token === 'string' && body.token.length >= 20 && body.token.length <= 200 ? body.token : '';
    const nextPassword = passwordValue(body.new_password);
    const t = token ? await db.query(`SELECT t.id,t.user_id FROM public.auth_password_reset_tokens t JOIN public.auth_users u ON u.id=t.user_id
      WHERE t.token_hash=$1 AND t.consumed_at IS NULL AND t.expires_at>now() AND u.status='active' AND u.account_type='customer' FOR UPDATE OF t`, [sha256(token)]) : { rowCount: 0 };
    if (!t.rowCount) throw new HttpError(400, 'This reset link is invalid or has expired. Request a new one.', 'invalid_reset_token');
    const hash = await hashPassword(nextPassword);
    await db.query(`UPDATE public.auth_password_reset_tokens SET consumed_at=now() WHERE user_id=$1 AND consumed_at IS NULL`, [t.rows[0].user_id]);
    await db.query(`UPDATE public.auth_users SET password_hash=$1,password_changed_at=now(),updated_at=now() WHERE id=$2`, [hash, t.rows[0].user_id]);
    const revoked = await db.query(`UPDATE public.auth_sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL`, [t.rows[0].user_id]);
    await audit(db, { id: t.rows[0].user_id, account_type: 'customer' }, 'auth.password_reset.completed', 'auth_user', t.rows[0].user_id, null, { sessions_revoked: revoked.rowCount });
    return json(res, 200, { ok: true, message: 'Your password has been reset. Sign in with your new password.' });
  }

  if(method==='POST'&&path==='/api/customer/password'){
    requireActor(actor);if(actor.account_type!=='customer')throw new HttpError(403,'Customer account required.');
    if(rateLimited(passwordChangeAttempts,actor.id,8,15*60*1000))throw new HttpError(429,'Too many password change attempts. Try again later.','rate_limited');
    const currentPassword=String(body.current_password||'').slice(0,200),nextPassword=passwordValue(body.new_password);
    if(currentPassword===nextPassword)throw new HttpError(400,'Choose a password different from your current password.');
    await transaction(async client=>{
      const user=await client.query(`SELECT password_hash FROM public.auth_users WHERE id=$1 AND customer_id=$2 AND status='active' FOR UPDATE`,[actor.id,actor.customer_id]);
      if(!user.rowCount||!(await verifyPassword(currentPassword,user.rows[0].password_hash))){noteAttempt(passwordChangeAttempts,actor.id);throw new HttpError(400,'Current password is incorrect.');}
      const hash=await hashPassword(nextPassword);
      await client.query(`UPDATE public.auth_users SET password_hash=$1,password_changed_at=now(),updated_at=now() WHERE id=$2`,[hash,actor.id]);
      await client.query(`UPDATE public.auth_sessions SET revoked_at=now() WHERE user_id=$1 AND id<>$2 AND revoked_at IS NULL`,[actor.id,actor.session_id]);
      await client.query(`UPDATE public.auth_password_reset_tokens SET consumed_at=now() WHERE user_id=$1 AND consumed_at IS NULL`,[actor.id]);
      await audit(client,actor,'customer.password.changed','auth_user',actor.id,null,{password_changed:true});
    });
    return json(res,200,{ok:true,sessions_revoked:true});
  }

  if (method === 'POST' && path === '/api/auth/logout') {
    const token = cookieValue(req,COOKIE);
    if (token) {
      const revoked = await db.query('UPDATE public.auth_sessions SET revoked_at=now() WHERE token_hash=$1 AND revoked_at IS NULL RETURNING id,user_id',[sha256(token)]);
      if (revoked.rowCount) await audit(db, actor || { id: revoked.rows[0].user_id, account_type: 'system' }, 'auth.logout', 'auth_session', revoked.rows[0].id, null, { session_revoked: true });
    }
    res.setHeader('set-cookie',cookieHeader('',0));
    return json(res,200,{ok:true});
  }
  if (method === 'GET' && path === '/api/auth/me') {
    if (!actor) return json(res,200,{user:null});
    return json(res,200,{user:{id:actor.id,email:actor.email,account_type:actor.account_type,display_name:actor.customer_name || actor.staff_name,roles:actor.roles,
      permissions:[...actor.permissions].sort(),global_permissions:[...actor.global_permissions].sort(),session_idle_minutes:SESSION_IDLE_MINUTES}});
  }

  if(method==='GET'&&path==='/api/public/capacity-slots'){
    const serviceId=requiredString(url.searchParams.get('service_id'),'Service',64);
    const mode=requiredString(url.searchParams.get('mode'),'Fulfilment mode',40);
    const branchId=url.searchParams.get('branch_id');
    const service=await db.query(`SELECT 1 FROM public.public_service_catalogue WHERE service_id=$1 AND bookable AND $2=ANY(fulfilment_modes)`,[serviceId,mode]);
    if(!service.rowCount) return json(res,200,{slots:[]});
    const values=[serviceId,mode]; let branchFilter='';
    if(branchId){values.push(branchId);branchFilter=`AND branch_id=$${values.length}`;}
    const r=await db.query(`SELECT id,branch_id,starts_at,ends_at,capacity,reserved,capacity-reserved AS remaining
      FROM public.service_capacity_slots WHERE service_id=$1 AND fulfilment_mode=$2 AND status='open'
      AND starts_at>now() AND reserved<capacity ${branchFilter} ORDER BY starts_at LIMIT 50`,values);
    return json(res,200,{slots:r.rows});
  }

  if (method === 'GET' && path === '/api/public/branches') {
    const serviceId=url.searchParams.get('service_id'), mode=url.searchParams.get('mode');
    const values=[]; let filter='';
    if(serviceId){values.push(serviceId);filter+=` AND a.service_id=$${values.length}`;}
    if(mode){values.push(mode);filter+=` AND a.fulfilment_mode=$${values.length}`;}
    const r = await db.query(`SELECT b.id,b.code,b.name,b.address,
      array_agg(DISTINCT a.fulfilment_mode) FILTER (WHERE a.is_enabled) AS fulfilment_modes
      FROM public.branches b JOIN public.branch_service_availability a ON a.branch_id=b.id
      WHERE b.is_active AND a.is_enabled ${filter} GROUP BY b.id ORDER BY b.name`,values);
    return json(res,200,{branches:r.rows});
  }
  if(method==='GET'&&path==='/api/public/zones'){
    const r=await db.query(`SELECT id,code,name,description FROM public.service_zones WHERE is_active ORDER BY name`);
    return json(res,200,{zones:r.rows});
  }

  if (method === 'GET' && path === '/api/public/services') {
    // Phase 5: the public website's single source for services. Everything here is derived from the
    // canonical public_service_catalogue view (verified, ready, visible, not paused, covered) plus
    // public-safe projections of coverage and administrator-approved indicative pricing.
    return json(res,200,{services:await publicCatalogue(db)},{'cache-control':'no-cache'});
  }
  if (method === 'GET' && path === '/api/public/sitemap.xml') {
    const services=await publicCatalogue(db);
    const base=publicSiteBase(req);
    const paths=[...PUBLIC_STATIC_PATHS,...services.map(s=>`/${s.service_family}/${s.slug}`)];
    const xml=`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paths.map(p=>`  <url><loc>${xmlEscape(base+p)}</loc></url>`).join('\n')}\n</urlset>\n`;
    return json(res,200,xml,{'content-type':'application/xml; charset=utf-8','cache-control':'public, max-age=3600'});
  }

  // ============================================================== Phase 6 customer portal (2026-12-19)
  // Every handler below derives the customer from the authenticated session (actor.customer_id),
  // never from the request. RLS (0007/0009) enforces the same ownership underneath.
  if(method==='GET'&&path==='/api/customer/overview'){
    requireCustomer(actor);
    const r=await db.query(`WITH invoice_balances AS (
        SELECT i.currency,CASE WHEN i.status IN ('void','draft','refunded') THEN 0 ELSE GREATEST(i.total-COALESCE(p.paid,0),0) END::numeric(14,2) AS balance
        FROM public.invoices i LEFT JOIN LATERAL (SELECT sum(amount) AS paid FROM public.payments WHERE invoice_id=i.id AND customer_id=i.customer_id AND status='succeeded') p ON true
        WHERE i.customer_id=$1
      )
      SELECT
        (SELECT count(*)::int FROM public.bookings WHERE customer_id=$1 AND status=ANY($2::text[])) AS active_bookings,
        (SELECT count(*)::int FROM public.quotes WHERE customer_id=$1 AND status IN ('draft','issued','awaiting_approval')) AS pending_quotes,
        (SELECT count(*)::int FROM public.quotes WHERE customer_id=$1 AND status='awaiting_approval') AS quotes_awaiting_decision,
        (SELECT count(*)::int FROM public.bookings WHERE customer_id=$1 AND status IN ('fulfilled','closed')) AS completed_services,
        (SELECT count(*)::int FROM public.service_orders o WHERE o.customer_id=$1 AND (o.status IN ('scheduled','in_progress','quality_check','ready','rework','on_hold')
          -- Operations move the laundry or cleaning job before the order, so an order still marked
          -- 'accepted' counts as in progress once its job has recorded real work.
          OR (o.status='accepted' AND (SELECT e.to_status FROM public.service_progress_events e WHERE e.service_order_id=o.id AND e.source IN ('laundry_job','cleaning_job') ORDER BY e.created_at DESC LIMIT 1)
            IN ('inspection','awaiting_approval','sorting','washing','treatment','drying','finishing','quality_check','rework','packaging','ready','in_progress')))) AS services_in_progress,
        (SELECT count(*)::int FROM public.bookings WHERE customer_id=$1 AND status='confirmed' AND requested_start>=now()) AS upcoming_services,
        (SELECT count(*)::int FROM public.notifications WHERE customer_id=$1 AND channel='in_app' AND read_at IS NULL) AS unread_notifications,
        (SELECT count(*)::int FROM public.support_tickets WHERE customer_id=$1 AND status NOT IN ('resolved','closed')) AS open_support_requests,
        (SELECT count(*)::int FROM invoice_balances WHERE balance>0) AS outstanding_invoices,
        COALESCE((SELECT json_agg(json_build_object('currency',x.currency,'amount',x.amount::text) ORDER BY x.currency) FROM (SELECT currency,sum(balance)::numeric(14,2) AS amount FROM invoice_balances GROUP BY currency HAVING sum(balance)>0) x),'[]'::json) AS outstanding_balances`,[actor.customer_id,ACTIVE_BOOKING_STATUSES]);
    const [customer,upcoming]=await Promise.all([
      db.query(`SELECT display_name,customer_type,business_name FROM public.customers WHERE id=$1`,[actor.customer_id]),
      db.query(`SELECT b.id,b.booking_number,b.status,b.fulfilment_mode,b.requested_start,b.requested_end,b.capacity_reserved,b.quote_id,s.name AS service_name,s.service_family,
          COALESCE(a.label,br.name) AS location,o.status AS order_status,
          (SELECT count(*)::int FROM public.payments p WHERE p.service_order_id=o.id AND p.status='succeeded') AS succeeded_payments
        FROM public.bookings b JOIN public.services s ON s.id=b.service_id LEFT JOIN public.customer_addresses a ON a.id=b.address_id AND a.customer_id=b.customer_id
        LEFT JOIN public.branches br ON br.id=b.branch_id LEFT JOIN public.service_orders o ON o.booking_id=b.id AND o.customer_id=b.customer_id
        WHERE b.customer_id=$1 AND b.status IN ('confirmed','in_service') AND b.requested_start>=now()-interval '12 hours' ORDER BY b.requested_start LIMIT 5`,[actor.customer_id])
    ]);
    const c=customer.rows[0]||{};
    return json(res,200,{overview:r.rows[0],customer:{preferred_name:String(c.display_name||'').split(/\s+/)[0]||'',customer_type:c.customer_type,business_name:c.customer_type==='business'?c.business_name:null},
      upcoming:upcoming.rows.map(({capacity_reserved,quote_id,succeeded_payments,order_status,...b})=>({...b,order_status,actions:bookingCapabilities({booking:{...b,capacity_reserved,quote_id},order:order_status?{status:order_status}:null,succeededPayments:succeeded_payments})}))});
  }

  if(method==='GET'&&path==='/api/customer/activity'){
    requireCustomer(actor);
    const r=await db.query(`SELECT * FROM (
        SELECT 'booking' AS kind,e.created_at AS at,e.to_status AS status,b.id AS ref_id,b.booking_number AS reference,NULL::text AS extra FROM public.booking_events e JOIN public.bookings b ON b.id=e.booking_id WHERE b.customer_id=$1
        UNION ALL SELECT 'service' AS kind,e.created_at,e.to_status,b.id,b.booking_number,NULL FROM public.service_order_events e JOIN public.service_orders o ON o.id=e.service_order_id JOIN public.bookings b ON b.id=o.booking_id WHERE o.customer_id=$1
        UNION ALL SELECT 'progress:'||e.source,e.created_at,e.to_status,b.id,b.booking_number,e.leg_type FROM public.service_progress_events e JOIN public.service_orders o ON o.id=e.service_order_id JOIN public.bookings b ON b.id=o.booking_id WHERE o.customer_id=$1 AND NOT e.is_backfill
        UNION ALL SELECT 'invoice',i.issued_at,i.status,i.id,i.invoice_number,NULL FROM public.invoices i WHERE i.customer_id=$1 AND i.status<>'draft'
        UNION ALL SELECT 'payment',COALESCE(p.received_at,p.created_at),p.status,p.id,p.amount::text||' '||p.currency,NULL FROM public.payments p WHERE p.customer_id=$1
        UNION ALL SELECT 'support',e.created_at,e.to_status,t.id,t.ticket_number,NULL FROM public.support_ticket_events e JOIN public.support_tickets t ON t.id=e.ticket_id WHERE t.customer_id=$1
        UNION ALL SELECT 'quote',q.updated_at,q.status,q.id,q.quote_number,NULL FROM public.quotes q WHERE q.customer_id=$1
      ) a ORDER BY at DESC LIMIT 25`,[actor.customer_id]);
    const describe=row=>{
      if(row.kind==='booking'||row.kind==='service')return {title:`${customerTrackingLabel(row.status)}`,section:'bookings'};
      if(row.kind.startsWith('progress:'))return {title:progressLabel({source:row.kind.slice(9),to_status:row.status,leg_type:row.extra}),section:'tracking'};
      if(row.kind==='invoice')return {title:`Invoice ${row.status==='paid'?'paid':row.status==='part_paid'?'part paid':row.status}`,section:'payments'};
      if(row.kind==='payment')return {title:`Payment ${row.status}`,section:'payments'};
      if(row.kind==='quote')return {title:`Quotation ${String(row.status).replace(/_/g,' ')}`,section:'quotes'};
      return {title:`Support request ${String(row.status).replace(/_/g,' ')}`,section:'support'};
    };
    return json(res,200,{activity:r.rows.map(row=>({kind:row.kind.split(':')[0],at:row.at,status:row.status,reference:row.reference,ref_id:row.ref_id,...describe(row)}))});
  }

  const customerBookingCancellation=routeMatch(path,/^\/api\/customer\/bookings\/([0-9a-f-]{36})\/cancellation$/i);
  if(method==='GET'&&customerBookingCancellation){
    requireCustomer(actor);
    const state=await customerBookingState(db,customerBookingCancellation[1],actor.customer_id,false);
    const paid=await db.query(`SELECT currency,sum(amount)::numeric(14,2) AS amount FROM public.payments WHERE customer_id=$1 AND service_order_id=$2 AND status='succeeded' GROUP BY currency`,[actor.customer_id,state.order?.id||null]);
    const cancel=state.capabilities.cancel;
    return json(res,200,{booking_number:state.booking.booking_number,status:state.booking.status,eligible:cancel.allowed,route:cancel.route,reason:cancel.reason,
      implications:{cancellation_fee:null,fee_note:'No cancellation fee is configured in MGT, so none is charged by the portal.',
        payments_recorded:paid.rows,refund_note:paid.rowCount?'Payments are never refunded automatically. The finance team assesses refunds under the existing refund approval process.':'No payment has been recorded for this booking.',
        capacity_released:state.booking.capacity_reserved===true,record_kept:'The booking is kept in your history with the status Cancelled. Nothing is deleted.'}});
  }

  const customerBookingModify=routeMatch(path,/^\/api\/customer\/bookings\/([0-9a-f-]{36})$/i);
  if(method==='PATCH'&&customerBookingModify){
    requireCustomer(actor);
    const changes={};
    if(body.customer_notes!==undefined){if(typeof body.customer_notes!=='string'||body.customer_notes.length>2000)throw new HttpError(400,'Instructions must be text no longer than 2000 characters.');changes.customer_notes=body.customer_notes.trim();}
    if(body.address_id!==undefined){if(typeof body.address_id!=='string'||!UUID_RE.test(body.address_id))throw new HttpError(400,'Choose a valid address.');changes.address_id=body.address_id;}
    if(!Object.keys(changes).length)throw new HttpError(400,'Nothing to change.');
    const result=await transaction(async client=>{
      await setActorContext(client,actor,'Customer updated booking details');
      const state=await customerBookingState(client,customerBookingModify[1],actor.customer_id,true);
      const allowedFields=state.capabilities.modify.fields;
      for(const field of Object.keys(changes))if(!allowedFields.includes(field))throw new HttpError(409,field==='address_id'?'The service address can no longer be changed for this booking. Contact support for help.':'This booking can no longer be changed in the portal. Contact support for help.','modification_not_allowed');
      const old=state.booking;
      if(changes.address_id){
        const a=await client.query(`SELECT id,zone_id FROM public.customer_addresses WHERE id=$1 AND customer_id=$2 AND archived_at IS NULL`,[changes.address_id,actor.customer_id]);
        if(!a.rowCount)throw new HttpError(404,'Address not found.');
        if(old.fulfilment_mode==='collection_delivery'||(old.fulfilment_mode==='onsite'&&!old.branch_id)){
          if(!a.rows[0].zone_id)throw new HttpError(409,'The selected address is not assigned to an active service zone.');
          const covered=await client.query(`SELECT 1 FROM public.service_zone_availability sza JOIN public.service_zones z ON z.id=sza.zone_id WHERE sza.zone_id=$1 AND sza.service_id=$2 AND sza.fulfilment_mode=$3 AND sza.is_enabled AND z.is_active`,[a.rows[0].zone_id,old.service_id,old.fulfilment_mode]);
          if(!covered.rowCount)throw new HttpError(409,'The selected address is outside the active service coverage for this booking.');
        }
      }
      const changed=Object.keys(changes).filter(k=>changes[k]!==(old[k]??''));
      if(!changed.length)return {id:old.id,booking_number:old.booking_number,customer_notes:old.customer_notes,address_id:old.address_id,unchanged:true};
      const r=await client.query(`UPDATE public.bookings SET customer_notes=COALESCE($1,customer_notes),address_id=COALESCE($2,address_id),updated_at=now() WHERE id=$3 AND customer_id=$4 RETURNING id,booking_number,status,customer_notes,address_id,updated_at`,
        [changes.customer_notes??null,changes.address_id??null,old.id,actor.customer_id]);
      const ev=await client.query(`INSERT INTO public.booking_events(booking_id,from_status,to_status,actor_id,reason,event_data) VALUES($1,$2,$2,$3,'Customer updated booking details',$4::jsonb) RETURNING id`,[old.id,old.status,actor.id,JSON.stringify({changed_fields:changed})]);
      await audit(client,actor,'booking.modified','booking',old.id,Object.fromEntries(changed.map(k=>[k,old[k]])),Object.fromEntries(changed.map(k=>[k,r.rows[0][k]])),'Customer updated booking details');
      await enqueueNotification(client,{customerId:actor.customer_id,template:'booking_updated',eventType:'booking.modified',eventId:ev.rows[0].id,payload:{booking_id:old.id,booking_number:old.booking_number},key:`booking_event:${ev.rows[0].id}:modified`});
      return r.rows[0];
    });
    return json(res,200,{booking:result});
  }

  const customerBookingReview=routeMatch(path,/^\/api\/customer\/bookings\/([0-9a-f-]{36})\/review$/i);
  if(method==='POST'&&customerBookingReview){
    requireCustomer(actor);
    const rating=Number(body.rating);if(!Number.isInteger(rating)||rating<1||rating>5)throw new HttpError(400,'Choose a rating from 1 to 5.');
    const comments=typeof body.comments==='string'?body.comments.trim().slice(0,2000):'';
    const review=await transaction(async client=>{
      const o=await client.query(`SELECT o.id,o.status,b.booking_number FROM public.service_orders o JOIN public.bookings b ON b.id=o.booking_id WHERE o.booking_id=$1 AND o.customer_id=$2`,[customerBookingReview[1],actor.customer_id]);
      if(!o.rowCount)throw new HttpError(404,'Completed service not found.');
      if(o.rows[0].status!=='completed')throw new HttpError(409,'You can review a service once it has been completed.');
      const exists=await client.query(`SELECT 1 FROM public.customer_reviews WHERE service_order_id=$1`,[o.rows[0].id]);
      if(exists.rowCount)throw new HttpError(409,'You have already reviewed this service.');
      const r=await client.query(`INSERT INTO public.customer_reviews(service_order_id,customer_id,rating,comments) VALUES($1,$2,$3,$4) RETURNING id,rating,comments,created_at`,[o.rows[0].id,actor.customer_id,rating,comments]);
      await audit(client,actor,'customer.review.created','customer_review',r.rows[0].id,null,{rating});
      return r.rows[0];
    });
    return json(res,201,{review});
  }

  // ---------------------------------------------------------------- documents (owner-checked, never cached)
  const customerDocument=routeMatch(path,/^\/api\/customer\/documents\/(invoice|receipt|quote|booking)\/([0-9a-f-]{36})$/i);
  if(method==='GET'&&customerDocument){
    requireCustomer(actor);
    const [kind,id]=[customerDocument[1].toLowerCase(),customerDocument[2]];
    const customer=(await db.query(`SELECT display_name,business_name,customer_type,billing_details FROM public.customers WHERE id=$1`,[actor.customer_id])).rows[0];
    let html,name;
    if(kind==='invoice'){
      const r=await db.query(`SELECT i.*,o.order_number,b.booking_number,s.name AS service_name,
          CASE WHEN i.status IN ('void','refunded') THEN 0 ELSE GREATEST(i.total-COALESCE((SELECT sum(p.amount) FROM public.payments p WHERE p.invoice_id=i.id AND p.status='succeeded'),0),0) END::numeric(14,2) AS outstanding_balance
        FROM public.invoices i JOIN public.service_orders o ON o.id=i.service_order_id AND o.customer_id=i.customer_id JOIN public.bookings b ON b.id=o.booking_id JOIN public.services s ON s.id=b.service_id
        WHERE i.id=$1 AND i.customer_id=$2 AND i.status<>'draft'`,[id,actor.customer_id]);
      if(!r.rowCount)throw new HttpError(404,'Document not found.');
      const payments=await db.query(`SELECT amount,status FROM public.payments WHERE invoice_id=$1 AND customer_id=$2`,[id,actor.customer_id]);
      html=invoiceDocument({invoice:r.rows[0],customer,payments:payments.rows});name=r.rows[0].invoice_number;
    }else if(kind==='receipt'){
      const r=await db.query(`SELECT p.id,p.provider,p.provider_reference,p.amount,p.currency,p.status,p.received_at,i.invoice_number,o.order_number FROM public.payments p
        JOIN public.service_orders o ON o.id=p.service_order_id AND o.customer_id=p.customer_id LEFT JOIN public.invoices i ON i.id=p.invoice_id AND i.customer_id=p.customer_id
        WHERE p.id=$1 AND p.customer_id=$2 AND p.status IN ('succeeded','refunded')`,[id,actor.customer_id]);
      if(!r.rowCount)throw new HttpError(404,'A receipt is available only for a confirmed payment.');
      html=receiptDocument({payment:r.rows[0],customer});name=`receipt-${r.rows[0].id.slice(0,8)}`;
    }else if(kind==='quote'){
      const r=await db.query(`SELECT q.*,s.name AS service_name FROM public.quotes q JOIN public.services s ON s.id=q.service_id WHERE q.id=$1 AND q.customer_id=$2 AND q.status<>'draft'`,[id,actor.customer_id]);
      if(!r.rowCount)throw new HttpError(404,'A quotation document is available once MGT has issued the quotation.');
      html=quoteDocument({quote:r.rows[0],customer});name=r.rows[0].quote_number;
    }else{
      const r=await db.query(`SELECT b.*,s.name AS service_name,a.label AS address_label,br.name AS branch_name FROM public.bookings b JOIN public.services s ON s.id=b.service_id
        LEFT JOIN public.customer_addresses a ON a.id=b.address_id AND a.customer_id=b.customer_id LEFT JOIN public.branches br ON br.id=b.branch_id WHERE b.id=$1 AND b.customer_id=$2`,[id,actor.customer_id]);
      if(!r.rowCount)throw new HttpError(404,'Document not found.');
      html=bookingConfirmationDocument({booking:r.rows[0],customer});name=r.rows[0].booking_number;
    }
    await audit(db,actor,'customer.document.viewed',`${kind}_document`,id,null,{kind});
    return json(res,200,html,{'content-type':'text/html; charset=utf-8','content-disposition':`inline; filename="${String(name).replace(/[^A-Za-z0-9._-]/g,'')}.html"`,
      'content-security-policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",'cache-control':'no-store, private'});
  }

  const customerPaymentDetail=routeMatch(path,/^\/api\/customer\/payments\/([0-9a-f-]{36})$/i);
  if(method==='GET'&&customerPaymentDetail){
    requireCustomer(actor);
    const p=await db.query(`SELECT p.id,p.provider,p.provider_reference,p.amount,p.currency,p.status,p.received_at,p.created_at,p.reversed_at,
        i.id AS invoice_id,i.invoice_number,o.order_number,b.id AS booking_id,b.booking_number FROM public.payments p
      JOIN public.service_orders o ON o.id=p.service_order_id AND o.customer_id=p.customer_id JOIN public.bookings b ON b.id=o.booking_id
      LEFT JOIN public.invoices i ON i.id=p.invoice_id AND i.customer_id=p.customer_id WHERE p.id=$1 AND p.customer_id=$2`,[customerPaymentDetail[1],actor.customer_id]);
    if(!p.rowCount)throw new HttpError(404,'Payment not found.');
    const refunds=await db.query(`SELECT id,amount,status,provider_reference,created_at,updated_at FROM public.refunds WHERE payment_id=$1 ORDER BY created_at DESC`,[customerPaymentDetail[1]]);
    return json(res,200,{payment:{...p.rows[0],receipt_available:['succeeded','refunded'].includes(p.rows[0].status)},refunds:refunds.rows});
  }

  // ---------------------------------------------------------------- sessions and account
  if(method==='GET'&&path==='/api/customer/sessions'){
    requireCustomer(actor);
    const r=await db.query(`SELECT id,created_at,last_seen_at,expires_at,user_agent FROM public.auth_sessions WHERE user_id=$1 AND revoked_at IS NULL AND expires_at>now()
      AND last_seen_at>now()-make_interval(mins=>$2::int) ORDER BY last_seen_at DESC LIMIT 50`,[actor.id,SESSION_IDLE_MINUTES]);
    return json(res,200,{sessions:r.rows.map(s=>({id:s.id,created_at:s.created_at,last_seen_at:s.last_seen_at,expires_at:s.expires_at,device:describeUserAgent(s.user_agent),current:s.id===actor.session_id}))});
  }
  if(method==='POST'&&path==='/api/customer/sessions/revoke-others'){
    requireCustomer(actor);
    const r=await db.query(`UPDATE public.auth_sessions SET revoked_at=now() WHERE user_id=$1 AND id<>$2 AND revoked_at IS NULL RETURNING id`,[actor.id,actor.session_id]);
    await audit(db,actor,'auth.sessions.revoked_others','auth_user',actor.id,null,{revoked:r.rowCount});
    return json(res,200,{revoked:r.rowCount});
  }
  const customerSessionRevoke=routeMatch(path,/^\/api\/customer\/sessions\/([0-9a-f-]{36})\/revoke$/i);
  if(method==='POST'&&customerSessionRevoke){
    requireCustomer(actor);
    const r=await db.query(`UPDATE public.auth_sessions SET revoked_at=now() WHERE id=$1 AND user_id=$2 AND revoked_at IS NULL RETURNING id`,[customerSessionRevoke[1],actor.id]);
    if(!r.rowCount)throw new HttpError(404,'Session not found.');
    await audit(db,actor,'auth.session.revoked','auth_session',r.rows[0].id,null,{current:r.rows[0].id===actor.session_id});
    if(r.rows[0].id===actor.session_id)res.setHeader('set-cookie',cookieHeader('',0));
    return json(res,200,{revoked:true,signed_out:r.rows[0].id===actor.session_id});
  }
  if(method==='POST'&&path==='/api/customer/account/closure-request'){
    requireCustomer(actor);
    const reason=typeof body.reason==='string'?body.reason.trim().slice(0,2000):'';
    const ticket=await transaction(async client=>{
      const number=`MGT-SUP-${Date.now().toString(36).toUpperCase()}-${randomBytes(3).toString('hex').toUpperCase()}`;
      await client.query('SAVEPOINT mgt_closure_request');
      let t;
      try{
        t=await client.query(`INSERT INTO public.support_tickets(ticket_number,customer_id,category,subject,request_type,requested_resolution) VALUES($1,$2,'account_closure','Account closure request','account_closure','Close my MGT customer account') RETURNING id,ticket_number,category,subject,status,request_type,created_at,updated_at`,[number,actor.customer_id]);
        await client.query('RELEASE SAVEPOINT mgt_closure_request');
      }catch(error){await client.query('ROLLBACK TO SAVEPOINT mgt_closure_request');if(error.code==='23505')throw new HttpError(409,'You already have an open account closure request. Our team will contact you.','closure_already_requested');throw error;}
      await client.query(`INSERT INTO public.support_messages(ticket_id,customer_id,author_type,author_user_id,body) VALUES($1,$2,'customer',$3,$4)`,[t.rows[0].id,actor.customer_id,actor.id,`Please close my account.${reason?`\n\nReason: ${reason}`:''}`]);
      await client.query(`INSERT INTO public.support_ticket_events(ticket_id,customer_id,from_status,to_status,actor_type,actor_user_id,reason) VALUES($1,$2,NULL,'open','customer',$3,'Customer requested account closure')`,[t.rows[0].id,actor.customer_id,actor.id]);
      await audit(client,actor,'customer.account_closure.requested','support_ticket',t.rows[0].id,null,{ticket_number:number});
      await notifySupportStaff(null,t.rows[0].id,number,'Account closure request');
      return t.rows[0];
    });
    return json(res,201,{ticket,retention_note:'Your account stays active until our team confirms the closure. Booking, invoice and payment records are kept for the period the law requires even after closure.'});
  }

  // ---------------------------------------------------------------- complaints and rework requests
  if(method==='GET'&&path==='/api/customer/complaints'){
    requireCustomer(actor);
    const r=await db.query(`SELECT c.id,c.request_kind,c.category,c.status,c.description,c.requested_resolution,c.created_at,c.updated_at,c.resolved_at,
        CASE WHEN c.status IN ('resolved','rejected') THEN c.resolution ELSE '' END AS resolution,
        b.id AS booking_id,b.booking_number,o.order_number,t.id AS ticket_id,t.ticket_number,
        (SELECT r.status FROM public.rework_tasks r WHERE r.complaint_id=c.id ORDER BY r.created_at DESC LIMIT 1) AS rework_status
      FROM public.complaints c JOIN public.service_orders o ON o.id=c.service_order_id AND o.customer_id=c.customer_id JOIN public.bookings b ON b.id=o.booking_id
      LEFT JOIN public.support_tickets t ON t.complaint_id=c.id AND t.customer_id=c.customer_id
      WHERE c.customer_id=$1 ORDER BY c.created_at DESC LIMIT 100`,[actor.customer_id]);
    return json(res,200,{complaints:r.rows});
  }
  if(method==='POST'&&path==='/api/customer/complaints'){
    requireCustomer(actor);
    const kind=requiredString(body.kind,'Request type',20);
    if(!['complaint','rework_request'].includes(kind))throw new HttpError(400,'Choose complaint or rework request.');
    const category=requiredString(body.category,'Category',60);
    if(!COMPLAINT_CATEGORIES[kind].includes(category))throw new HttpError(400,'Unsupported category for this request.');
    const description=requiredString(body.description,'Description',8000);
    const requested=typeof body.requested_resolution==='string'?body.requested_resolution.trim().slice(0,2000):'';
    const bookingId=requiredString(body.booking_id,'Related booking',64);
    if(!UUID_RE.test(bookingId))throw new HttpError(400,'Choose a valid booking.');
    const created=await transaction(async client=>{
      const o=await client.query(`SELECT o.id,o.status,o.service_family,b.id AS booking_id,b.booking_number,b.status AS booking_status FROM public.bookings b
        LEFT JOIN public.service_orders o ON o.booking_id=b.id AND o.customer_id=b.customer_id WHERE b.id=$1 AND b.customer_id=$2`,[bookingId,actor.customer_id]);
      if(!o.rowCount)throw new HttpError(404,'Related booking not found.');
      const order=o.rows[0];
      if(!order.id)throw new HttpError(409,'This booking has not started yet, so there is no service to complain about. Raise a support request instead.','no_service_order');
      if(kind==='rework_request'&&!['ready','completed'].includes(order.status))throw new HttpError(409,'Rework can be requested once the service is ready or completed.','rework_not_available');
      if(kind==='rework_request'&&order.service_family==='laundry'&&category==='cleaning_quality')throw new HttpError(400,'Choose a laundry rework category for a laundry service.');
      if(kind==='rework_request'&&order.service_family==='cleaning'&&['laundry_quality','missing_or_damaged_item'].includes(category))throw new HttpError(400,'Choose a cleaning rework category for a cleaning service.');
      const c=await client.query(`INSERT INTO public.complaints(service_order_id,booking_id,customer_id,category,description,request_kind,requested_resolution) VALUES($1,$2,$3,$4,$5,$6,$7)
        RETURNING id,request_kind,category,status,created_at`,[order.id,order.booking_id,actor.customer_id,category,description,kind,requested]);
      await client.query(`INSERT INTO public.complaint_events(complaint_id,customer_id,from_status,to_status,actor_type,actor_user_id) VALUES($1,$2,NULL,'open','customer',$3)`,[c.rows[0].id,actor.customer_id,actor.id]);
      // Internal priority is a server rule, never a customer choice.
      const priority=['damage','missing_item','missing_or_damaged_item'].includes(category)?'high':'normal';
      const number=`MGT-SUP-${Date.now().toString(36).toUpperCase()}-${randomBytes(3).toString('hex').toUpperCase()}`;
      const subject=`${kind==='complaint'?'Complaint':'Rework request'}: ${category.replace(/_/g,' ')} (${order.booking_number})`;
      const t=await client.query(`INSERT INTO public.support_tickets(ticket_number,customer_id,booking_id,service_order_id,category,subject,priority,request_type,requested_resolution,complaint_id)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id,ticket_number,status`,[number,actor.customer_id,order.booking_id,order.id,kind==='complaint'?'complaint':'rework',subject.slice(0,180),priority,kind==='complaint'?'complaint':'rework',requested,c.rows[0].id]);
      await client.query(`INSERT INTO public.support_messages(ticket_id,customer_id,author_type,author_user_id,body) VALUES($1,$2,'customer',$3,$4)`,[t.rows[0].id,actor.customer_id,actor.id,requested?`${description}\n\nRequested resolution: ${requested}`:description]);
      await client.query(`INSERT INTO public.support_ticket_events(ticket_id,customer_id,from_status,to_status,actor_type,actor_user_id,reason) VALUES($1,$2,NULL,'open','customer',$3,$4)`,[t.rows[0].id,actor.customer_id,actor.id,kind==='complaint'?'Customer submitted a complaint':'Customer requested rework']);
      await audit(client,actor,kind==='complaint'?'complaint.submitted':'rework.requested','complaint',c.rows[0].id,null,{category,booking_id:order.booking_id,ticket_id:t.rows[0].id});
      await notifySupportStaff(order.booking_id,t.rows[0].id,number,subject);
      return {complaint:c.rows[0],ticket:t.rows[0]};
    });
    return json(res,201,created);
  }

  if(method==='POST'&&path==='/api/customer/notifications/read-all'){
    requireCustomer(actor);
    const r=await db.query(`UPDATE public.notifications SET read_at=now(),updated_at=now() WHERE customer_id=$1 AND channel='in_app' AND read_at IS NULL RETURNING id`,[actor.customer_id]);
    return json(res,200,{marked_read:r.rowCount});
  }

  // ---------------------------------------------------------------- staff: complaint decisions
  if(method==='GET'&&path==='/api/ops/complaints'){
    requirePermission(actor,'customer.support');
    const r=await db.query(`SELECT c.id,c.request_kind,c.category,c.status,c.description,c.requested_resolution,c.resolution,c.created_at,c.updated_at,
        b.booking_number,b.branch_id,o.order_number,o.service_family,cu.display_name AS customer_name,t.id AS ticket_id,t.ticket_number,
        (SELECT r.status FROM public.rework_tasks r WHERE r.complaint_id=c.id ORDER BY r.created_at DESC LIMIT 1) AS rework_status
      FROM public.complaints c JOIN public.service_orders o ON o.id=c.service_order_id JOIN public.bookings b ON b.id=o.booking_id JOIN public.customers cu ON cu.id=c.customer_id
      LEFT JOIN public.support_tickets t ON t.complaint_id=c.id
      WHERE $1::boolean OR b.branch_id IS NULL OR b.branch_id=ANY($2::uuid[]) ORDER BY c.status IN ('resolved','rejected'),c.created_at DESC LIMIT 200`,[actor.global_permissions.has('customer.support'),actor.branch_ids||[]]);
    return json(res,200,{complaints:r.rows});
  }
  const opsComplaint=routeMatch(path,/^\/api\/ops\/complaints\/([0-9a-f-]{36})$/i);
  if(method==='PATCH'&&opsComplaint){
    requirePermission(actor,'customer.support');
    const status=requiredString(body.status,'Status',30);
    if(!['investigating','awaiting_customer','resolved','rejected','reopened'].includes(status))throw new HttpError(400,'Unsupported complaint status.');
    const note=typeof body.customer_note==='string'?body.customer_note.trim().slice(0,2000):'';
    if(['resolved','rejected'].includes(status)&&!note)throw new HttpError(400,'Explain the outcome to the customer before resolving or rejecting.');
    const openRework=body.open_rework===true;
    const result=await transaction(async client=>{
      await setActorContext(client,actor,`Complaint moved to ${status}`);
      const q=await client.query(`SELECT c.*,b.branch_id,b.booking_number,o.service_family FROM public.complaints c JOIN public.service_orders o ON o.id=c.service_order_id JOIN public.bookings b ON b.id=o.booking_id WHERE c.id=$1 FOR UPDATE OF c`,[opsComplaint[1]]);
      if(!q.rowCount)throw new HttpError(404,'Complaint not found.');
      const old=q.rows[0];
      if(old.branch_id&&!actor.global_permissions.has('customer.support'))ensureBranchAccess(actor,old.branch_id);
      if(openRework){
        const familyPermission=old.service_family==='laundry'?'laundry.manage':'cleaning.manage';
        // Rework is operational work: it needs the family's operations permission, not just booking or support rights.
        if(!actor.permissions.has(familyPermission))throw new HttpError(403,'Opening rework needs operational authority for this service family.');
      }
      const r=await client.query(`UPDATE public.complaints SET status=$1,resolution=CASE WHEN $1 IN ('resolved','rejected') THEN $2 ELSE resolution END,
          resolved_by=CASE WHEN $1 IN ('resolved','rejected') THEN $3::uuid ELSE resolved_by END,resolved_at=CASE WHEN $1 IN ('resolved','rejected') THEN now() ELSE resolved_at END,updated_at=now()
        WHERE id=$4 RETURNING id,status,resolution,resolved_at`,[status,note,actor.staff_id,old.id]);
      const ev=await client.query(`INSERT INTO public.complaint_events(complaint_id,customer_id,from_status,to_status,actor_type,actor_staff_id,customer_note) VALUES($1,$2,$3,$4,'staff',$5,$6) RETURNING id`,[old.id,old.customer_id,old.status,status,actor.staff_id,note]);
      let rework=null;
      if(openRework)rework=(await client.query(`INSERT INTO public.rework_tasks(service_order_id,complaint_id,reason) VALUES($1,$2,$3) RETURNING id,status`,[old.service_order_id,old.id,note||`Approved after ${old.request_kind.replace('_',' ')} review`])).rows[0];
      await audit(client,actor,'complaint.status_changed','complaint',old.id,{status:old.status},{status,rework_task_id:rework?.id||null},note);
      await enqueueNotification(client,{customerId:old.customer_id,template:'complaint_status_changed',eventType:'complaint.status_changed',eventId:old.id,payload:{status,booking_id:old.booking_id,booking_number:old.booking_number},key:`complaint_event:${ev.rows[0].id}:customer`});
      return {complaint:r.rows[0],rework};
    });
    return json(res,200,result);
  }

  if (method === 'GET' && path === '/api/customer/profile') {
    requireActor(actor); if (actor.account_type !== 'customer') throw new HttpError(403,'Customer account required.');
    const r = await db.query(`SELECT c.id,c.display_name,c.email,c.phone,c.business_name,c.customer_type,c.communication_preferences,c.billing_details,c.created_at,
        u.email AS sign_in_email,u.email_verified_at IS NOT NULL AS email_verified,u.password_changed_at,u.last_login_at
      FROM public.customers c JOIN public.auth_users u ON u.customer_id=c.id AND u.id=$2 WHERE c.id=$1 AND c.status='active'`,[actor.customer_id,actor.id]);
    return json(res,200,{customer:r.rows[0] || null,
      business_accounts:{multi_user_membership:false,note:'Each MGT customer account has one sign-in. Shared access for several staff of one business is not available yet; contact support to add authorised contacts to your records.'}});
  }
  if (method === 'PUT' && path === '/api/customer/profile') {
    requireActor(actor); if (actor.account_type !== 'customer') throw new HttpError(403,'Customer account required.');
    const displayName = requiredString(body.display_name,'Name',160);
    const phone = typeof body.phone === 'string' ? body.phone.trim().slice(0,40) : '';
    const preferences=body.communication_preferences&&typeof body.communication_preferences==='object'&&!Array.isArray(body.communication_preferences)?body.communication_preferences:{};
    for(const [key,value] of Object.entries(preferences))if(!['email','sms','whatsapp','in_app'].includes(key)||typeof value!=='boolean')throw new HttpError(400,'Communication preferences must contain supported boolean values.');
    // In-app notifications record service-critical events and cannot be switched off.
    if(preferences.in_app===false)throw new HttpError(400,'In-app notifications record important service updates and cannot be turned off.');
    if(body.email!==undefined&&String(body.email).trim().toLowerCase()!==String(actor.email).toLowerCase())throw new HttpError(409,'Changing your sign-in email requires a verified email-change workflow. Please contact customer support until email verification is available.','verification_required');
    let billing;try{billing=body.billing_details===undefined?undefined:billingDetails(body.billing_details);}catch(error){throw new HttpError(400,error.message,'invalid_billing_details');}
    const updated=await transaction(async client=>{
      const old=await client.query(`SELECT id,display_name,phone,communication_preferences,customer_type,business_name,billing_details FROM public.customers WHERE id=$1 AND status='active' FOR UPDATE`,[actor.customer_id]);
      if(!old.rowCount)throw new HttpError(404,'Customer profile not found.');
      if(phone!==(old.rows[0].phone||''))throw new HttpError(409,'Changing your phone number requires a verified phone-change workflow. Please contact customer support until verification delivery is configured.');
      const isBusiness=old.rows[0].customer_type==='business';
      if(!isBusiness&&(body.business_name!==undefined&&body.business_name!==null&&body.business_name!==''||billing&&Object.keys(billing).length))throw new HttpError(409,'Business details apply to business accounts. Contact support to convert a personal account.','not_business_account');
      const businessName=isBusiness&&body.business_name!==undefined?requiredString(body.business_name,'Business name',160):old.rows[0].business_name;
      const r=await client.query(`UPDATE public.customers SET display_name=$1,phone=$2,communication_preferences=communication_preferences || $3::jsonb,business_name=$5,billing_details=COALESCE($6::jsonb,billing_details),updated_at=now()
        WHERE id=$4 AND status='active' RETURNING id,display_name,email,phone,business_name,customer_type,communication_preferences,billing_details`,[displayName,phone,JSON.stringify(preferences),actor.customer_id,businessName,isBusiness&&billing!==undefined?JSON.stringify(billing):null]);
      await audit(client,actor,'customer.profile.updated','customer',actor.customer_id,old.rows[0],r.rows[0]);return r.rows[0];
    });
    return json(res,200,{customer:updated});
  }
  if (method === 'GET' && path === '/api/customer/addresses') {
    requireActor(actor); if (actor.account_type !== 'customer') throw new HttpError(403,'Customer account required.');
    const r = await db.query(`SELECT a.id,a.label,a.address,a.zone_id,z.name AS zone_name,a.access_instructions,a.is_default,
        (EXISTS(SELECT 1 FROM public.bookings b WHERE b.address_id=a.id) OR EXISTS(SELECT 1 FROM public.quotes q WHERE q.address_id=a.id)) AS used_by_records
      FROM public.customer_addresses a LEFT JOIN public.service_zones z ON z.id=a.zone_id WHERE a.customer_id=$1 AND a.archived_at IS NULL ORDER BY a.is_default DESC,a.created_at`,[actor.customer_id]);
    return json(res,200,{addresses:r.rows});
  }
  if (method === 'POST' && path === '/api/customer/addresses') {
    requireActor(actor); if (actor.account_type !== 'customer') throw new HttpError(403,'Customer account required.');
    const addressValue=customerAddressValue(body.address);
    const zoneId=body.zone_id||null;
    if(zoneId){const z=await db.query(`SELECT id FROM public.service_zones WHERE id=$1 AND is_active`,[zoneId]);if(!z.rowCount)throw new HttpError(400,'Selected service zone is not active.');}
    const address=await transaction(async client=>{
      await client.query(`SELECT id FROM public.customers WHERE id=$1 FOR UPDATE`,[actor.customer_id]);
      const hasDefault=await client.query(`SELECT 1 FROM public.customer_addresses WHERE customer_id=$1 AND is_default LIMIT 1`,[actor.customer_id]);
      const makeDefault=body.is_default===true||!hasDefault.rowCount;
      if(makeDefault)await client.query(`UPDATE public.customer_addresses SET is_default=false,updated_at=now() WHERE customer_id=$1 AND is_default`,[actor.customer_id]);
      const r=await client.query(`INSERT INTO public.customer_addresses(customer_id,label,address,zone_id,access_instructions,is_default)
        VALUES($1,$2,$3::jsonb,$4,$5,$6) RETURNING id,label,address,zone_id,access_instructions,is_default`,
        [actor.customer_id,requiredString(body.label||'Primary','Address label',80),JSON.stringify(addressValue),zoneId,String(body.access_instructions||'').slice(0,1000),makeDefault]);
      await audit(client,actor,'customer.address.created','customer_address',r.rows[0].id,null,r.rows[0]);return r.rows[0];
    });
    return json(res,201,{address});
  }
  const customerAddressRoute=routeMatch(path,/^\/api\/customer\/addresses\/([0-9a-f-]+)$/i);
  if(method==='PUT'&&customerAddressRoute){
    requireActor(actor);if(actor.account_type!=='customer')throw new HttpError(403,'Customer account required.');
    const addressValue=customerAddressValue(body.address);
    const zoneId=body.zone_id||null;
    if(zoneId){const z=await db.query(`SELECT id FROM public.service_zones WHERE id=$1 AND is_active`,[zoneId]);if(!z.rowCount)throw new HttpError(400,'Selected service zone is not active.');}
    const updated=await transaction(async client=>{
      await client.query(`SELECT id FROM public.customers WHERE id=$1 FOR UPDATE`,[actor.customer_id]);
      const old=await client.query(`SELECT * FROM public.customer_addresses WHERE id=$1 AND customer_id=$2 AND archived_at IS NULL FOR UPDATE`,[customerAddressRoute[1],actor.customer_id]);
      if(!old.rowCount)throw new HttpError(404,'Address not found.');
      const referenced=await client.query(`SELECT EXISTS(SELECT 1 FROM public.bookings WHERE address_id=$1) OR EXISTS(SELECT 1 FROM public.quotes WHERE address_id=$1) AS used`,[customerAddressRoute[1]]);
      if(referenced.rows[0].used)throw new HttpError(409,'This address is referenced by a booking or quotation. Add a new address to preserve historical service records.');
      const r=await client.query(`UPDATE public.customer_addresses SET label=$1,address=$2::jsonb,zone_id=$3,access_instructions=$4,updated_at=now()
        WHERE id=$5 AND customer_id=$6 RETURNING id,label,address,zone_id,access_instructions,is_default`,
        [requiredString(body.label||'Primary','Address label',80),JSON.stringify(addressValue),zoneId,String(body.access_instructions||'').slice(0,1000),customerAddressRoute[1],actor.customer_id]);
      await audit(client,actor,'customer.address.updated','customer_address',r.rows[0].id,old.rows[0],r.rows[0]);return r.rows[0];
    });
    return json(res,200,{address:updated});
  }
  // Phase 6: "remove" archives the address. Rows are never deleted, so a booking or quote that used it
  // keeps its address; an address an active booking or quote still depends on cannot be removed.
  const customerAddressArchive=routeMatch(path,/^\/api\/customer\/addresses\/([0-9a-f-]{36})\/archive$/i);
  if(method==='POST'&&customerAddressArchive){
    requireCustomer(actor);
    const archived=await transaction(async client=>{
      await client.query(`SELECT id FROM public.customers WHERE id=$1 FOR UPDATE`,[actor.customer_id]);
      const old=await client.query(`SELECT * FROM public.customer_addresses WHERE id=$1 AND customer_id=$2 AND archived_at IS NULL FOR UPDATE`,[customerAddressArchive[1],actor.customer_id]);
      if(!old.rowCount)throw new HttpError(404,'Address not found.');
      const active=await client.query(`SELECT EXISTS(SELECT 1 FROM public.bookings WHERE address_id=$1 AND status=ANY($2::text[])) OR EXISTS(SELECT 1 FROM public.quotes WHERE address_id=$1 AND status IN ('draft','issued','awaiting_approval','approved')) AS busy`,[old.rows[0].id,ACTIVE_BOOKING_STATUSES]);
      if(active.rows[0].busy)throw new HttpError(409,'This address is used by an active booking or quotation. You can remove it once that service is finished.','address_in_use');
      const r=await client.query(`UPDATE public.customer_addresses SET archived_at=now(),is_default=false,updated_at=now() WHERE id=$1 AND customer_id=$2 RETURNING id,archived_at`,[old.rows[0].id,actor.customer_id]);
      let newDefault=null;
      if(old.rows[0].is_default){
        const next=await client.query(`SELECT id FROM public.customer_addresses WHERE customer_id=$1 AND archived_at IS NULL ORDER BY created_at LIMIT 1`,[actor.customer_id]);
        if(next.rowCount){await client.query(`UPDATE public.customer_addresses SET is_default=true,updated_at=now() WHERE id=$1 AND customer_id=$2`,[next.rows[0].id,actor.customer_id]);newDefault=next.rows[0].id;}
      }
      await audit(client,actor,'customer.address.archived','customer_address',old.rows[0].id,old.rows[0],{archived_at:r.rows[0].archived_at,new_default:newDefault});
      return {...r.rows[0],new_default:newDefault};
    });
    return json(res,200,{address:archived});
  }
  const customerAddressDefault=routeMatch(path,/^\/api\/customer\/addresses\/([0-9a-f-]+)\/default$/i);
  if(method==='POST'&&customerAddressDefault){
    requireActor(actor);if(actor.account_type!=='customer')throw new HttpError(403,'Customer account required.');
    const address=await transaction(async client=>{
      await client.query(`SELECT id FROM public.customers WHERE id=$1 FOR UPDATE`,[actor.customer_id]);
      const owned=await client.query(`SELECT id FROM public.customer_addresses WHERE id=$1 AND customer_id=$2 AND archived_at IS NULL FOR UPDATE`,[customerAddressDefault[1],actor.customer_id]);
      if(!owned.rowCount)throw new HttpError(404,'Address not found.');
      await client.query(`UPDATE public.customer_addresses SET is_default=false,updated_at=now() WHERE customer_id=$1 AND is_default`,[actor.customer_id]);
      const r=await client.query(`UPDATE public.customer_addresses SET is_default=true,updated_at=now() WHERE id=$1 AND customer_id=$2 RETURNING id,label,address,zone_id,access_instructions,is_default`,[customerAddressDefault[1],actor.customer_id]);
      await audit(client,actor,'customer.address.default_changed','customer_address',r.rows[0].id,null,{is_default:true});
      return r.rows[0];
    });
    return json(res,200,{address});
  }

  const customerBookingDetail=routeMatch(path,/^\/api\/customer\/bookings\/([0-9a-f-]+)(?:\/(tracking))?$/i);
  if(method==='GET'&&customerBookingDetail){
    requireActor(actor);if(actor.account_type!=='customer')throw new HttpError(403,'Customer account required.');
    const id=customerBookingDetail[1];
    const booking=await db.query(`SELECT b.id,b.booking_number,b.status,b.service_id,b.branch_id,b.capacity_slot_id,b.address_id,b.fulfilment_mode,b.requested_start,b.requested_end,b.currency,
      b.estimated_total,b.customer_notes,b.scope_snapshot,b.price_snapshot,b.created_at,b.updated_at,
      s.name AS service_name,s.description AS service_description,s.service_family,
      br.name AS branch_name,br.address AS branch_address,
      a.label AS address_label,a.address AS service_address,a.access_instructions,
      q.id AS quote_id,q.quote_number,q.status AS quote_status,q.total AS quote_total,
      o.id AS service_order_id,o.order_number,o.status AS order_status,o.approved_total,o.final_total,o.accepted_at,o.completed_at,
      COALESCE((SELECT json_agg(json_build_object('id',i.id,'invoice_number',i.invoice_number,'total',i.total,'currency',i.currency,'status',i.status,'issued_at',i.issued_at) ORDER BY i.issued_at DESC) FROM public.invoices i WHERE i.service_order_id=o.id AND i.customer_id=b.customer_id),'[]'::json) AS invoices
      FROM public.bookings b JOIN public.services s ON s.id=b.service_id
      LEFT JOIN public.branches br ON br.id=b.branch_id
      LEFT JOIN public.customer_addresses a ON a.id=b.address_id AND a.customer_id=b.customer_id
      LEFT JOIN public.quotes q ON q.id=b.quote_id AND q.customer_id=b.customer_id
      LEFT JOIN public.service_orders o ON o.booking_id=b.id AND o.customer_id=b.customer_id
      WHERE b.id=$1 AND b.customer_id=$2`,[id,actor.customer_id]);
    if(!booking.rowCount)throw new HttpError(404,'Booking not found.');
    const b=booking.rows[0];
    const [bookingEvents,orderEvents,fulfilment,progress,review,state]=await Promise.all([
      db.query(`SELECT from_status,to_status,reason,event_data,created_at FROM public.booking_events WHERE booking_id=$1 ORDER BY created_at`,[id]),
      b.service_order_id?db.query(`SELECT from_status,to_status,created_at FROM public.service_order_events WHERE service_order_id=$1 ORDER BY created_at`,[b.service_order_id]):{rows:[]},
      b.service_order_id?db.query(`SELECT leg_type,status,scheduled_start,scheduled_end,completed_at,updated_at FROM public.fulfilment_legs WHERE service_order_id=$1 ORDER BY created_at`,[b.service_order_id]):{rows:[]},
      b.service_order_id?db.query(`SELECT source,leg_type,from_status,to_status,is_backfill,created_at FROM public.service_progress_events WHERE service_order_id=$1 ORDER BY created_at`,[b.service_order_id]):{rows:[]},
      b.service_order_id?db.query(`SELECT rating,comments,created_at FROM public.customer_reviews WHERE service_order_id=$1 AND customer_id=$2`,[b.service_order_id,actor.customer_id]):{rows:[]},
      customerBookingState(db,id,actor.customer_id,false)
    ]);
    // Measured weight and item count are recorded on the laundry job, which customers cannot read
    // directly (it carries staff intake notes). Only these two figures are projected, for an order
    // whose ownership was verified above.
    let intake=null;
    if(b.service_order_id&&b.service_family==='laundry'){
      const j=await asSystem(c=>c.query(`SELECT j.measured_weight_kg,(SELECT COALESCE(sum(quantity),0)::int FROM public.laundry_items li WHERE li.laundry_job_id=j.id) AS item_count,j.inspected_at
        FROM public.laundry_jobs j JOIN public.service_orders o ON o.id=j.service_order_id WHERE j.service_order_id=$1 AND o.customer_id=$2`,[b.service_order_id,actor.customer_id]));
      if(j.rowCount)intake={measured_weight_kg:j.rows[0].measured_weight_kg,item_count:j.rows[0].item_count,recorded:j.rows[0].measured_weight_kg!==null||j.rows[0].item_count>0};
    }
    const timeline=[...bookingEvents.rows.map(e=>({from_status:e.from_status,to_status:e.to_status,display_status:e.from_status===e.to_status?(e.event_data?.changed_fields?'Booking details updated':e.event_data?.new_slot_id?'Booking rescheduled':customerTrackingLabel(e.to_status)):customerTrackingLabel(e.to_status),created_at:e.created_at,source:'booking',kind:'recorded'})),
      ...orderEvents.rows.map(e=>({from_status:e.from_status,to_status:e.to_status,display_status:customerTrackingLabel(e.to_status),created_at:e.created_at,source:'service_order',kind:'recorded'})),
      ...progress.rows.map(e=>({from_status:e.from_status,to_status:e.to_status,display_status:progressLabel(e),created_at:e.created_at,source:e.source,leg_type:e.leg_type,kind:e.is_backfill?'stage_when_tracking_began':'recorded'}))]
      .sort((x,y)=>new Date(x.created_at).getTime()-new Date(y.created_at).getTime());
    const jobStage=[...progress.rows].reverse().find(e=>e.source!=='fulfilment_leg');
    const scheduled=[...(b.requested_start&&['confirmed','in_service'].includes(b.status)?[{label:'Scheduled appointment',start:b.requested_start,end:b.requested_end}]:[]),
      ...fulfilment.rows.filter(l=>l.scheduled_start&&!['completed','cancelled','failed'].includes(l.status)).map(l=>({label:`${progressLabel({source:'fulfilment_leg',leg_type:l.leg_type,to_status:'scheduled'})}`,start:l.scheduled_start,end:l.scheduled_end}))];
    const latest=timeline[timeline.length-1];
    const tracking={current:latest?{label:latest.display_status,at:latest.created_at}:{label:customerTrackingLabel(b.status),at:b.created_at},
      milestones:timeline,scheduled,intake,
      next_step:['cancelled','declined','no_show','closed','fulfilled'].includes(b.status)?null:jobStage?nextExpectedStep(b.service_family,jobStage.to_status):null,
      eta:null,eta_note:'MGT does not publish estimated completion times. Scheduled times above are appointments, not live tracking.',
      live_location:false};
    const fulfilmentView=fulfilment.rows.map(l=>({leg_type:l.leg_type,status:l.status,label:progressLabel({source:'fulfilment_leg',leg_type:l.leg_type,to_status:l.status}),scheduled_start:l.scheduled_start,scheduled_end:l.scheduled_end,completed_at:l.completed_at}));
    if(customerBookingDetail[2])return json(res,200,{booking:{id:b.id,booking_number:b.booking_number,status:b.status,service_name:b.service_name,service_family:b.service_family,fulfilment_mode:b.fulfilment_mode,order_number:b.order_number,order_status:b.order_status},timeline,fulfilment:fulfilmentView,tracking});
    return json(res,200,{booking:b,timeline,fulfilment:fulfilmentView,tracking,actions:state.capabilities,review:review.rows[0]||null,
      documents:{booking_confirmation:`/api/customer/documents/booking/${b.id}`,quote:b.quote_id&&b.quote_status!=='draft'?`/api/customer/documents/quote/${b.quote_id}`:null}});
  }

  const customerInvoiceDetail=routeMatch(path,/^\/api\/customer\/invoices\/([0-9a-f-]+)$/i);
  if(method==='GET'&&customerInvoiceDetail){
    requireActor(actor);if(actor.account_type!=='customer')throw new HttpError(403,'Customer account required.');
    const r=await db.query(`SELECT i.id,i.invoice_number,i.service_order_id,i.currency,i.subtotal,i.fees,i.tax,i.total,i.status,i.issued_at,i.due_at,
      o.order_number,b.booking_number,s.name AS service_name,
      COALESCE((SELECT sum(p.amount) FROM public.payments p WHERE p.invoice_id=i.id AND p.status='succeeded'),0)::numeric(14,2) AS amount_paid,
      CASE WHEN i.status IN ('void','refunded') THEN 0 ELSE GREATEST(i.total-COALESCE((SELECT sum(p.amount) FROM public.payments p WHERE p.invoice_id=i.id AND p.status='succeeded'),0),0) END::numeric(14,2) AS outstanding_balance,
      b.id AS booking_id
      FROM public.invoices i JOIN public.service_orders o ON o.id=i.service_order_id AND o.customer_id=i.customer_id
      JOIN public.bookings b ON b.id=o.booking_id AND b.customer_id=i.customer_id JOIN public.services s ON s.id=b.service_id
      WHERE i.id=$1 AND i.customer_id=$2 AND i.status<>'draft'`,[customerInvoiceDetail[1],actor.customer_id]);
    if(!r.rowCount)throw new HttpError(404,'Invoice not found.');
    const payments=await db.query(`SELECT id,provider,provider_reference,amount,currency,status,received_at,created_at FROM public.payments WHERE invoice_id=$1 AND customer_id=$2 ORDER BY created_at DESC`,[customerInvoiceDetail[1],actor.customer_id]);
    const refunds=await db.query(`SELECT r.id,r.amount,r.reason,r.status,r.created_at,r.updated_at FROM public.refunds r JOIN public.payments p ON p.id=r.payment_id WHERE p.invoice_id=$1 AND p.customer_id=$2 ORDER BY r.created_at DESC`,[customerInvoiceDetail[1],actor.customer_id]);
    return json(res,200,{invoice:r.rows[0],payments:payments.rows,refunds:refunds.rows});
  }

  if(method==='GET'&&path==='/api/customer/payment-capabilities'){
    requireActor(actor);if(actor.account_type!=='customer')throw new HttpError(403,'Customer account required.');
    const mockEnabled=process.env.NODE_ENV!=='production'&&process.env.MGT_ENABLE_MOCK_PAYMENTS==='true';
    return json(res,200,{payment_initiation_enabled:mockEnabled,mode:mockEnabled?'mock_test':'unconfigured',live_providers_enabled:false});
  }

  if(method==='GET'&&path==='/api/customer/payments'){
    requireActor(actor);if(actor.account_type!=='customer')throw new HttpError(403,'Customer account required.');
    const [payments,refunds]=await Promise.all([
      db.query(`SELECT p.id,p.provider,p.provider_reference,p.amount,p.currency,p.status,p.received_at,p.created_at,
        i.id AS invoice_id,i.invoice_number,o.order_number FROM public.payments p
        LEFT JOIN public.invoices i ON i.id=p.invoice_id AND i.customer_id=p.customer_id
        JOIN public.service_orders o ON o.id=p.service_order_id AND o.customer_id=p.customer_id
        WHERE p.customer_id=$1 ORDER BY p.created_at DESC LIMIT 200`,[actor.customer_id]),
      db.query(`SELECT r.id,r.payment_id,r.amount,r.reason,r.status,r.provider_reference,r.created_at,r.updated_at,
        p.provider,p.currency,p.invoice_id,i.invoice_number FROM public.refunds r JOIN public.payments p ON p.id=r.payment_id
        LEFT JOIN public.invoices i ON i.id=p.invoice_id AND i.customer_id=p.customer_id
        WHERE p.customer_id=$1 ORDER BY r.created_at DESC LIMIT 200`,[actor.customer_id])
    ]);
    return json(res,200,{payments:payments.rows,refunds:refunds.rows});
  }

  if(method==='GET'&&path==='/api/customer/support'){
    requireActor(actor);if(actor.account_type!=='customer')throw new HttpError(403,'Customer account required.');
    const r=await db.query(`SELECT t.id,t.ticket_number,t.category,t.subject,t.status,t.booking_id,t.service_order_id,t.invoice_id,t.request_type,t.complaint_id,t.created_at,t.updated_at,
      b.booking_number,(SELECT count(*)::int FROM public.support_messages m WHERE m.ticket_id=t.id AND m.is_internal=false) AS message_count,
      (SELECT m.author_type FROM public.support_messages m WHERE m.ticket_id=t.id AND m.is_internal=false ORDER BY m.created_at DESC LIMIT 1) AS last_author
      FROM public.support_tickets t LEFT JOIN public.bookings b ON b.id=t.booking_id AND b.customer_id=t.customer_id WHERE t.customer_id=$1 ORDER BY t.updated_at DESC LIMIT 100`,[actor.customer_id]);
    return json(res,200,{tickets:r.rows});
  }
  if(method==='POST'&&path==='/api/customer/support'){
    requireActor(actor);if(actor.account_type!=='customer')throw new HttpError(403,'Customer account required.');
    const category=requiredString(body.category,'Category',40),subject=requiredString(body.subject,'Subject',180),message=requiredString(body.message,'Message',8000);
    // Complaints, rework and account closure have their own endpoints so they are linked and auditable.
    if(!SUPPORT_CATEGORIES.includes(category))throw new HttpError(400,'Unsupported support category.');
    const ticket=await transaction(async client=>{
      let bookingId=body.booking_id||null,orderId=body.service_order_id||null,invoiceId=body.invoice_id||null;
      if(bookingId){const own=await client.query(`SELECT id FROM public.bookings WHERE id=$1 AND customer_id=$2`,[bookingId,actor.customer_id]);if(!own.rowCount)throw new HttpError(404,'Related booking not found.');}
      if(orderId){const own=await client.query(`SELECT id,booking_id FROM public.service_orders WHERE id=$1 AND customer_id=$2`,[orderId,actor.customer_id]);if(!own.rowCount)throw new HttpError(404,'Related service order not found.');if(bookingId&&own.rows[0].booking_id!==bookingId)throw new HttpError(400,'The selected order does not belong to the selected booking.');bookingId=own.rows[0].booking_id;}
      if(invoiceId){const own=await client.query(`SELECT i.id,i.service_order_id,o.booking_id FROM public.invoices i JOIN public.service_orders o ON o.id=i.service_order_id AND o.customer_id=i.customer_id WHERE i.id=$1 AND i.customer_id=$2`,[invoiceId,actor.customer_id]);if(!own.rowCount)throw new HttpError(404,'Related invoice not found.');if(orderId&&own.rows[0].service_order_id!==orderId)throw new HttpError(400,'The selected invoice does not belong to the selected order.');if(bookingId&&own.rows[0].booking_id!==bookingId)throw new HttpError(400,'The selected invoice does not belong to the selected booking.');orderId=own.rows[0].service_order_id;bookingId=own.rows[0].booking_id;}
      const number=`MGT-SUP-${Date.now().toString(36).toUpperCase()}-${randomBytes(3).toString('hex').toUpperCase()}`;
      const t=await client.query(`INSERT INTO public.support_tickets(ticket_number,customer_id,booking_id,service_order_id,invoice_id,category,subject)
        VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,ticket_number,category,subject,status,request_type,created_at,updated_at`,[number,actor.customer_id,bookingId,orderId,invoiceId,category,subject]);
      await client.query(`INSERT INTO public.support_messages(ticket_id,customer_id,author_type,author_user_id,body) VALUES($1,$2,'customer',$3,$4)`,[t.rows[0].id,actor.customer_id,actor.id,message]);
      await client.query(`INSERT INTO public.support_ticket_events(ticket_id,customer_id,from_status,to_status,actor_type,actor_user_id,reason) VALUES($1,$2,NULL,'open','customer',$3,'Customer created support request')`,[t.rows[0].id,actor.customer_id,actor.id]);
      await audit(client,actor,'support.ticket.created','support_ticket',t.rows[0].id,null,t.rows[0]);
      await notifySupportStaff(bookingId,t.rows[0].id,number,subject);
      return t.rows[0];
    });
    return json(res,201,{ticket});
  }
  const customerSupportTicket=routeMatch(path,/^\/api\/customer\/support\/([0-9a-f-]+)(?:\/(messages))?$/i);
  if(method==='GET'&&customerSupportTicket){
    requireActor(actor);if(actor.account_type!=='customer')throw new HttpError(403,'Customer account required.');
    const t=await db.query(`SELECT t.id,t.ticket_number,t.category,t.subject,t.status,t.booking_id,t.service_order_id,t.invoice_id,t.request_type,t.requested_resolution,t.complaint_id,t.created_at,t.updated_at,
      b.booking_number,i.invoice_number FROM public.support_tickets t LEFT JOIN public.bookings b ON b.id=t.booking_id AND b.customer_id=t.customer_id
      LEFT JOIN public.invoices i ON i.id=t.invoice_id AND i.customer_id=t.customer_id WHERE t.id=$1 AND t.customer_id=$2`,[customerSupportTicket[1],actor.customer_id]);
    if(!t.rowCount)throw new HttpError(404,'Support request not found.');
    let complaint=null;
    if(t.rows[0].complaint_id){
      const c=await db.query(`SELECT c.id,c.request_kind,c.category,c.status,c.requested_resolution,CASE WHEN c.status IN ('resolved','rejected') THEN c.resolution ELSE '' END AS resolution,c.resolved_at,
          (SELECT r.status FROM public.rework_tasks r WHERE r.complaint_id=c.id ORDER BY r.created_at DESC LIMIT 1) AS rework_status,
          COALESCE((SELECT json_agg(json_build_object('from_status',e.from_status,'to_status',e.to_status,'note',e.customer_note,'created_at',e.created_at) ORDER BY e.created_at) FROM public.complaint_events e WHERE e.complaint_id=c.id),'[]'::json) AS history
        FROM public.complaints c WHERE c.id=$1 AND c.customer_id=$2`,[t.rows[0].complaint_id,actor.customer_id]);
      complaint=c.rows[0]||null;
    }
    const [messages,events]=await Promise.all([
      db.query(`SELECT id,author_type,body,created_at FROM public.support_messages WHERE ticket_id=$1 AND is_internal=false ORDER BY created_at`,[customerSupportTicket[1]]),
      db.query(`SELECT from_status,to_status,actor_type,created_at FROM public.support_ticket_events WHERE ticket_id=$1 ORDER BY created_at`,[customerSupportTicket[1]])
    ]);
    return json(res,200,{ticket:t.rows[0],messages:messages.rows,events:events.rows,complaint});
  }
  if(method==='POST'&&customerSupportTicket&&customerSupportTicket[2]==='messages'){
    requireActor(actor);if(actor.account_type!=='customer')throw new HttpError(403,'Customer account required.');
    const message=requiredString(body.message,'Message',8000);
    const result=await transaction(async client=>{
      const t=await client.query(`SELECT id,status FROM public.support_tickets WHERE id=$1 AND customer_id=$2 FOR UPDATE`,[customerSupportTicket[1],actor.customer_id]);
      if(!t.rowCount)throw new HttpError(404,'Support request not found.');
      if(['resolved','closed'].includes(t.rows[0].status))throw new HttpError(409,'This support request is closed. Create a new request for further assistance.');
      const m=await client.query(`INSERT INTO public.support_messages(ticket_id,customer_id,author_type,author_user_id,body) VALUES($1,$2,'customer',$3,$4) RETURNING id,author_type,body,created_at`,[t.rows[0].id,actor.customer_id,actor.id,message]);
      if(t.rows[0].status==='awaiting_customer'){
        await client.query(`UPDATE public.support_tickets SET status='in_progress',updated_at=now() WHERE id=$1`,[t.rows[0].id]);
        await client.query(`INSERT INTO public.support_ticket_events(ticket_id,customer_id,from_status,to_status,actor_type,actor_user_id,reason) VALUES($1,$2,'awaiting_customer','in_progress','customer',$3,'Customer replied')`,[t.rows[0].id,actor.customer_id,actor.id]);
      }else await client.query(`UPDATE public.support_tickets SET updated_at=now() WHERE id=$1`,[t.rows[0].id]);
      await audit(client,actor,'support.message.created','support_ticket',t.rows[0].id,null,{message_id:m.rows[0].id});
      return m.rows[0];
    });
    return json(res,201,{message:result});
  }

  if(method==='GET'&&path==='/api/ops/support'){
    requirePermission(actor,'customer.support');
    const r=await db.query(`SELECT t.id,t.ticket_number,t.category,t.subject,t.status,t.priority,t.created_at,t.updated_at,
      c.display_name AS customer_name,c.phone AS customer_phone,b.branch_id,
      (SELECT count(*)::int FROM public.support_messages m WHERE m.ticket_id=t.id AND m.is_internal=false) AS message_count
      FROM public.support_tickets t JOIN public.customers c ON c.id=t.customer_id
      LEFT JOIN public.bookings b ON b.id=t.booking_id
      WHERE $1::boolean OR b.branch_id IS NULL OR b.branch_id=ANY($2::uuid[])
      ORDER BY CASE t.priority WHEN 'high' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END,t.updated_at LIMIT 200`,[actor.global_permissions.has('customer.support'),actor.branch_ids||[]]);
    const tickets=r.rows;
    return json(res,200,{tickets});
  }
  const opsSupportTicket=routeMatch(path,/^\/api\/ops\/support\/([0-9a-f-]+)(?:\/(messages|status))?$/i);
  if(method==='GET'&&opsSupportTicket&& !opsSupportTicket[2]){
    requirePermission(actor,'customer.support');
    const t=await db.query(`SELECT t.*,c.display_name AS customer_name,c.email AS customer_email,c.phone AS customer_phone,b.branch_id FROM public.support_tickets t JOIN public.customers c ON c.id=t.customer_id LEFT JOIN public.bookings b ON b.id=t.booking_id WHERE t.id=$1`,[opsSupportTicket[1]]);
    if(!t.rowCount)throw new HttpError(404,'Support request not found.');
    if(t.rows[0].branch_id&&!actor.global_permissions.has('customer.support'))ensureBranchAccess(actor,t.rows[0].branch_id);
    const messages=await db.query(`SELECT id,author_type,body,is_internal,created_at FROM public.support_messages WHERE ticket_id=$1 ORDER BY created_at`,[opsSupportTicket[1]]);
    return json(res,200,{ticket:t.rows[0],messages:messages.rows});
  }
  if(method==='POST'&&opsSupportTicket&&opsSupportTicket[2]==='messages'){
    requirePermission(actor,'customer.support');
    const message=requiredString(body.message,'Message',8000),internal=body.is_internal===true;
    const result=await transaction(async client=>{
      const t=await client.query(`SELECT t.id,t.customer_id,t.status,b.branch_id FROM public.support_tickets t LEFT JOIN public.bookings b ON b.id=t.booking_id WHERE t.id=$1 FOR UPDATE OF t`,[opsSupportTicket[1]]);
      if(!t.rowCount)throw new HttpError(404,'Support request not found.');
      if(t.rows[0].branch_id&&!actor.global_permissions.has('customer.support'))ensureBranchAccess(actor,t.rows[0].branch_id);
      if(['resolved','closed'].includes(t.rows[0].status))throw new HttpError(409,'This support request is closed.');
      const m=await client.query(`INSERT INTO public.support_messages(ticket_id,customer_id,author_type,author_staff_id,body,is_internal) VALUES($1,$2,'staff',$3,$4,$5) RETURNING id,author_type,body,is_internal,created_at`,[t.rows[0].id,t.rows[0].customer_id,actor.staff_id,message,internal]);
      const next=internal?'in_progress':'awaiting_customer';
      await client.query(`UPDATE public.support_tickets SET status=$1,updated_at=now() WHERE id=$2`,[next,t.rows[0].id]);
      await client.query(`INSERT INTO public.support_ticket_events(ticket_id,customer_id,from_status,to_status,actor_type,actor_staff_id,reason) VALUES($1,$2,$3,$4,'staff',$5,$6)`,[t.rows[0].id,t.rows[0].customer_id,t.rows[0].status,next,actor.staff_id,internal?'Internal note added':'Staff response sent']);
      if(!internal)await enqueueNotification(client,{customerId:t.rows[0].customer_id,template:'support_response',eventType:'support.message.created',eventId:m.rows[0].id,payload:{ticket_id:t.rows[0].id},key:`support_message:${m.rows[0].id}:customer`});
      await audit(client,actor,'support.staff_message.created','support_ticket',t.rows[0].id,null,{message_id:m.rows[0].id,is_internal:internal});
      return m.rows[0];
    });
    return json(res,201,{message:result});
  }
  if(method==='PATCH'&&opsSupportTicket&&opsSupportTicket[2]==='status'){
    requirePermission(actor,'customer.support');
    const status=requiredString(body.status,'Status',30),reason=String(body.reason||'Support status updated').slice(0,500);
    if(!['assigned','in_progress','awaiting_customer','resolved','closed','open'].includes(status))throw new HttpError(400,'Unsupported support status.');
    const ticket=await transaction(async client=>{
      const old=await client.query(`SELECT t.*,b.branch_id FROM public.support_tickets t LEFT JOIN public.bookings b ON b.id=t.booking_id WHERE t.id=$1 FOR UPDATE OF t`,[opsSupportTicket[1]]);
      if(!old.rowCount)throw new HttpError(404,'Support request not found.');
      if(old.rows[0].branch_id&&!actor.global_permissions.has('customer.support'))ensureBranchAccess(actor,old.rows[0].branch_id);
      if(!isSupportTransitionAllowed(old.rows[0].status,status))throw new HttpError(409,`Support transition ${old.rows[0].status} to ${status} is not permitted.`);
      const next=await client.query(`UPDATE public.support_tickets SET status=$1,assigned_staff_id=CASE WHEN $1='assigned' THEN $2 ELSE assigned_staff_id END,resolved_at=CASE WHEN $1='resolved' THEN now() ELSE resolved_at END,closed_at=CASE WHEN $1='closed' THEN now() ELSE closed_at END,updated_at=now() WHERE id=$3 RETURNING id,ticket_number,status,assigned_staff_id,updated_at`,[status,actor.staff_id,old.rows[0].id]);
      if(old.rows[0].status!==status)await client.query(`INSERT INTO public.support_ticket_events(ticket_id,customer_id,from_status,to_status,actor_type,actor_staff_id,reason) VALUES($1,$2,$3,$4,'staff',$5,$6)`,[old.rows[0].id,old.rows[0].customer_id,old.rows[0].status,status,actor.staff_id,reason]);
      await audit(client,actor,'support.status_changed','support_ticket',old.rows[0].id,old.rows[0],next.rows[0],reason);
      await enqueueNotification(client,{customerId:old.rows[0].customer_id,template:'support_status_updated',eventType:'support.status_changed',eventId:old.rows[0].id,payload:{ticket_id:old.rows[0].id,ticket_number:old.rows[0].ticket_number,status},key:`support:${old.rows[0].id}:status:${status}:${next.rows[0].updated_at}`});
      return next.rows[0];
    });
    return json(res,200,{ticket});
  }

  if (method === 'GET' && path === '/api/customer/quotes') {
    requireActor(actor); if(actor.account_type!=='customer') throw new HttpError(403,'Customer account required.');
    const r=await db.query(`SELECT q.id,q.quote_number,q.status,q.currency,q.subtotal,q.fees,q.tax,q.total,q.valid_until,q.current_revision,q.requested_fulfilment_mode,q.service_id,q.branch_id,q.address_id,q.request_scope,s.name AS service_name,s.service_family
      FROM public.quotes q JOIN public.services s ON s.id=q.service_id WHERE q.customer_id=$1 ORDER BY q.created_at DESC LIMIT 100`,[actor.customer_id]);
    return json(res,200,{quotes:r.rows});
  }
  if (method === 'POST' && path === '/api/customer/quotes') {
    requireActor(actor); if(actor.account_type!=='customer') throw new HttpError(403,'Customer account required.');
    if(body.scope!==undefined&&(typeof body.scope!=='object'||Array.isArray(body.scope)||Buffer.byteLength(JSON.stringify(body.scope),'utf8')>16000))throw new HttpError(400,'Quote scope must be an object no larger than 16 KB.');
    const serviceId=requiredString(body.service_id,'Service',64);
    const quote=await transaction(async client=>{
      const service=await client.query(`SELECT service_id,quote_request_enabled,fulfilment_modes FROM public.public_service_catalogue WHERE service_id=$1 AND quote_request_enabled=true`,[serviceId]);
      if(!service.rowCount) throw new HttpError(409,'Quote requests are not enabled for this service.');
      const mode=requiredString(body.fulfilment_mode,'Fulfilment mode',40);
      if(!service.rows[0].fulfilment_modes.includes(mode)) throw new HttpError(400,'Unsupported fulfilment mode.');
      const addressId=body.address_id||null;
      let zoneId=null;
      if(addressId){
        const owned=await client.query(`SELECT id,zone_id FROM public.customer_addresses WHERE id=$1 AND customer_id=$2 AND archived_at IS NULL`,[addressId,actor.customer_id]);
        if(!owned.rowCount) throw new HttpError(404,'Address not found.');
        zoneId=owned.rows[0].zone_id;
      }
      const branchId=body.branch_id||null;
      if((mode==='collection_delivery'||mode==='onsite')&&!addressId) throw new HttpError(400,'Select an address for this fulfilment method.');
      if(mode==='branch_dropoff'&&!branchId) throw new HttpError(400,'Select a branch for drop-off.');
      if(branchId){
        const available=await client.query(`SELECT 1 FROM public.branch_service_availability a JOIN public.branches b ON b.id=a.branch_id
          WHERE a.branch_id=$1 AND a.service_id=$2 AND a.fulfilment_mode=$3 AND a.is_enabled AND b.is_active`,[branchId,serviceId,mode]);
        if(!available.rowCount) throw new HttpError(409,'This branch does not currently offer this service and fulfilment method.');
      }
      if(mode!=='branch_dropoff'){
        if(!zoneId) throw new HttpError(409,'The selected address is not assigned to an active service zone.');
        const covered=await client.query(`SELECT 1 FROM public.service_zone_availability a JOIN public.service_zones z ON z.id=a.zone_id
          WHERE a.zone_id=$1 AND a.service_id=$2 AND a.fulfilment_mode=$3 AND a.is_enabled AND z.is_active`,[zoneId,serviceId,mode]);
        if(!covered.rowCount) throw new HttpError(409,'The selected address is outside the active service coverage for this method.');
      }
      const number=`MGT-Q-${Date.now().toString(36).toUpperCase()}-${randomBytes(3).toString('hex').toUpperCase()}`;
      const r=await client.query(`INSERT INTO public.quotes(quote_number,customer_id,service_id,branch_id,address_id,requested_fulfilment_mode,request_scope,status,quote_channel,currency,subtotal,fees,tax,total)
        VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,'draft','public','KES',0,0,0,0) RETURNING id,quote_number,status,current_revision`,
        [number,actor.customer_id,serviceId,branchId,addressId,mode,JSON.stringify(body.scope||{})]);
      await audit(client,actor,'quote.requested','quote',r.rows[0].id,null,{service_id:serviceId,scope:body.scope||{},fulfilment_mode:mode});
      await enqueueNotification(client,{customerId:actor.customer_id,template:'quote_requested',eventType:'quote.requested',eventId:r.rows[0].id,payload:{quote_id:r.rows[0].id,quote_number:r.rows[0].quote_number},key:`quote:${r.rows[0].id}:requested`});
      return r.rows[0];
    });
    return json(res,201,{quote});
  }
  const customerQuoteDetail=routeMatch(path,/^\/api\/customer\/quotes\/([0-9a-f-]+)$/i);
  if(method==='GET'&&customerQuoteDetail){
    requireActor(actor);if(actor.account_type!=='customer')throw new HttpError(403,'Customer account required.');
    const q=await db.query(`SELECT q.id,q.quote_number,q.status,q.currency,q.subtotal,q.fees,q.tax,q.total,q.valid_until,q.current_revision,
      q.requested_fulfilment_mode,q.request_scope,q.created_at,q.updated_at,s.name AS service_name,s.description AS service_description,
      a.label AS address_label,a.address AS service_address,b.name AS branch_name
      FROM public.quotes q JOIN public.services s ON s.id=q.service_id
      LEFT JOIN public.customer_addresses a ON a.id=q.address_id AND a.customer_id=q.customer_id
      LEFT JOIN public.branches b ON b.id=q.branch_id WHERE q.id=$1 AND q.customer_id=$2`,[customerQuoteDetail[1],actor.customer_id]);
    if(!q.rowCount)throw new HttpError(404,'Quotation not found.');
    const [revisions,decisions]=await Promise.all([
      db.query(`SELECT revision,scope_snapshot,pricing_snapshot,subtotal,fees,tax,total,change_reason,created_at FROM public.quote_revisions WHERE quote_id=$1 ORDER BY revision DESC`,[customerQuoteDetail[1]]),
      db.query(`SELECT revision,decision,decision_channel,notes,decided_at FROM public.quote_approvals WHERE quote_id=$1 ORDER BY decided_at DESC`,[customerQuoteDetail[1]])
    ]);
    return json(res,200,{quote:q.rows[0],revisions:revisions.rows,decisions:decisions.rows});
  }

  const quoteDecision=routeMatch(path,/^\/api\/customer\/quotes\/([0-9a-f-]+)\/decision$/i);
  if(method==='POST'&&quoteDecision){
    requireActor(actor); if(actor.account_type!=='customer') throw new HttpError(403,'Customer account required.');
    const decision=requiredString(body.decision,'Decision',30);
    if(!['approved','declined','requested_change'].includes(decision)) throw new HttpError(400,'Unsupported quote decision.');
    const result=await transaction(async client=>{
      const q=await client.query(`SELECT id,status,current_revision FROM public.quotes WHERE id=$1 AND customer_id=$2 FOR UPDATE`,[quoteDecision[1],actor.customer_id]);
      if(!q.rowCount) throw new HttpError(404,'Quote not found.');
      if(q.rows[0].status!=='awaiting_approval') throw new HttpError(409,'This quote is not awaiting customer approval.');
      const revision=await client.query(`SELECT id FROM public.quote_revisions WHERE quote_id=$1 AND revision=$2`,[q.rows[0].id,q.rows[0].current_revision]);
      if(!revision.rowCount) throw new HttpError(409,'Quote revision is missing.');
      await client.query(`INSERT INTO public.quote_approvals(quote_id,revision,decision,decision_channel,actor_reference,notes)
        VALUES($1,$2,$3,'customer_portal',$4,$5)`,[q.rows[0].id,q.rows[0].current_revision,decision,actor.id,String(body.notes||'').slice(0,1000)]);
      const status=decision==='approved'?'approved':decision==='declined'?'declined':'draft';
      const r=await client.query(`UPDATE public.quotes SET status=$1,updated_at=now() WHERE id=$2 RETURNING id,quote_number,status,current_revision,total,currency`,[status,q.rows[0].id]);
      await audit(client,actor,`quote.${decision}`,'quote',q.rows[0].id,q.rows[0],r.rows[0]);
      await enqueueNotification(client,{customerId:actor.customer_id,template:`quote_${decision}`,eventType:`quote.${decision}`,eventId:q.rows[0].id,payload:{quote_id:q.rows[0].id,quote_number:r.rows[0].quote_number,status},key:`quote:${q.rows[0].id}:customer-decision:${q.rows[0].current_revision}:${decision}`});
      return r.rows[0];
    });
    return json(res,200,{quote:result});
  }
  const quoteRevision=routeMatch(path,/^\/api\/admin\/quotes\/([0-9a-f-]+)\/revision$/i);
  if(method==='POST'&&quoteRevision){
    requirePermission(actor,'booking.manage');
    const money=(v,field)=>{const s=String(v);if(!/^\d{1,12}(\.\d{1,2})?$/.test(s))throw new HttpError(400,`${field} must be a non-negative amount with up to two decimal places.`);return s;};
    const subtotal=money(body.subtotal,'Subtotal'),fees=money(body.fees??'0','Fees'),tax=money(body.tax??'0','Tax'),total=money(body.total,'Total');
    const cents=v=>{const [a,b='']=v.split('.');return BigInt(a)*100n+BigInt((b+'00').slice(0,2));};
    if(cents(subtotal)+cents(fees)+cents(tax)!==cents(total)) throw new HttpError(400,'Quote total must equal subtotal plus fees plus tax.');
    const result=await transaction(async client=>{
      const q=await client.query(`SELECT * FROM public.quotes WHERE id=$1 FOR UPDATE`,[quoteRevision[1]]);
      if(!q.rowCount) throw new HttpError(404,'Quote not found.');
      ensureBranchAccess(actor,q.rows[0].branch_id);
      const revisionQ=await client.query(`SELECT COALESCE(MAX(revision),0)::int+1 AS next_revision FROM public.quote_revisions WHERE quote_id=$1`,[q.rows[0].id]);
      const revision=revisionQ.rows[0].next_revision;
      const r=await client.query(`INSERT INTO public.quote_revisions(quote_id,revision,scope_snapshot,pricing_snapshot,subtotal,fees,tax,total,change_reason,created_by)
        VALUES($1,$2,$3::jsonb,$4::jsonb,$5,$6,$7,$8,$9,$10) RETURNING *`,
        [q.rows[0].id,revision,JSON.stringify(body.scope||{}),JSON.stringify(body.pricing||{}),subtotal,fees,tax,total,requiredString(body.change_reason,'Quote revision reason',500),actor.staff_id]);
      const updated=await client.query(`UPDATE public.quotes SET status='awaiting_approval',current_revision=$1,subtotal=$2,fees=$3,tax=$4,total=$5,valid_until=$6,updated_at=now() WHERE id=$7 RETURNING id,quote_number,status,current_revision,total,currency`,
        [revision,subtotal,fees,tax,total,body.valid_until||null,q.rows[0].id]);
      await audit(client,actor,'quote.revised','quote',q.rows[0].id,q.rows[0],updated.rows[0],body.change_reason);
      await enqueueNotification(client,{customerId:q.rows[0].customer_id,template:'quote_ready',eventType:'quote.awaiting_approval',eventId:q.rows[0].id,payload:{quote_id:q.rows[0].id,quote_number:updated.rows[0].quote_number,total:String(updated.rows[0].total),currency:updated.rows[0].currency},key:`quote:${q.rows[0].id}:revision:${revision}:ready`});
      return {quote:updated.rows[0],revision:r.rows[0]};
    });
    return json(res,201,result);
  }

  if(method==='POST'&&path==='/api/customer/pricing/preview'){
    requireActor(actor); if(actor.account_type!=='customer') throw new HttpError(403,'Customer account required.');
    const serviceId=requiredString(body.service_id,'Service',64),basis=requiredString(body.pricing_basis,'Pricing basis',40);
    const service=await db.query(`SELECT service_id,service_family,customer_segment FROM public.public_service_catalogue WHERE service_id=$1 AND bookable`,[serviceId]);
    if(!service.rowCount) throw new HttpError(409,'This service is not currently bookable.');
    const segment=body.customer_segment;
    if(service.rows[0].service_family==='cleaning'&&service.rows[0].customer_segment==='both'&&!['residential','commercial'].includes(segment))throw new HttpError(400,'Choose residential or commercial cleaning before calculating a price.');
    if(service.rows[0].customer_segment!=='both'&&segment&&segment!==service.rows[0].customer_segment)throw new HttpError(400,'Customer segment does not match this service.');
    const result=await transaction(async client=>{
      let branchId=body.branch_id||null;
      if(body.address_id){const a=await client.query(`SELECT id FROM public.customer_addresses WHERE id=$1 AND customer_id=$2`,[body.address_id,actor.customer_id]);if(!a.rowCount)throw new HttpError(404,'Address not found.');}
      return configuredPrice(client,{serviceId,branchId,segment:segment||service.rows[0].customer_segment,basis,quantity:body.quantity});
    });
    return json(res,200,{price:result});
  }

  if (method === 'GET' && path === '/api/customer/bookings') {
    requireActor(actor);
    if (actor.account_type === 'customer') {
      // Phase 6: canonical status filter (or the groups active/completed/cancelled) and pagination.
      const groups={all:CANONICAL_BOOKING_STATUSES,active:ACTIVE_BOOKING_STATUSES,completed:['fulfilled','closed'],cancelled:['cancelled','declined','no_show']};
      const filter=url.searchParams.get('status')||'all';
      const statuses=groups[filter]||(CANONICAL_BOOKING_STATUSES.includes(filter)?[filter]:null);
      if(!statuses)throw new HttpError(400,'Unsupported booking status filter.');
      const pageSize=Math.min(Math.max(Number.parseInt(url.searchParams.get('page_size')||'50',10)||50,1),100);
      const page=Math.max(Number.parseInt(url.searchParams.get('page')||'1',10)||1,1);
      const [r,counts] = await Promise.all([db.query(`SELECT b.id,b.booking_number,b.status,b.fulfilment_mode,b.requested_start,b.requested_end,b.currency,b.estimated_total,b.created_at,
        s.name AS service_name,s.service_family,cat.name AS service_category,br.name AS branch_name,a.label AS address_label,o.order_number,o.status AS order_status,o.approved_total,
        q.status AS quote_status
        FROM public.bookings b JOIN public.services s ON s.id=b.service_id LEFT JOIN public.service_categories cat ON cat.id=s.category_id LEFT JOIN public.branches br ON br.id=b.branch_id
        LEFT JOIN public.customer_addresses a ON a.id=b.address_id AND a.customer_id=b.customer_id
        LEFT JOIN public.service_orders o ON o.booking_id=b.id AND o.customer_id=b.customer_id
        LEFT JOIN public.quotes q ON q.id=b.quote_id AND q.customer_id=b.customer_id
        WHERE b.customer_id=$1 AND b.status=ANY($2::text[]) ORDER BY b.created_at DESC LIMIT $3 OFFSET $4`,[actor.customer_id,statuses,pageSize,(page-1)*pageSize]),
        db.query(`SELECT status,count(*)::int AS n FROM public.bookings WHERE customer_id=$1 GROUP BY status`,[actor.customer_id])]);
      const statusCounts=Object.fromEntries(counts.rows.map(x=>[x.status,x.n]));
      const total=statuses.reduce((n,st)=>n+(statusCounts[st]||0),0);
      return json(res,200,{bookings:r.rows,total,page,page_size:pageSize,status_counts:statusCounts});
    }
    if(actor.global_permissions.has('booking.read.all')) {
      const r = await db.query(`SELECT b.id,b.booking_number,b.status,b.fulfilment_mode,b.requested_start,b.requested_end,b.currency,b.estimated_total,s.name AS service_name,s.service_family
        FROM public.bookings b JOIN public.services s ON s.id=b.service_id ORDER BY b.created_at DESC LIMIT 200`);
      return json(res,200,{bookings:r.rows});
    }
    if(!actor.permissions.has('booking.read.branch')&&!actor.permissions.has('booking.read.all')) throw new HttpError(403,'You do not have permission to view bookings.');
    if(!actor.branch_ids.length) throw new HttpError(403,'Your staff account has no assigned branch scope.');
    const r = await db.query(`SELECT b.id,b.booking_number,b.status,b.fulfilment_mode,b.requested_start,b.requested_end,b.currency,b.estimated_total,s.name AS service_name,s.service_family
      FROM public.bookings b JOIN public.services s ON s.id=b.service_id WHERE b.branch_id=ANY($1::uuid[]) ORDER BY b.created_at DESC LIMIT 200`,[actor.branch_ids]);
    return json(res,200,{bookings:r.rows});
  }
  const rescheduleBooking=routeMatch(path,/^\/api\/customer\/bookings\/([0-9a-f-]+)\/reschedule$/i);
  if(method==='POST'&&rescheduleBooking){
    requireActor(actor);if(actor.account_type!=='customer')throw new HttpError(403,'Customer account required.');
    const slotId=requiredString(body.capacity_slot_id,'Capacity slot',64);
    const result=await transaction(async client=>{
      await setActorContext(client,actor,'Customer rescheduled confirmed booking');
      const b=await client.query(`SELECT * FROM public.bookings WHERE id=$1 AND customer_id=$2 FOR UPDATE`,[rescheduleBooking[1],actor.customer_id]);
      if(!b.rowCount)throw new HttpError(404,'Booking not found.');
      const old=b.rows[0];if(old.status!=='confirmed'||!old.capacity_reserved)throw new HttpError(409,'Only confirmed bookings with an active capacity reservation can be rescheduled.');
      const lockIds=[old.capacity_slot_id,slotId].filter(Boolean).sort();
      await client.query(`SELECT id FROM public.service_capacity_slots WHERE id=ANY($1::uuid[]) ORDER BY id FOR UPDATE`,[lockIds]);
      const slot=await client.query(`SELECT * FROM public.service_capacity_slots WHERE id=$1`,[slotId]);
      if(!slot.rowCount||slot.rows[0].status!=='open'||new Date(slot.rows[0].starts_at)<=new Date()||slot.rows[0].service_id!==old.service_id||slot.rows[0].fulfilment_mode!==old.fulfilment_mode||slot.rows[0].branch_id!==old.branch_id)throw new HttpError(409,'Replacement slot is not valid for this booking.');
      if(slotId!==old.capacity_slot_id&&slot.rows[0].reserved>=slot.rows[0].capacity)throw new HttpError(409,'Replacement capacity slot is full.');
      const r=await client.query(`UPDATE public.bookings SET capacity_slot_id=$1,requested_start=$2,requested_end=$3,updated_at=now() WHERE id=$4 RETURNING id,booking_number,status,capacity_slot_id,requested_start,requested_end`,[slotId,slot.rows[0].starts_at,slot.rows[0].ends_at,old.id]);
      const event=await client.query(`INSERT INTO public.booking_events(booking_id,from_status,to_status,actor_id,reason,event_data) VALUES($1,$2,$2,$3,'Booking rescheduled',$4::jsonb) RETURNING id`,[old.id,old.status,actor.id,JSON.stringify({previous_slot_id:old.capacity_slot_id,new_slot_id:slotId})]);
      await audit(client,actor,'booking.rescheduled','booking',old.id,old,r.rows[0]);
      await enqueueNotification(client,{customerId:actor.customer_id,template:'booking_rescheduled',eventType:'booking.rescheduled',eventId:event.rows[0].id,payload:{booking_id:old.id,booking_number:old.booking_number,starts_at:slot.rows[0].starts_at},key:`booking_event:${event.rows[0].id}:notification`});
      return r.rows[0];
    });
    return json(res,200,{booking:result});
  }

  const cancelBooking=routeMatch(path,/^\/api\/customer\/bookings\/([0-9a-f-]+)\/cancel$/i);
  if(method==='POST'&&cancelBooking){
    requireActor(actor); if(actor.account_type!=='customer') throw new HttpError(403,'Customer account required.');
    const reason=String(body.reason||'Customer cancellation request').slice(0,500);
    const result=await transaction(async client=>{
      await setActorContext(client,actor,reason);
      const state=await customerBookingState(client,cancelBooking[1],actor.customer_id,true);
      const old=state.booking;
      if(!state.capabilities.cancel.allowed)throw new HttpError(409,state.capabilities.cancel.reason||'This booking can no longer be cancelled through the customer portal.',state.capabilities.cancel.route==='support'?'cancellation_requires_support':'cancellation_not_allowed');
      const r=await client.query(`UPDATE public.bookings SET status='cancelled',updated_at=now() WHERE id=$1 RETURNING id,booking_number,status`,[old.id]);
      if(state.order){
        // The service order is still 'accepted' (no work scheduled, no payment, nothing in transit), so it
        // is closed with the booking. Customers cannot write service orders; this is a server-decided step.
        await asSystem(async c=>{
          await c.query(`SELECT set_config('mgt.actor_id',$1,true),set_config('mgt.change_reason',$2,true)`,[actor.customer_id,reason]);
          await c.query(`UPDATE public.service_orders SET status='cancelled',updated_at=now() WHERE id=$1 AND customer_id=$2 AND status='accepted'`,[state.order.id,actor.customer_id]);
          await c.query(`UPDATE public.fulfilment_legs SET status='cancelled',updated_at=now() WHERE service_order_id=$1 AND status IN ('requested','scheduled','assigned','rescheduled','failed')`,[state.order.id]);
          await c.query(`INSERT INTO public.service_order_events(service_order_id,from_status,to_status,actor_type,actor_reference,reason,event_data) VALUES($1,'accepted','cancelled','customer',$2,$3,'{}'::jsonb)`,[state.order.id,actor.id,'Customer cancelled the booking before work was scheduled']);
        });
      }
      await audit(client,actor,'booking.cancelled','booking',old.id,old,r.rows[0],reason);
      await enqueueNotification(client,{customerId:actor.customer_id,template:'booking_cancelled',eventType:'booking.cancelled',eventId:old.id,payload:{booking_id:old.id,booking_number:old.booking_number},key:`booking:${old.id}:cancelled`});
      return r.rows[0];
    });
    return json(res,200,{booking:result});
  }

  if (method === 'POST' && path === '/api/customer/bookings') {
    requireActor(actor); if (actor.account_type !== 'customer') throw new HttpError(403,'Customer account required.');
    if(body.scope!==undefined&&(typeof body.scope!=='object'||body.scope===null||Array.isArray(body.scope)||Buffer.byteLength(JSON.stringify(body.scope),'utf8')>16000))throw new HttpError(400,'Booking scope must be an object no larger than 16 KB.');
    const serviceId = requiredString(body.service_id,'Service',64);
    const mode = requiredString(body.fulfilment_mode,'Fulfilment mode',40);
    if (!['collection_delivery','branch_dropoff','onsite'].includes(mode)) throw new HttpError(400,'Unsupported fulfilment mode.');
    const booking = await transaction(async client => {
      const idem=body.idempotency_key==null?null:requiredString(body.idempotency_key,'Idempotency key',160);
      if(idem){const existing=await client.query(`SELECT id,booking_number,status,fulfilment_mode,requested_start FROM public.bookings WHERE customer_id=$1 AND idempotency_key=$2`,[actor.customer_id,idem]);if(existing.rowCount)return existing.rows[0];}
      const service = await client.query(`SELECT service_id,code,name,service_family,customer_segment,bookable,fulfilment_modes FROM public.public_service_catalogue WHERE service_id=$1 AND bookable=true`,[serviceId]);
      if (!service.rowCount || !service.rows[0].fulfilment_modes.includes(mode)) throw new HttpError(409,'This service is not currently available for that booking method.','service_unavailable');
      const requestedSegment=body.scope?.customer_segment;
      if(service.rows[0].service_family==='cleaning'&&service.rows[0].customer_segment==='both'&&!['residential','commercial'].includes(requestedSegment))throw new HttpError(400,'Choose residential or commercial cleaning for this booking.');
      if(service.rows[0].customer_segment!=='both'&&requestedSegment&&requestedSegment!==service.rows[0].customer_segment)throw new HttpError(400,'Customer segment does not match this service.');
      let addressId = body.address_id || null;
      let addressZoneId = null;
      if (addressId) {
        const owned = await client.query(`SELECT id,zone_id FROM public.customer_addresses WHERE id=$1 AND customer_id=$2 AND archived_at IS NULL`,[addressId,actor.customer_id]);
        if (!owned.rowCount) throw new HttpError(404,'Address not found.');
        addressZoneId = owned.rows[0].zone_id;
      }
      if (mode === 'onsite' || mode === 'collection_delivery') {
        if (!addressId) throw new HttpError(400,'Select an address for this fulfilment method.');
      }
      let branchId = body.branch_id || null;
      if (mode === 'branch_dropoff' && !branchId) throw new HttpError(400,'Select a branch for drop-off.');
      if (branchId) {
        const available=await client.query(`SELECT 1 FROM public.branch_service_availability a JOIN public.branches b ON b.id=a.branch_id
          WHERE a.branch_id=$1 AND a.service_id=$2 AND a.fulfilment_mode=$3 AND a.is_enabled AND b.is_active`,[branchId,serviceId,mode]);
        if(!available.rowCount) throw new HttpError(409,'This branch does not currently offer the selected service and fulfilment method.');
      }
      if (mode==='collection_delivery' || (mode==='onsite' && !branchId)) {
        if(!addressZoneId) throw new HttpError(409,'The selected address is not assigned to an active service zone.');
        const covered=await client.query(`SELECT 1 FROM public.service_zone_availability a JOIN public.service_zones z ON z.id=a.zone_id
          WHERE a.zone_id=$1 AND a.service_id=$2 AND a.fulfilment_mode=$3 AND a.is_enabled AND z.is_active`,[addressZoneId,serviceId,mode]);
        if(!covered.rowCount) throw new HttpError(409,'The selected address is outside the active service coverage for this method.');
      }
      let capacitySlotId=body.capacity_slot_id||null;
      if(capacitySlotId){
        const slot=await client.query(`SELECT id,service_id,branch_id,fulfilment_mode,starts_at,status,capacity,reserved FROM public.service_capacity_slots WHERE id=$1 AND starts_at>now()`,[capacitySlotId]);
        if(!slot.rowCount||slot.rows[0].service_id!==serviceId||slot.rows[0].fulfilment_mode!==mode||slot.rows[0].status!=='open'||slot.rows[0].reserved>=slot.rows[0].capacity)throw new HttpError(409,'Selected capacity slot is no longer available.');
        if(branchId&&slot.rows[0].branch_id!==branchId)throw new HttpError(409,'Selected capacity slot belongs to another branch.');
        if(!branchId&&slot.rows[0].branch_id)branchId=slot.rows[0].branch_id;
      }
      let price=null, quoteId=null;
      if(body.quote_id){
        const q=await client.query(`SELECT q.*,qr.pricing_snapshot FROM public.quotes q LEFT JOIN public.quote_revisions qr ON qr.quote_id=q.id AND qr.revision=q.current_revision WHERE q.id=$1 AND q.customer_id=$2 AND q.service_id=$3 AND q.status='approved' FOR UPDATE OF q`,[body.quote_id,actor.customer_id,serviceId]);
        if(!q.rowCount)throw new HttpError(409,'An approved quote for this customer and service is required.');
        if(q.rows[0].requested_fulfilment_mode!==mode||q.rows[0].branch_id!==branchId||q.rows[0].address_id!==addressId)throw new HttpError(409,'Booking details must match the approved quote scope.');
        quoteId=q.rows[0].id; price={currency:q.rows[0].currency,subtotal:String(q.rows[0].subtotal),fees:String(q.rows[0].fees),tax:String(q.rows[0].tax),total:String(q.rows[0].total),snapshot:q.rows[0].pricing_snapshot||{quote_id:quoteId,revision:q.rows[0].current_revision,total:String(q.rows[0].total),currency:q.rows[0].currency}};
      } else if(body.pricing_input&&typeof body.pricing_input==='object') {
        price=await configuredPrice(client,{serviceId,branchId,segment:body.scope?.customer_segment||service.rows[0].customer_segment,basis:requiredString(body.pricing_input.pricing_basis,'Pricing basis',40),quantity:body.pricing_input.quantity});
      }
      const n = `MGT-${Date.now().toString(36).toUpperCase()}-${randomBytes(3).toString('hex').toUpperCase()}`;
      const r = await client.query(`INSERT INTO public.bookings(booking_number,customer_id,service_id,branch_id,capacity_slot_id,address_id,quote_id,fulfilment_mode,requested_start,customer_notes,scope_snapshot,price_snapshot,estimated_total,currency,idempotency_key,booking_channel,status)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12::jsonb,$13,$14,$15,'public','requested')
        RETURNING id,booking_number,status,fulfilment_mode,requested_start,estimated_total,currency`,
        [n,actor.customer_id,serviceId,branchId,capacitySlotId,addressId,quoteId,mode,body.requested_start || null,typeof body.customer_notes==='string'?body.customer_notes.slice(0,2000):'',JSON.stringify(body.scope || {}),JSON.stringify(price?.snapshot||{}),price?.total??null,price?.currency||'KES',idem]);
      await client.query(`INSERT INTO public.booking_events(booking_id,to_status,actor_id,reason,event_data)
        VALUES($1,'requested',$2,'Customer submitted a booking request','{}'::jsonb)`,[r.rows[0].id,actor.id]);
      await audit(client,actor,'booking.requested','booking',r.rows[0].id,null,r.rows[0]);
      await enqueueNotification(client,{customerId:actor.customer_id,template:'booking_received',eventType:'booking.requested',eventId:r.rows[0].id,payload:{booking_id:r.rows[0].id,booking_number:r.rows[0].booking_number},key:`booking:${r.rows[0].id}:received`});
      return r.rows[0];
    });
    return json(res,201,{booking});
  }

  if(method==='GET'&&path==='/api/admin/quotes'){
    requirePermission(actor,'booking.manage');
    const scoped=!actor.global_permissions.has('booking.read.all');
    if(scoped&&!actor.branch_ids.length) throw new HttpError(403,'Your staff account has no assigned branch scope.');
    const r=await db.query(`SELECT q.id,q.quote_number,q.status,q.current_revision,q.subtotal,q.fees,q.tax,q.total,q.currency,q.requested_fulfilment_mode,q.branch_id,
      c.display_name AS customer_name,c.email AS customer_email,s.name AS service_name,s.service_family
      FROM public.quotes q JOIN public.customers c ON c.id=q.customer_id JOIN public.services s ON s.id=q.service_id
      ${scoped?'WHERE q.branch_id=ANY($1::uuid[])':''} ORDER BY q.created_at DESC LIMIT 200`,scoped?[actor.branch_ids]:[]);
    return json(res,200,{quotes:r.rows});
  }
  if(method==='GET'&&path==='/api/admin/bookings'){
    requireStaff(actor);
    let scope='';
    let values=[];
    if(!actor.global_permissions.has('booking.read.all')){
      if(!actor.permissions.has('booking.read.branch')&&!actor.permissions.has('booking.read.all')) throw new HttpError(403,'You do not have permission to view bookings.');
      if(!actor.branch_ids.length) throw new HttpError(403,'Your staff account has no assigned branch scope.');
      scope='WHERE b.branch_id=ANY($1::uuid[])'; values=[actor.branch_ids];
    }
    const r=await db.query(`SELECT b.id,b.booking_number,b.status,b.fulfilment_mode,b.requested_start,b.requested_end,b.customer_id,b.service_id,b.branch_id,b.address_id,b.capacity_slot_id,b.estimated_total,b.currency,b.created_at,b.customer_notes,b.scope_snapshot,s.name AS service_name,s.service_family,c.display_name AS customer_name,c.phone,br.name AS branch_name,q.status AS quote_status,o.id AS service_order_id,o.order_number,o.status AS order_status,
      (SELECT count(*)::int FROM public.invoices i WHERE i.service_order_id=o.id) AS invoice_count,
      (SELECT COALESCE(sum(p.amount),0)::numeric(14,2) FROM public.payments p WHERE p.service_order_id=o.id AND p.status='succeeded') AS paid_total
      FROM public.bookings b JOIN public.services s ON s.id=b.service_id JOIN public.customers c ON c.id=b.customer_id
      LEFT JOIN public.branches br ON br.id=b.branch_id LEFT JOIN public.quotes q ON q.id=b.quote_id LEFT JOIN public.service_orders o ON o.booking_id=b.id
      ${scope} ORDER BY b.created_at DESC LIMIT 200`,values);
    return json(res,200,{bookings:r.rows});
  }
  const confirmBooking=routeMatch(path,/^\/api\/admin\/bookings\/([0-9a-f-]+)\/confirm$/i);
  if(method==='POST'&&confirmBooking){
    requirePermission(actor,'booking.manage');
    const slotId=body.capacity_slot_id||null;
    const result=await transaction(async client=>{
      await setActorContext(client,actor,'Staff confirmed customer booking');
      const bq=await client.query(`SELECT b.*,s.service_family,s.customer_segment,s.name AS service_name,q.status AS quote_status FROM public.bookings b JOIN public.services s ON s.id=b.service_id LEFT JOIN public.quotes q ON q.id=b.quote_id WHERE b.id=$1 FOR UPDATE OF b`,[confirmBooking[1]]);
      if(!bq.rowCount) throw new HttpError(404,'Booking not found.');
      const b=bq.rows[0];
      if(b.branch_id) ensureBranchAccess(actor,b.branch_id);
      if(!['requested','assessment','awaiting_approval','quote_issued'].includes(b.status)) throw new HttpError(409,'Booking is not in a confirmable state.');
      if(b.estimated_total===null) throw new HttpError(409,'An approved price or customer-approved quote is required before confirmation.');
      if(b.quote_id&&b.quote_status!=='approved') throw new HttpError(409,'The linked quotation has not been approved by the customer.');
      const selectedSlotId=slotId||b.capacity_slot_id;
      if(!selectedSlotId) throw new HttpError(409,'Assign an available capacity slot before confirming this booking.');
      const slot=await client.query(`SELECT id,service_id,branch_id,fulfilment_mode,starts_at,ends_at,capacity,reserved,status FROM public.service_capacity_slots WHERE id=$1 FOR UPDATE`,[selectedSlotId]);
      if(!slot.rowCount||slot.rows[0].service_id!==b.service_id||slot.rows[0].status!=='open'||slot.rows[0].reserved>=slot.rows[0].capacity||slot.rows[0].fulfilment_mode!==b.fulfilment_mode) throw new HttpError(409,'The selected capacity slot is unavailable for this booking.');
      if(b.branch_id&&slot.rows[0].branch_id!==b.branch_id) throw new HttpError(409,'Capacity slot belongs to a different branch.');
      ensureBranchAccess(actor,b.branch_id||slot.rows[0].branch_id);
      if(b.requested_start&&new Date(slot.rows[0].starts_at).getTime()!==new Date(b.requested_start).getTime()) throw new HttpError(409,'Capacity slot does not match the requested start time.');
      await client.query(`UPDATE public.bookings SET capacity_slot_id=$1,branch_id=COALESCE(branch_id,$2),status='confirmed',updated_at=now() WHERE id=$3`,
        [selectedSlotId,slot.rows[0].branch_id,b.id]);
      const orderNumber=`MGT-O-${Date.now().toString(36).toUpperCase()}-${randomBytes(3).toString('hex').toUpperCase()}`;
      const order=await client.query(`INSERT INTO public.service_orders(order_number,booking_id,customer_id,service_family,approved_total,currency)
        VALUES($1,$2,$3,$4,$5,$6) RETURNING *`,[orderNumber,b.id,b.customer_id,b.service_family,b.estimated_total,b.currency]);
      let typed;
      if(b.service_family==='laundry'){
        typed=(await client.query(`INSERT INTO public.laundry_jobs(service_order_id,intake_notes) VALUES($1,$2) RETURNING *`,[order.rows[0].id,b.customer_notes])).rows[0];
      }else{
        const requestedSegment=b.scope_snapshot?.customer_segment;
        if(b.customer_segment==='both'&&!['commercial','residential'].includes(requestedSegment)) throw new HttpError(409,'Specify whether this cleaning booking is residential or commercial before confirmation.');
        const segment=b.customer_segment==='commercial'?'commercial':b.customer_segment==='residential'?'residential':requestedSegment;
        typed=(await client.query(`INSERT INTO public.cleaning_jobs(service_order_id,customer_segment,property_type,site_name,scope_snapshot,access_requirements) VALUES($1,$2,$3,$4,$5::jsonb,$6::jsonb) RETURNING *`,
          [order.rows[0].id,segment,String(b.scope_snapshot.property_type||'').slice(0,100),String(b.scope_snapshot.site_name||'').slice(0,160),JSON.stringify(b.scope_snapshot||{}),JSON.stringify(b.scope_snapshot.access_requirements||{})])).rows[0];
        typed.first_occurrence=(await client.query(`INSERT INTO public.cleaning_occurrences(cleaning_job_id,occurrence_number,scheduled_start,scheduled_end,scope_snapshot) VALUES($1,1,$2,$3,$4::jsonb) RETURNING id,occurrence_number,status,scheduled_start,scheduled_end`,[typed.id,slot.rows[0].starts_at,slot.rows[0].ends_at,JSON.stringify(b.scope_snapshot||{})])).rows[0];
      }
      const legTypes=b.fulfilment_mode==='collection_delivery'?['collection','delivery']:b.fulfilment_mode==='branch_dropoff'?['branch_dropoff','branch_pickup']:['onsite_arrival','onsite_departure'];
      for(const legType of legTypes){
        await client.query(`INSERT INTO public.fulfilment_legs(service_order_id,leg_type,address_snapshot,branch_id) VALUES($1,$2,$3::jsonb,$4)`,
          [order.rows[0].id,legType,JSON.stringify(b.address_id?{address_id:b.address_id}:{}),b.branch_id||slot.rows[0].branch_id]);
      }
      await audit(client,actor,'booking.confirmed','booking',b.id,b,{order_id:order.rows[0].id,order_number:orderNumber},'',{branchId:b.branch_id||slot.rows[0].branch_id});
      await client.query(`INSERT INTO public.service_order_events(service_order_id,from_status,to_status,actor_type,actor_reference,reason,event_data) VALUES($1,NULL,'accepted','staff',$2,'Booking confirmed and service order created',$3::jsonb)`,[order.rows[0].id,actor.id,JSON.stringify({booking_id:b.id})]);
      await enqueueNotification(client,{customerId:b.customer_id,template:'booking_confirmed',eventType:'booking.confirmed',eventId:b.id,payload:{booking_id:b.id,booking_number:b.booking_number,order_id:order.rows[0].id,order_number:orderNumber},key:`booking:${b.id}:confirmed`});
      return {booking_id:b.id,order_number:orderNumber,service_order:order.rows[0],job:typed};
    });
    return json(res,201,result);
  }

  if (method === 'GET' && path === '/api/admin/services') {
    requirePermission(actor,'service.rollout.read');
    const r = await db.query(`SELECT s.id,s.code,s.name,s.description,s.service_family,s.customer_segment,s.fulfilment_modes,s.pricing_basis,s.implementation_status,s.readiness_status,
      s.public_visible,s.quote_request_enabled,s.bookable,s.paused,s.version,c.name AS category_name,s.public_content,s.public_price_visible,
      COALESCE(json_agg(json_build_object('id',rc.id,'code',rc.check_code,'label',rc.label,'required',rc.is_required,'status',rc.status,'notes',rc.notes,'evidence_reference',rc.evidence_reference)) FILTER (WHERE rc.id IS NOT NULL),'[]'::json) AS readiness_checks
      FROM public.services s JOIN public.service_categories c ON c.id=s.category_id
      LEFT JOIN public.service_readiness_checks rc ON rc.service_id=s.id
      GROUP BY s.id,c.name ORDER BY s.service_family,s.name`);
    return json(res,200,{services:r.rows});
  }
  const readinessRoute = routeMatch(path,/^\/api\/admin\/services\/([0-9a-f-]+)\/readiness$/i);
  if (method === 'PATCH' && readinessRoute) {
    requireGlobalPermission(actor,'service.readiness.manage');
    const id=readinessRoute[1], code=requiredString(body.check_code,'Check code',80), status=requiredString(body.status,'Status',20);
    if (!['pending','passed','failed','waived'].includes(status)) throw new HttpError(400,'Invalid readiness status.');
    if (status==='passed') requiredString(body.evidence_reference,'Evidence reference',500);
    const result = await transaction(async client => {
      await setActorContext(client,actor,String(body.reason||'Readiness check updated'));
      const old = await client.query(`SELECT id,service_id,check_code,status,notes,is_required FROM public.service_readiness_checks WHERE service_id=$1 AND check_code=$2 FOR UPDATE`,[id,code]);
      if (!old.rowCount) throw new HttpError(404,'Readiness check not found.');
      if (status==='waived' && old.rows[0].is_required && !String(body.notes||'').trim()) throw new HttpError(400,'A reason is required to waive a mandatory check.');
      const next = await client.query(`UPDATE public.service_readiness_checks SET status=$1,evidence_reference=$2,checked_by=$3,checked_at=now(),notes=$4
        WHERE id=$5 RETURNING *`,[status,body.evidence_reference || null,actor.staff_id,typeof body.notes==='string'?body.notes.slice(0,1000):'',old.rows[0].id]);
      await audit(client,actor,'service.readiness.updated','service',id,old.rows[0],next.rows[0],String(body.reason||'').slice(0,500));
      return next.rows[0];
    });
    return json(res,200,{readiness:result});
  }
  // Phase 5: administrator-managed public website copy and public price visibility for one service.
  // Publication state (visible/bookable/paused) is NOT changed here; it stays with the rollout workflow.
  const publicContentRoute = routeMatch(path,/^\/api\/admin\/services\/([0-9a-f-]+)\/public-content$/i);
  if (method === 'PATCH' && publicContentRoute) {
    requireGlobalPermission(actor,'service.catalogue.manage');
    const reason=requiredString(body.reason,'Reason',500);
    const content=publicContentValue(body.content ?? {},{strict:true,makeError:publicContentError});
    if(body.public_price_visible!==undefined&&typeof body.public_price_visible!=='boolean')throw new HttpError(400,'public_price_visible must be true or false.');
    const result=await transaction(async client=>{
      await setActorContext(client,actor,reason);
      const oldQ=await client.query(`SELECT id,code,public_content,public_price_visible FROM public.services WHERE id=$1 FOR UPDATE`,[publicContentRoute[1]]);
      if(!oldQ.rowCount) throw new HttpError(404,'Service not found.');
      const r=await client.query(`UPDATE public.services SET public_content=$1::jsonb,public_price_visible=COALESCE($2,public_price_visible),updated_at=now()
        WHERE id=$3 RETURNING id,code,public_content,public_price_visible`,[JSON.stringify(content),body.public_price_visible??null,oldQ.rows[0].id]);
      await audit(client,actor,'service.public_content.updated','service',oldQ.rows[0].id,oldQ.rows[0],r.rows[0],reason);
      return r.rows[0];
    });
    return json(res,200,{service:result});
  }
  const implementationRoute = routeMatch(path,/^\/api\/admin\/services\/([0-9a-f-]+)\/implementation$/i);
  if (method === 'PATCH' && implementationRoute) {
    requireGlobalPermission(actor,'service.catalogue.manage');
    const id=implementationRoute[1], status=requiredString(body.status,'Implementation status',20);
    const evidence=requiredString(body.evidence_reference,'Verification evidence',500);
    const reason=requiredString(body.reason,'Reason',500);
    if (!['planned','in_progress','implemented','verified'].includes(status)) throw new HttpError(400,'Unsupported implementation status.');
    if (status==='verified' && body.independent_verification !== true) throw new HttpError(409,'Verification must be explicitly attested after independent workflow tests.');
    const result=await transaction(async client=>{
      await setActorContext(client,actor,reason);
      const oldQ=await client.query(`SELECT * FROM public.services WHERE id=$1 FOR UPDATE`,[id]);
      if(!oldQ.rowCount) throw new HttpError(404,'Service not found.');
      const r=await client.query(`UPDATE public.services SET implementation_status=$1,version=version+1,updated_at=now() WHERE id=$2 RETURNING *`,[status,id]);
      await audit(client,actor,'service.implementation.updated','service',id,oldQ.rows[0],r.rows[0],`${reason}; evidence: ${evidence}`);
      return r.rows[0];
    });
    return json(res,200,{service:result});
  }

  if (method === 'GET' && path === '/api/admin/branches') {
    requireGlobalPermission(actor,'branch.manage');
    const r=await db.query(`SELECT id,code,name,address,timezone,is_active FROM public.branches ORDER BY name`);
    return json(res,200,{branches:r.rows});
  }
  if (method === 'POST' && path === '/api/admin/branches') {
    requireGlobalPermission(actor,'branch.manage');
    const code=requiredString(body.code,'Branch code',40).toUpperCase();
    const name=requiredString(body.name,'Branch name',160);
    const result=await transaction(async client=>{
      const r=await client.query(`INSERT INTO public.branches(code,name,address,timezone,is_active) VALUES($1,$2,$3::jsonb,$4,false) RETURNING *`,
        [code,name,JSON.stringify(body.address||{}),typeof body.timezone==='string'?body.timezone:'Africa/Nairobi']);
      await audit(client,actor,'branch.created','branch',r.rows[0].id,null,r.rows[0]);
      return r.rows[0];
    });
    return json(res,201,{branch:result});
  }
  const branchRoute = routeMatch(path,/^\/api\/admin\/branches\/([0-9a-f-]+)$/i);
  if (method === 'PATCH' && branchRoute) {
    requireGlobalPermission(actor,'branch.manage');
    const id=branchRoute[1], active=body.is_active===true;
    const result=await transaction(async client=>{
      const oldQ=await client.query(`SELECT * FROM public.branches WHERE id=$1 FOR UPDATE`,[id]);
      if(!oldQ.rowCount) throw new HttpError(404,'Branch not found.');
      const r=await client.query(`UPDATE public.branches SET is_active=$1,updated_at=now() WHERE id=$2 RETURNING *`,[active,id]);
      await audit(client,actor,'branch.status_changed','branch',id,oldQ.rows[0],r.rows[0],String(body.reason||'').slice(0,500));
      return r.rows[0];
    });
    return json(res,200,{branch:result});
  }
  const branchServiceRoute = routeMatch(path,/^\/api\/admin\/branches\/([0-9a-f-]+)\/services$/i);
  if (method === 'GET' && branchServiceRoute) {
    requireGlobalPermission(actor,'branch.manage');
    const r=await db.query(`SELECT s.id AS service_id,s.code,s.name,a.fulfilment_mode,a.is_enabled,a.capacity_per_slot
      FROM public.services s LEFT JOIN public.branch_service_availability a ON a.service_id=s.id AND a.branch_id=$1
      ORDER BY s.service_family,s.name,a.fulfilment_mode`,[branchServiceRoute[1]]);
    return json(res,200,{availability:r.rows});
  }
  if (method === 'PUT' && branchServiceRoute) {
    requireGlobalPermission(actor,'branch.manage');
    const branchId=branchServiceRoute[1],serviceId=requiredString(body.service_id,'Service',64),mode=requiredString(body.fulfilment_mode,'Fulfilment mode',40);
    if(!['collection_delivery','branch_dropoff','onsite'].includes(mode)) throw new HttpError(400,'Unsupported fulfilment mode.');
    const result=await transaction(async client=>{
      const r=await client.query(`INSERT INTO public.branch_service_availability(branch_id,service_id,fulfilment_mode,is_enabled,capacity_per_slot)
        VALUES($1,$2,$3,$4,$5) ON CONFLICT(branch_id,service_id,fulfilment_mode)
        DO UPDATE SET is_enabled=EXCLUDED.is_enabled,capacity_per_slot=EXCLUDED.capacity_per_slot,updated_at=now()
        RETURNING *`,[branchId,serviceId,mode,body.is_enabled===true,Number.isInteger(body.capacity_per_slot)?body.capacity_per_slot:null]);
      await audit(client,actor,'branch.service_availability.updated','service',serviceId,null,r.rows[0],String(body.reason||'').slice(0,500));
      return r.rows[0];
    });
    return json(res,200,{availability:result});
  }

  const rolloutRoute = routeMatch(path,/^\/api\/admin\/services\/([0-9a-f-]+)\/rollout$/i);
  if (method === 'PATCH' && rolloutRoute) {
    requireGlobalPermission(actor,'service.rollout.activate');
    const id=rolloutRoute[1], action=requiredString(body.action,'Action',20), reason=requiredString(body.reason,'Reason',500);
    if (!['publish','pause','reactivate','withdraw'].includes(action)) throw new HttpError(400,'Unsupported rollout action.');
    const result = await transaction(async client => {
      await setActorContext(client,actor,reason);
      const oldQ=await client.query(`SELECT * FROM public.services WHERE id=$1 FOR UPDATE`,[id]);
      if (!oldQ.rowCount) throw new HttpError(404,'Service not found.');
      const old=oldQ.rows[0];
      let next;
      if (action==='pause') {
        const r=await client.query(`UPDATE public.services SET paused=true,public_visible=false,bookable=false,quote_request_enabled=false,version=version+1,updated_at=now() WHERE id=$1 RETURNING *`,[id]); next=r.rows[0];
      } else if (action==='withdraw') {
        const r=await client.query(`UPDATE public.services SET paused=true,public_visible=false,bookable=false,quote_request_enabled=false,version=version+1,updated_at=now() WHERE id=$1 RETURNING *`,[id]); next=r.rows[0];
      } else if (action==='reactivate' || action==='publish') {
        if (old.implementation_status!=='verified' || old.readiness_status!=='ready') throw new HttpError(409,'Service cannot be published until implementation is verified and operational readiness is ready.');
        const checks=await client.query(`SELECT check_code,label FROM public.service_readiness_checks WHERE service_id=$1 AND is_required AND status<>'passed'`,[id]);
        if (checks.rowCount) throw new HttpError(409,'Required readiness checks are incomplete.', 'readiness_incomplete');
        const modes=await client.query(`SELECT EXISTS(SELECT 1 FROM public.branch_service_availability a JOIN public.branches b ON b.id=a.branch_id WHERE a.service_id=$1 AND a.is_enabled AND b.is_active) OR EXISTS(SELECT 1 FROM public.service_zone_availability z JOIN public.service_zones a ON a.id=z.zone_id WHERE z.service_id=$1 AND z.is_enabled AND a.is_active) AS covered`,[id]);
        if (!modes.rows[0].covered) throw new HttpError(409,'Configure an active branch or service zone before publishing.');
        const pricing=await client.query(`SELECT s.pricing_basis,
          EXISTS(SELECT 1 FROM public.price_rules r JOIN public.price_books b ON b.id=r.price_book_id WHERE r.service_id=s.id AND r.is_active AND b.status='active' AND b.effective_from<=now() AND (b.effective_until IS NULL OR b.effective_until>now())) AS has_price
          FROM public.services s WHERE s.id=$1`,[id]);
        const hasFixedPricing=pricing.rows[0].pricing_basis.some(x=>x!=='site_quote');
        if (body.bookable===true && (!hasFixedPricing || !pricing.rows[0].has_price)) throw new HttpError(409,'A currently effective approved price rule is required before enabling bookings.');
        if (body.bookable!==true && body.quote_request_enabled!==true) throw new HttpError(400,'Choose booking or quote-request availability before publishing.');
        const r=await client.query(`UPDATE public.services SET paused=false,public_visible=true,bookable=$2,quote_request_enabled=$3,version=version+1,updated_at=now() WHERE id=$1 RETURNING *`,
          [id,body.bookable===true,body.quote_request_enabled===true]); next=r.rows[0];
      }
      await audit(client,actor,`service.${action}`,'service',id,old,next,reason);
      return next;
    });
    return json(res,200,{service:result});
  }

  if (method === 'GET' && path === '/api/admin/pricing') {
    requireGlobalPermission(actor,'pricing.manage');
    const [books,rules]=await Promise.all([
      db.query(`SELECT id,code,name,currency,branch_id,customer_segment,effective_from,effective_until,status FROM public.price_books ORDER BY created_at DESC`),
      db.query(`SELECT r.id,r.price_book_id,r.service_id,r.pricing_basis,r.unit_label,r.unit_rate,r.minimum_quantity,r.minimum_charge,r.is_active,s.code AS service_code,s.name AS service_name,b.code AS book_code,b.status AS book_status FROM public.price_rules r JOIN public.services s ON s.id=r.service_id JOIN public.price_books b ON b.id=r.price_book_id ORDER BY s.name,r.created_at DESC`)
    ]);
    return json(res,200,{price_books:books.rows,price_rules:rules.rows});
  }
  if (method === 'POST' && path === '/api/admin/pricing/books') {
    requireGlobalPermission(actor,'pricing.manage');
    const code=requiredString(body.code,'Price book code',50).toUpperCase();
    const name=requiredString(body.name,'Price book name',160);
    const effectiveFrom=body.effective_from || new Date().toISOString();
    const result=await transaction(async client=>{
      const r=await client.query(`INSERT INTO public.price_books(code,name,currency,branch_id,customer_segment,effective_from,effective_until,status)
        VALUES($1,$2,'KES',$3,$4,$5,$6,'draft') RETURNING *`,[code,name,body.branch_id||null,body.customer_segment||'both',effectiveFrom,body.effective_until||null]);
      await audit(client,actor,'pricing.book.created','price_book',r.rows[0].id,null,r.rows[0]);
      return r.rows[0];
    });
    return json(res,201,{price_book:result});
  }
  if (method === 'POST' && path === '/api/admin/pricing/rules') {
    requireGlobalPermission(actor,'pricing.manage');
    const bookId=requiredString(body.price_book_id,'Price book',64), serviceId=requiredString(body.service_id,'Service',64);
    const basis=requiredString(body.pricing_basis,'Pricing basis',40), unit=requiredString(body.unit_label,'Unit label',60);
    const rate=body.unit_rate;
    if (basis!=='site_quote' && (typeof rate!=='string' && typeof rate!=='number' || !/^\d+(\.\d{1,2})?$/.test(String(rate)))) throw new HttpError(400,'Enter a valid non-negative rate with up to two decimal places.');
    const result=await transaction(async client=>{
      const service=await client.query(`SELECT pricing_basis FROM public.services WHERE id=$1`,[serviceId]);
      if(!service.rowCount||!service.rows[0].pricing_basis.includes(basis)) throw new HttpError(409,'Pricing basis is not defined for this service.');
      const book=await client.query(`SELECT id FROM public.price_books WHERE id=$1 AND status='draft'`,[bookId]);
      if(!book.rowCount) throw new HttpError(409,'Pricing rules can only be added to a draft price book.');
      const r=await client.query(`INSERT INTO public.price_rules(price_book_id,service_id,pricing_basis,unit_label,unit_rate,minimum_quantity,minimum_charge,is_active)
        VALUES($1,$2,$3,$4,$5,$6,$7,false) RETURNING *`,[bookId,serviceId,basis,unit,basis==='site_quote'?null:String(rate),body.minimum_quantity??null,body.minimum_charge??null]);
      await audit(client,actor,'pricing.rule.created','price_rule',r.rows[0].id,null,r.rows[0]);
      return r.rows[0];
    });
    return json(res,201,{price_rule:result});
  }
  const priceBookRoute=routeMatch(path,/^\/api\/admin\/pricing\/books\/([0-9a-f-]+)\/activate$/i);
  if(method==='POST'&&priceBookRoute){
    requireGlobalPermission(actor,'pricing.manage');
    const result=await transaction(async client=>{
      const oldQ=await client.query(`SELECT * FROM public.price_books WHERE id=$1 FOR UPDATE`,[priceBookRoute[1]]);
      if(!oldQ.rowCount) throw new HttpError(404,'Price book not found.');
      const rules=await client.query(`SELECT count(*)::int AS n FROM public.price_rules WHERE price_book_id=$1`,[priceBookRoute[1]]);
      if(!rules.rows[0].n) throw new HttpError(409,'A price book needs at least one pricing rule before activation.');
      await client.query(`UPDATE public.price_books SET status='retired' WHERE branch_id IS NOT DISTINCT FROM $1 AND customer_segment=$2 AND status='active' AND id<>$3`,[oldQ.rows[0].branch_id,oldQ.rows[0].customer_segment,oldQ.rows[0].id]);
      const r=await client.query(`UPDATE public.price_books SET status='active' WHERE id=$1 RETURNING *`,[priceBookRoute[1]]);
      await client.query(`UPDATE public.price_rules SET is_active=true WHERE price_book_id=$1`,[priceBookRoute[1]]);
      await audit(client,actor,'pricing.book.activated','price_book',r.rows[0].id,oldQ.rows[0],r.rows[0]);
      return r.rows[0];
    });
    return json(res,200,{price_book:result});
  }

  if(method==='GET'&&path==='/api/admin/capacity-slots'){
    requirePermission(actor,'booking.manage');
    const scoped=!actor.global_permissions.has('booking.read.all');
    if(scoped&&!actor.branch_ids.length) throw new HttpError(403,'Your staff account has no assigned branch scope.');
    const r=await db.query(`SELECT cs.id,cs.service_id,s.name AS service_name,cs.branch_id,b.name AS branch_name,cs.fulfilment_mode,cs.starts_at,cs.ends_at,cs.capacity,cs.reserved,cs.status
      FROM public.service_capacity_slots cs JOIN public.services s ON s.id=cs.service_id LEFT JOIN public.branches b ON b.id=cs.branch_id
      ${scoped?'WHERE cs.branch_id=ANY($1::uuid[])':''} ORDER BY cs.starts_at DESC LIMIT 300`,scoped?[actor.branch_ids]:[]);
    return json(res,200,{slots:r.rows});
  }
  if(method==='POST'&&path==='/api/admin/capacity-slots'){
    requirePermission(actor,'booking.manage');
    const serviceId=requiredString(body.service_id,'Service',64),mode=requiredString(body.fulfilment_mode,'Fulfilment mode',40);
    const starts=requiredString(body.starts_at,'Start time',50),ends=requiredString(body.ends_at,'End time',50);
    const capacity=Number(body.capacity);
    if(!Number.isInteger(capacity)||capacity<1||capacity>10000)throw new HttpError(400,'Capacity must be a positive whole number.');
    if(!Number.isFinite(Date.parse(starts))||!Number.isFinite(Date.parse(ends))||Date.parse(ends)<=Date.parse(starts)||Date.parse(starts)<=Date.now())throw new HttpError(400,'Provide a valid future time window.');
    const result=await transaction(async client=>{
      if(!actor.global_permissions.has('booking.read.all')) ensureBranchAccess(actor,body.branch_id);
      const service=await client.query(`SELECT fulfilment_modes FROM public.services WHERE id=$1`,[serviceId]);
      if(!service.rowCount||!service.rows[0].fulfilment_modes.includes(mode))throw new HttpError(409,'Fulfilment mode is not configured for this service.');
      if(!body.branch_id)throw new HttpError(400,'Capacity slots must be assigned to a branch.');
      const available=await client.query(`SELECT 1 FROM public.branch_service_availability a JOIN public.branches b ON b.id=a.branch_id
        WHERE a.branch_id=$1 AND a.service_id=$2 AND a.fulfilment_mode=$3 AND a.is_enabled AND b.is_active`,[body.branch_id,serviceId,mode]);
      if(!available.rowCount)throw new HttpError(409,'This branch does not offer the selected service and fulfilment method.');
      const r=await client.query(`INSERT INTO public.service_capacity_slots(branch_id,service_id,fulfilment_mode,starts_at,ends_at,capacity)
        VALUES($1,$2,$3,$4,$5,$6) RETURNING *`,[body.branch_id||null,serviceId,mode,starts,ends,capacity]);
      await audit(client,actor,'capacity_slot.created','service_capacity_slot',r.rows[0].id,null,r.rows[0]);
      return r.rows[0];
    });
    return json(res,201,{slot:result});
  }

  if(method==='GET'&&path==='/api/admin/zones'){
    requireGlobalPermission(actor,'zone.manage');
    const r=await db.query(`SELECT id,code,name,description,coverage,is_active FROM public.service_zones ORDER BY name`);
    return json(res,200,{zones:r.rows});
  }
  if(method==='POST'&&path==='/api/admin/zones'){
    requireGlobalPermission(actor,'zone.manage');
    const code=requiredString(body.code,'Zone code',40).toUpperCase(),name=requiredString(body.name,'Zone name',120);
    const r=await transaction(async client=>{
      const z=await client.query(`INSERT INTO public.service_zones(code,name,description,coverage,is_active) VALUES($1,$2,$3,$4::jsonb,false) RETURNING *`,
        [code,name,typeof body.description==='string'?body.description.slice(0,500):'',JSON.stringify(body.coverage||{})]);
      await audit(client,actor,'zone.created','service_zone',z.rows[0].id,null,z.rows[0]);
      return z.rows[0];
    });
    return json(res,201,{zone:r});
  }
  const zoneRoute=routeMatch(path,/^\/api\/admin\/zones\/([0-9a-f-]+)$/i);
  if(method==='PATCH'&&zoneRoute){
    requireGlobalPermission(actor,'zone.manage');
    const r=await transaction(async client=>{
      const old=await client.query(`SELECT * FROM public.service_zones WHERE id=$1 FOR UPDATE`,[zoneRoute[1]]);
      if(!old.rowCount)throw new HttpError(404,'Service zone not found.');
      const next=await client.query(`UPDATE public.service_zones SET is_active=$1,updated_at=now() WHERE id=$2 RETURNING *`,[body.is_active===true,zoneRoute[1]]);
      await audit(client,actor,'zone.status_changed','service_zone',zoneRoute[1],old.rows[0],next.rows[0],String(body.reason||'').slice(0,500));
      return next.rows[0];
    });
    return json(res,200,{zone:r});
  }
  const zoneServiceRoute=routeMatch(path,/^\/api\/admin\/zones\/([0-9a-f-]+)\/services$/i);
  if(method==='GET'&&zoneServiceRoute){
    requireGlobalPermission(actor,'zone.manage');
    const r=await db.query(`SELECT s.id AS service_id,s.code,s.name,a.fulfilment_mode,a.is_enabled
      FROM public.services s LEFT JOIN public.service_zone_availability a ON a.service_id=s.id AND a.zone_id=$1
      ORDER BY s.service_family,s.name,a.fulfilment_mode`,[zoneServiceRoute[1]]);
    return json(res,200,{availability:r.rows});
  }
  if(method==='PUT'&&zoneServiceRoute){
    requireGlobalPermission(actor,'zone.manage');
    const serviceId=requiredString(body.service_id,'Service',64),mode=requiredString(body.fulfilment_mode,'Fulfilment mode',40);
    if(!['collection_delivery','branch_dropoff','onsite'].includes(mode))throw new HttpError(400,'Unsupported fulfilment mode.');
    const r=await transaction(async client=>{
      const result=await client.query(`INSERT INTO public.service_zone_availability(zone_id,service_id,fulfilment_mode,is_enabled,fee_rule)
        VALUES($1,$2,$3,$4,$5::jsonb) ON CONFLICT(zone_id,service_id,fulfilment_mode)
        DO UPDATE SET is_enabled=EXCLUDED.is_enabled,fee_rule=EXCLUDED.fee_rule,updated_at=now() RETURNING *`,
        [zoneServiceRoute[1],serviceId,mode,body.is_enabled===true,JSON.stringify(body.fee_rule||{})]);
      await audit(client,actor,'zone.service_availability.updated','service',serviceId,null,result.rows[0],String(body.reason||'').slice(0,500));
      return result.rows[0];
    });
    return json(res,200,{availability:r});
  }

  if (method === 'GET' && path === '/api/admin/overview') {
    requirePermission(actor,'reports.read');
    if(!actor.global_permissions.has('reports.read')) throw new HttpError(403,'Global reporting permission is required for this overview.');
    const r=await db.query(`SELECT
      (SELECT count(*) FROM public.services)::int AS service_count,
      (SELECT count(*) FROM public.services WHERE public_visible AND NOT paused)::int AS public_services,
      (SELECT count(*) FROM public.bookings WHERE status NOT IN ('closed','cancelled','declined'))::int AS open_bookings,
      (SELECT count(*) FROM public.laundry_jobs WHERE status NOT IN ('closed','released'))::int AS laundry_in_progress,
      (SELECT count(*) FROM public.cleaning_jobs WHERE status NOT IN ('closed','completed'))::int AS cleaning_in_progress,
      (SELECT count(*) FROM public.fulfilment_legs WHERE status NOT IN ('completed','cancelled'))::int AS open_fulfilment`);
    return json(res,200,{overview:r.rows[0]});
  }

  if (method === 'GET' && path === '/api/ops/dashboard') {
    requireStaff(actor);
    const permitted = ['reports.read','finance.read','booking.read.all','booking.read.branch','laundry.manage','cleaning.manage','fulfilment.manage'].some(code=>actor.permissions.has(code));
    if(!permitted) throw new HttpError(403,'You do not have permission to view operational metrics.');
    const scoped=!(actor.global_permissions.has('booking.read.all')||actor.global_permissions.has('reports.read')||actor.global_permissions.has('finance.read'));
    if(scoped&&!actor.branch_ids.length) throw new HttpError(403,'Your staff account has no assigned branch scope.');
    const driverOnly=actor.roles.includes('DRIVER')&&!actor.permissions.has('staff.manage');
    const laundryAssignedOnly=actor.roles.includes('LAUNDRY_OPERATOR')&&!actor.permissions.has('staff.manage')&&!actor.roles.includes('LAUNDRY_SUPERVISOR');
    const cleaningAssignedOnly=actor.roles.includes('CLEANING_STAFF')&&!actor.permissions.has('staff.manage')&&!actor.roles.includes('CLEANING_SUPERVISOR');
    if((driverOnly||laundryAssignedOnly||cleaningAssignedOnly)&&!actor.staff_id)throw new HttpError(403,'Your staff profile is not linked to this account.');
    const values=scoped?[actor.branch_ids]:[];
    const bookingScope=scoped?'WHERE b.branch_id=ANY($1::uuid[])':'';
    const assignmentRef=()=>{values.push(actor.staff_id);return `$${values.length}`;};
    const driverRef=driverOnly?assignmentRef():null;
    const laundryRef=laundryAssignedOnly?assignmentRef():null;
    const cleaningRef=cleaningAssignedOnly?assignmentRef():null;
    const fulfilmentConditions=[];if(scoped)fulfilmentConditions.push('f.branch_id=ANY($1::uuid[])');if(driverOnly)fulfilmentConditions.push(`f.assigned_staff_id=${driverRef}`);
    const fulfilmentScope=fulfilmentConditions.length?`WHERE ${fulfilmentConditions.join(' AND ')}`:'';
    const assignmentCondition=ref=>`EXISTS (SELECT 1 FROM public.service_assignments a WHERE a.service_order_id=o.id AND a.status IN ('assigned','accepted') AND (a.staff_id=${ref} OR a.team_id IN (SELECT tm.team_id FROM public.team_members tm WHERE tm.staff_id=${ref} AND tm.active_from<=current_date AND (tm.active_until IS NULL OR tm.active_until>=current_date))))`;
    const laundryAssignmentScope=laundryRef?`WHERE ${assignmentCondition(laundryRef)}`:'';
    const cleaningAssignmentScope=cleaningRef?`WHERE ${assignmentCondition(cleaningRef)}`:'';
    const supportScope=scoped?'WHERE COALESCE(sb.branch_id,ob.branch_id)=ANY($1::uuid[])':'';
    const r=await db.query(`
      WITH scoped_bookings AS (
        SELECT b.* FROM public.bookings b ${bookingScope}
      ), scoped_orders AS (
        SELECT o.*,b.branch_id,b.booking_number FROM public.service_orders o
        JOIN scoped_bookings b ON b.id=o.booking_id
      ), scoped_laundry_orders AS (
        SELECT o.* FROM scoped_orders o JOIN public.laundry_jobs j ON j.service_order_id=o.id ${laundryAssignmentScope}
      ), scoped_cleaning_orders AS (
        SELECT o.* FROM scoped_orders o JOIN public.cleaning_jobs j ON j.service_order_id=o.id ${cleaningAssignmentScope}
      ), scoped_fulfilment AS (
        SELECT f.* FROM public.fulfilment_legs f ${fulfilmentScope}
      )
      SELECT
        (SELECT count(*)::int FROM scoped_bookings WHERE created_at >= (date_trunc('day',now() AT TIME ZONE 'Africa/Nairobi') AT TIME ZONE 'Africa/Nairobi')) AS bookings_today,
        (SELECT count(*)::int FROM scoped_bookings WHERE status IN ('requested','assessment')) AS new_requests,
        (SELECT count(*)::int FROM scoped_bookings WHERE status IN ('awaiting_approval','quote_issued')) AS awaiting_confirmation,
        (SELECT count(*)::int FROM scoped_bookings WHERE status='confirmed') AS confirmed_bookings,
        (SELECT count(*)::int FROM scoped_orders WHERE status NOT IN ('completed','cancelled')) AS active_orders,
        (SELECT count(*)::int FROM public.laundry_jobs j JOIN scoped_laundry_orders o ON o.id=j.service_order_id WHERE j.status NOT IN ('released','closed')) AS laundry_in_progress,
        (SELECT count(*)::int FROM public.cleaning_jobs j JOIN scoped_cleaning_orders o ON o.id=j.service_order_id WHERE j.status IN ('scheduled','assigned','in_progress','quality_check','rework','on_hold')) AS cleaning_in_progress,
        (SELECT count(*)::int FROM public.laundry_jobs j JOIN scoped_laundry_orders o ON o.id=j.service_order_id WHERE j.status='quality_check') AS laundry_quality_control,
        (SELECT count(*)::int FROM public.cleaning_jobs j JOIN scoped_cleaning_orders o ON o.id=j.service_order_id WHERE j.status='quality_check') AS cleaning_quality_control,
        (SELECT count(*)::int FROM public.laundry_jobs j JOIN scoped_laundry_orders o ON o.id=j.service_order_id WHERE j.status='rework') AS laundry_rework_jobs,
        (SELECT count(*)::int FROM public.cleaning_jobs j JOIN scoped_cleaning_orders o ON o.id=j.service_order_id WHERE j.status='rework') AS cleaning_rework_jobs,
        (SELECT count(*)::int FROM public.laundry_jobs j JOIN scoped_laundry_orders o ON o.id=j.service_order_id WHERE j.status='ready') AS ready_for_release,
        (SELECT count(*)::int FROM scoped_fulfilment WHERE leg_type='collection' AND status NOT IN ('completed','cancelled','failed')) AS pending_collections,
        (SELECT count(*)::int FROM scoped_fulfilment WHERE leg_type='delivery' AND status NOT IN ('completed','cancelled','failed')) AS pending_deliveries,
        (SELECT count(*)::int FROM scoped_fulfilment WHERE scheduled_start < now() AND status NOT IN ('completed','cancelled','failed')) AS overdue_fulfilment,
        (SELECT count(*)::int FROM scoped_fulfilment WHERE status='failed') AS failed_fulfilment,
        (SELECT count(*)::int FROM scoped_orders o WHERE o.status NOT IN ('completed','cancelled') AND NOT EXISTS (SELECT 1 FROM public.service_assignments a WHERE a.service_order_id=o.id AND a.status IN ('assigned','accepted'))) AS unassigned_orders,
        (SELECT count(*)::int FROM public.support_tickets t LEFT JOIN public.bookings sb ON sb.id=t.booking_id LEFT JOIN public.service_orders so ON so.id=t.service_order_id LEFT JOIN public.bookings ob ON ob.id=so.booking_id ${supportScope} ${supportScope?'AND':'WHERE'} t.status NOT IN ('resolved','closed')) AS open_support_requests,
        (SELECT count(*)::int FROM scoped_orders WHERE updated_at < now()-interval '24 hours' AND status NOT IN ('completed','cancelled')) AS stale_orders
    `,values);
    const metrics={...r.rows[0]};
    if(!actor.permissions.has('booking.read.all')&&!actor.permissions.has('booking.read.branch')) for(const k of ['bookings_today','new_requests','awaiting_confirmation','confirmed_bookings']) delete metrics[k];
    if(!actor.permissions.has('laundry.manage')) for(const k of ['laundry_in_progress','ready_for_release']) delete metrics[k];
    if(!actor.permissions.has('cleaning.manage')) delete metrics.cleaning_in_progress;
    if(!actor.permissions.has('fulfilment.manage')) for(const k of ['pending_collections','pending_deliveries','overdue_fulfilment']) delete metrics[k];
    if(!actor.permissions.has('staff.manage')) delete metrics.unassigned_orders;
    if(!actor.permissions.has('customer.support')) delete metrics.open_support_requests;
    if(!actor.permissions.has('reports.read')) delete metrics.stale_orders;
    if(actor.permissions.has('laundry.manage')||actor.permissions.has('cleaning.manage')) { metrics.awaiting_quality_control=(actor.permissions.has('laundry.manage')?Number(metrics.laundry_quality_control||0):0)+(actor.permissions.has('cleaning.manage')?Number(metrics.cleaning_quality_control||0):0); metrics.rework_jobs=(actor.permissions.has('laundry.manage')?Number(metrics.laundry_rework_jobs||0):0)+(actor.permissions.has('cleaning.manage')?Number(metrics.cleaning_rework_jobs||0):0); }
    delete metrics.laundry_quality_control; delete metrics.cleaning_quality_control; delete metrics.laundry_rework_jobs; delete metrics.cleaning_rework_jobs;
    if((driverOnly||laundryAssignedOnly||cleaningAssignedOnly)||(!actor.permissions.has('booking.read.all')&&!actor.permissions.has('booking.read.branch')&&!actor.permissions.has('laundry.manage')&&!actor.permissions.has('cleaning.manage'))) delete metrics.active_orders;
    if(!actor.permissions.has('fulfilment.manage')) delete metrics.failed_fulfilment;
    return json(res,200,{metrics,scope:scoped?'assigned_branches':'business_wide',as_of:new Date().toISOString()});
  }

  if (method === 'GET' && path === '/api/ops/my-assignments') {
    requireStaff(actor);
    if(!actor.staff_id)throw new HttpError(403,'Your staff profile is not linked to this account.');
    const branchScoped=!actor.global_permissions.has('booking.read.all');
    if(branchScoped&&!actor.branch_ids.length)throw new HttpError(403,'Your staff account has no assigned branch scope.');
    const values=[actor.staff_id];
    const branchClause=branchScoped?'AND b.branch_id=ANY($2::uuid[])':'';
    if(branchScoped)values.push(actor.branch_ids);
    const [assignments,fulfilment]=await Promise.all([
      db.query(`SELECT a.id,a.assignment_type,a.status,a.assigned_at,o.id AS service_order_id,o.order_number,o.status AS order_status,COALESCE(lj.status,cj.status) AS job_status,(o.status IN ('ready','completed') OR COALESCE(lj.status,cj.status) IN ('released','completed','closed')) AS work_complete,b.booking_number,b.branch_id,br.name AS branch_name,s.name AS service_name,s.service_family,c.display_name AS customer_name FROM public.service_assignments a JOIN public.service_orders o ON o.id=a.service_order_id LEFT JOIN public.laundry_jobs lj ON lj.service_order_id=o.id LEFT JOIN public.cleaning_jobs cj ON cj.service_order_id=o.id JOIN public.bookings b ON b.id=o.booking_id JOIN public.services s ON s.id=b.service_id JOIN public.customers c ON c.id=b.customer_id LEFT JOIN public.branches br ON br.id=b.branch_id WHERE (a.staff_id=$1 OR a.team_id IN (SELECT tm.team_id FROM public.team_members tm WHERE tm.staff_id=$1 AND tm.active_from<=current_date AND (tm.active_until IS NULL OR tm.active_until>=current_date))) ${branchClause} ORDER BY a.assigned_at DESC LIMIT 100`,values),
      db.query(`SELECT f.id,f.leg_type,f.status,f.scheduled_start,f.scheduled_end,f.address_snapshot,f.exception_code,f.exception_notes,o.id AS order_id,o.status AS order_status,o.order_number,b.booking_number,b.branch_id,c.display_name AS customer_name,s.name AS service_name FROM public.fulfilment_legs f JOIN public.service_orders o ON o.id=f.service_order_id JOIN public.bookings b ON b.id=o.booking_id JOIN public.customers c ON c.id=b.customer_id JOIN public.services s ON s.id=b.service_id WHERE f.assigned_staff_id=$1 ${branchClause} ORDER BY f.scheduled_start NULLS LAST LIMIT 100`,values)
    ]);
    return json(res,200,{assignments:assignments.rows,fulfilment:fulfilment.rows});
  }

  if (method === 'GET' && path === '/api/ops/workforce') {
    requirePermission(actor,'staff.manage');
    const scoped=!actor.global_permissions.has('staff.manage');
    if(scoped&&!actor.branch_ids.length) throw new HttpError(403,'Your staff account has no assigned branch scope.');
    const values=scoped?[actor.branch_ids]:[];
    const filter=scoped?'WHERE sp.branch_id=ANY($1::uuid[])':'';
    const assignmentFilter=scoped?'WHERE b.branch_id=ANY($1::uuid[])':'';
    const [staff,teams,assignments]=await Promise.all([
      db.query(`SELECT sp.id,sp.display_name,sp.email,sp.phone,sp.status,sp.skills,sp.branch_id,br.name AS branch_name FROM public.staff_profiles sp LEFT JOIN public.branches br ON br.id=sp.branch_id ${filter} ORDER BY sp.display_name LIMIT 250`,values),
      db.query(`SELECT t.id,t.code,t.name,t.team_type,t.branch_id,t.is_active,br.name AS branch_name,count(tm.staff_id) FILTER (WHERE tm.active_from<=current_date AND (tm.active_until IS NULL OR tm.active_until>=current_date))::int AS active_members FROM public.teams t LEFT JOIN public.branches br ON br.id=t.branch_id LEFT JOIN public.team_members tm ON tm.team_id=t.id ${scoped?'WHERE t.branch_id=ANY($1::uuid[])':''} GROUP BY t.id,br.name ORDER BY t.name LIMIT 150`,values),
      db.query(`SELECT a.id,a.assignment_type,a.status,a.assigned_at,a.staff_id,a.team_id,o.id AS service_order_id,o.order_number,o.status AS order_status,COALESCE(lj.status,cj.status) AS job_status,(o.status IN ('ready','completed') OR COALESCE(lj.status,cj.status) IN ('released','completed','closed')) AS work_complete,b.booking_number,b.branch_id,sp.display_name AS staff_name,t.name AS team_name,s.name AS service_name FROM public.service_assignments a JOIN public.service_orders o ON o.id=a.service_order_id LEFT JOIN public.laundry_jobs lj ON lj.service_order_id=o.id LEFT JOIN public.cleaning_jobs cj ON cj.service_order_id=o.id JOIN public.bookings b ON b.id=o.booking_id JOIN public.services s ON s.id=b.service_id LEFT JOIN public.staff_profiles sp ON sp.id=a.staff_id LEFT JOIN public.teams t ON t.id=a.team_id ${assignmentFilter} ORDER BY a.assigned_at DESC LIMIT 250`,values)
    ]);
    return json(res,200,{staff:staff.rows,teams:teams.rows,assignments:assignments.rows});
  }

  if (method === 'POST' && path === '/api/admin/reports/export-audit') {
    requirePermission(actor,'reports.read');
    if(body.includes_finance===true) requirePermission(actor,'finance.read');
    const from=requiredString(body.from,'Report start date',10),to=requiredString(body.to,'Report end date',10);
    const validDate=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(Date.parse(value))&&new Date(`${value}T00:00:00.000Z`).toISOString().slice(0,10)===value;
    if(!validDate(from)||!validDate(to)||from>to||(Date.parse(to)-Date.parse(from))/86400000>366) throw new HttpError(400,'Report export date range is invalid.');
    const result=await transaction(async client=>{
      await audit(client,actor,'report.exported','management_report',null,null,{from,to,timezone:'Africa/Nairobi',format:body.format==='csv'?'csv':'print',includes_finance:body.includes_finance===true});
      return {recorded:true};
    });
    return json(res,200,result);
  }

  if (method === 'GET' && path === '/api/admin/reports') {
    requirePermission(actor,'reports.read');
    const todayNairobi=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Nairobi',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    const from=url.searchParams.get('from')||new Date(Date.parse(`${todayNairobi}T00:00:00.000Z`)-29*86400000).toISOString().slice(0,10);
    const to=url.searchParams.get('to')||todayNairobi;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)||Number.isNaN(Date.parse(from))||Number.isNaN(Date.parse(to))||new Date(`${from}T00:00:00.000Z`).toISOString().slice(0,10)!==from||new Date(`${to}T00:00:00.000Z`).toISOString().slice(0,10)!==to||from>to) throw new HttpError(400,'Report dates must be valid ISO calendar dates with from no later than to.');
    if((Date.parse(to)-Date.parse(from))/86400000>366) throw new HttpError(400,'Report date range cannot exceed 366 days.');
    const globalReports=actor.global_permissions.has('reports.read');
    if(!globalReports&&!actor.branch_ids.length) throw new HttpError(403,'Your reports account has no assigned branch scope.');
    let branchIds=globalReports?null:actor.branch_ids;
    const requestedBranch=url.searchParams.get('branch_id');
    if(requestedBranch){if(!globalReports&&!actor.branch_ids.includes(requestedBranch))throw new HttpError(403,'Requested branch is outside your reporting scope.');branchIds=[requestedBranch];}
    const args=[from,to];
    const branchClause=branchIds?'AND b.branch_id=ANY($3::uuid[])':'';
    if(branchIds)args.push(branchIds);
    const [bookingDaily,bookingStatus,serviceMix,branchMix,quoteFunnel,processing,dispatch,staffProductivity,rework]=await Promise.all([
      db.query(`SELECT (b.created_at AT TIME ZONE 'Africa/Nairobi')::date::text AS day,count(*)::int AS bookings FROM public.bookings b WHERE b.created_at >= $1::date::timestamp AT TIME ZONE 'Africa/Nairobi' AND b.created_at < ($2::date+1)::timestamp AT TIME ZONE 'Africa/Nairobi' ${branchClause} GROUP BY 1 ORDER BY 1`,args),
      db.query(`SELECT b.status,count(*)::int AS count FROM public.bookings b WHERE b.created_at >= $1::date::timestamp AT TIME ZONE 'Africa/Nairobi' AND b.created_at < ($2::date+1)::timestamp AT TIME ZONE 'Africa/Nairobi' ${branchClause} GROUP BY b.status ORDER BY count DESC`,args),
      db.query(`SELECT s.service_family,s.name AS service_name,count(*)::int AS bookings FROM public.bookings b JOIN public.services s ON s.id=b.service_id WHERE b.created_at >= $1::date::timestamp AT TIME ZONE 'Africa/Nairobi' AND b.created_at < ($2::date+1)::timestamp AT TIME ZONE 'Africa/Nairobi' ${branchClause} GROUP BY s.service_family,s.name ORDER BY bookings DESC`,args),
      db.query(`SELECT br.id AS branch_id,br.name AS branch_name,count(*)::int AS bookings FROM public.bookings b JOIN public.branches br ON br.id=b.branch_id WHERE b.created_at >= $1::date::timestamp AT TIME ZONE 'Africa/Nairobi' AND b.created_at < ($2::date+1)::timestamp AT TIME ZONE 'Africa/Nairobi' ${branchClause} GROUP BY br.id,br.name ORDER BY bookings DESC`,args),
      db.query(`SELECT q.status,count(*)::int AS quotes,count(*) FILTER (WHERE EXISTS(SELECT 1 FROM public.bookings bq WHERE bq.quote_id=q.id))::int AS converted FROM public.quotes q WHERE q.created_at >= $1::date::timestamp AT TIME ZONE 'Africa/Nairobi' AND q.created_at < ($2::date+1)::timestamp AT TIME ZONE 'Africa/Nairobi' ${branchIds?'AND q.branch_id=ANY($3::uuid[])':''} GROUP BY q.status ORDER BY quotes DESC`,args),
      db.query(`SELECT o.service_family,o.status,count(*)::int AS jobs FROM public.service_orders o JOIN public.bookings b ON b.id=o.booking_id WHERE o.created_at >= $1::date::timestamp AT TIME ZONE 'Africa/Nairobi' AND o.created_at < ($2::date+1)::timestamp AT TIME ZONE 'Africa/Nairobi' ${branchClause} GROUP BY o.service_family,o.status ORDER BY o.service_family,o.status`,args),
      db.query(`SELECT f.leg_type,f.status,count(*)::int AS legs FROM public.fulfilment_legs f JOIN public.service_orders o ON o.id=f.service_order_id JOIN public.bookings b ON b.id=o.booking_id WHERE f.created_at >= $1::date::timestamp AT TIME ZONE 'Africa/Nairobi' AND f.created_at < ($2::date+1)::timestamp AT TIME ZONE 'Africa/Nairobi' ${branchClause} GROUP BY f.leg_type,f.status ORDER BY f.leg_type,f.status`,args),
      db.query(`SELECT COALESCE(sp.display_name,t.name,'Unassigned') AS resource_name,a.assignment_type,a.status,count(*)::int AS assignments FROM public.service_assignments a JOIN public.service_orders o ON o.id=a.service_order_id JOIN public.bookings b ON b.id=o.booking_id LEFT JOIN public.staff_profiles sp ON sp.id=a.staff_id LEFT JOIN public.teams t ON t.id=a.team_id WHERE a.assigned_at >= $1::date::timestamp AT TIME ZONE 'Africa/Nairobi' AND a.assigned_at < ($2::date+1)::timestamp AT TIME ZONE 'Africa/Nairobi' ${branchClause} GROUP BY COALESCE(sp.display_name,t.name,'Unassigned'),a.assignment_type,a.status ORDER BY assignments DESC`,args),
      db.query(`SELECT o.service_family,r.status,count(*)::int AS tasks FROM public.rework_tasks r JOIN public.service_orders o ON o.id=r.service_order_id JOIN public.bookings b ON b.id=o.booking_id WHERE r.created_at >= $1::date::timestamp AT TIME ZONE 'Africa/Nairobi' AND r.created_at < ($2::date+1)::timestamp AT TIME ZONE 'Africa/Nairobi' ${branchClause} GROUP BY o.service_family,r.status ORDER BY o.service_family,r.status`,args)
    ]);
    let finance=null;
    if(actor.permissions.has('finance.read')){
      const financeGlobal=actor.global_permissions.has('finance.read');
      if(financeGlobal||actor.branch_ids.length){
        const financeArgs=[from,to];const financeBranches=requestedBranch?[requestedBranch]:(branchIds||(financeGlobal?null:actor.branch_ids));
        if(requestedBranch&&!financeGlobal&&!actor.branch_ids.includes(requestedBranch))throw new HttpError(403,'Requested branch is outside your finance scope.');
        const financeClause=financeBranches?'AND b.branch_id=ANY($3::uuid[])':'';if(financeBranches)financeArgs.push(financeBranches);
        const [collections,collectionsDaily,collectionsByService,collectionsByBranch,receivables,refunds]=await Promise.all([
          db.query(`SELECT p.currency,sum(p.amount)::numeric(14,2) AS collected FROM public.payments p JOIN public.service_orders o ON o.id=p.service_order_id JOIN public.bookings b ON b.id=o.booking_id WHERE p.status='succeeded' AND p.received_at >= $1::date::timestamp AT TIME ZONE 'Africa/Nairobi' AND p.received_at < ($2::date+1)::timestamp AT TIME ZONE 'Africa/Nairobi' ${financeClause} GROUP BY p.currency ORDER BY p.currency`,financeArgs),
          db.query(`SELECT (p.received_at AT TIME ZONE 'Africa/Nairobi')::date::text AS day,p.currency,sum(p.amount)::numeric(14,2) AS collected FROM public.payments p JOIN public.service_orders o ON o.id=p.service_order_id JOIN public.bookings b ON b.id=o.booking_id WHERE p.status='succeeded' AND p.received_at >= $1::date::timestamp AT TIME ZONE 'Africa/Nairobi' AND p.received_at < ($2::date+1)::timestamp AT TIME ZONE 'Africa/Nairobi' ${financeClause} GROUP BY 1,p.currency ORDER BY 1,p.currency`,financeArgs),
          db.query(`SELECT s.name AS service_name,p.currency,sum(p.amount)::numeric(14,2) AS collected FROM public.payments p JOIN public.service_orders o ON o.id=p.service_order_id JOIN public.bookings b ON b.id=o.booking_id JOIN public.services s ON s.id=b.service_id WHERE p.status='succeeded' AND p.received_at >= $1::date::timestamp AT TIME ZONE 'Africa/Nairobi' AND p.received_at < ($2::date+1)::timestamp AT TIME ZONE 'Africa/Nairobi' ${financeClause} GROUP BY s.name,p.currency ORDER BY collected DESC`,financeArgs),
          db.query(`SELECT br.name AS branch_name,p.currency,sum(p.amount)::numeric(14,2) AS collected FROM public.payments p JOIN public.service_orders o ON o.id=p.service_order_id JOIN public.bookings b ON b.id=o.booking_id LEFT JOIN public.branches br ON br.id=b.branch_id WHERE p.status='succeeded' AND p.received_at >= $1::date::timestamp AT TIME ZONE 'Africa/Nairobi' AND p.received_at < ($2::date+1)::timestamp AT TIME ZONE 'Africa/Nairobi' ${financeClause} GROUP BY br.name,p.currency ORDER BY collected DESC`,financeArgs),
          db.query(`SELECT i.currency,sum(i.total)::numeric(14,2) AS invoiced,sum(GREATEST(i.total-COALESCE((SELECT sum(p.amount) FROM public.payments p WHERE p.invoice_id=i.id AND p.status='succeeded'),0),0))::numeric(14,2) AS outstanding,count(*)::int AS invoices FROM public.invoices i JOIN public.service_orders o ON o.id=i.service_order_id JOIN public.bookings b ON b.id=o.booking_id WHERE i.status<>'void' AND i.issued_at >= $1::date::timestamp AT TIME ZONE 'Africa/Nairobi' AND i.issued_at < ($2::date+1)::timestamp AT TIME ZONE 'Africa/Nairobi' ${financeClause} GROUP BY i.currency ORDER BY i.currency`,financeArgs),
          db.query(`SELECT r.status,count(*)::int AS count,sum(r.amount)::numeric(14,2) AS amount,p.currency FROM public.refunds r JOIN public.payments p ON p.id=r.payment_id JOIN public.service_orders o ON o.id=p.service_order_id JOIN public.bookings b ON b.id=o.booking_id WHERE r.created_at >= $1::date::timestamp AT TIME ZONE 'Africa/Nairobi' AND r.created_at < ($2::date+1)::timestamp AT TIME ZONE 'Africa/Nairobi' ${financeClause} GROUP BY r.status,p.currency ORDER BY p.currency,r.status`,financeArgs)
        ]);
        finance={collections:collections.rows,daily:collectionsDaily.rows,by_service:collectionsByService.rows,by_branch:collectionsByBranch.rows,receivables:receivables.rows,refunds:refunds.rows};
      }
    }
    return json(res,200,{period:{from,to,timezone:'Africa/Nairobi'},bookings:{daily:bookingDaily.rows,status:bookingStatus.rows,services:serviceMix.rows,branches:branchMix.rows,quotes:quoteFunnel.rows},operations:{processing:processing.rows,dispatch:dispatch.rows,staff_productivity:staffProductivity.rows,rework:rework.rows},finance});
  }

  if (method === 'GET' && path === '/api/ops/queue') {
    requireStaff(actor);
    const allowed=['booking.read.all','booking.read.branch','laundry.manage','cleaning.manage','fulfilment.manage'];
    if (!allowed.some(p=>actor.permissions.has(p))) throw new HttpError(403,'You do not have permission to view operational queues.');
    const branchScoped=!actor.global_permissions.has('booking.read.all');
    if(branchScoped&&!actor.branch_ids.length) throw new HttpError(403,'Your staff account has no assigned branch scope.');
    const baseArgs=branchScoped?[actor.branch_ids]:[];
    const driverOnly=actor.roles.includes('DRIVER')&&!actor.permissions.has('staff.manage');
    const laundryAssignedOnly=actor.roles.includes('LAUNDRY_OPERATOR')&&!actor.permissions.has('staff.manage')&&!actor.roles.includes('LAUNDRY_SUPERVISOR');
    const cleaningAssignedOnly=actor.roles.includes('CLEANING_STAFF')&&!actor.permissions.has('staff.manage')&&!actor.roles.includes('CLEANING_SUPERVISOR');
    if((driverOnly||laundryAssignedOnly||cleaningAssignedOnly)&&!actor.staff_id)throw new HttpError(403,'Your staff profile is not linked to this account.');
    const scopedQuery=(alias,assignedOnly)=>{const values=[...baseArgs],conditions=[];if(branchScoped)conditions.push(`${alias}.branch_id=ANY($1::uuid[])`);if(assignedOnly){values.push(actor.staff_id);const ref=`$${values.length}`;conditions.push(`EXISTS (SELECT 1 FROM public.service_assignments a WHERE a.service_order_id=o.id AND a.status IN ('assigned','accepted') AND (a.staff_id=${ref} OR a.team_id IN (SELECT tm.team_id FROM public.team_members tm WHERE tm.staff_id=${ref} AND tm.active_from<=current_date AND (tm.active_until IS NULL OR tm.active_until>=current_date))))`);}return {clause:conditions.length?`WHERE ${conditions.join(' AND ')}`:'',values};};
    const laundryScope=scopedQuery('b',laundryAssignedOnly);
    const cleaningScope=scopedQuery('b',cleaningAssignedOnly);
    const fulfilmentArgs=[...baseArgs],fulfilmentConditions=[];if(branchScoped)fulfilmentConditions.push('f.branch_id=ANY($1::uuid[])');if(driverOnly){fulfilmentArgs.push(actor.staff_id);fulfilmentConditions.push(`f.assigned_staff_id=$${fulfilmentArgs.length}`);}
    const fulfilmentScope=fulfilmentConditions.length?`WHERE ${fulfilmentConditions.join(' AND ')}`:'';
    const [laundry,cleaning,fulfilment]=await Promise.all([
      actor.permissions.has('laundry.manage')?db.query(`SELECT j.id,j.status,j.measured_weight_kg,j.intake_notes,j.care_instructions,o.id AS order_id,o.status AS order_status,o.order_number,b.booking_number,s.name AS service_name,s.code AS service_code,b.branch_id,COALESCE((SELECT json_agg(json_build_object('description',li.description,'quantity',li.quantity,'condition',li.condition_at_intake,'care_label',li.care_label,'stain_notes',li.stain_notes,'special_handling',li.special_handling) ORDER BY li.created_at) FROM public.laundry_items li WHERE li.laundry_job_id=j.id),'[]'::json) AS items,COALESCE((SELECT json_agg(json_build_object('result',qi.result,'notes',qi.notes,'inspected_at',qi.inspected_at,'inspection_type',qi.inspection_type) ORDER BY qi.inspected_at DESC) FROM public.quality_inspections qi WHERE qi.service_order_id=o.id),'[]'::json) AS quality_history FROM public.laundry_jobs j JOIN public.service_orders o ON o.id=j.service_order_id JOIN public.bookings b ON b.id=o.booking_id JOIN public.services s ON s.id=b.service_id ${laundryScope.clause} ORDER BY j.created_at LIMIT 100`,laundryScope.values):{rows:[]},
      actor.permissions.has('cleaning.manage')?db.query(`SELECT j.id,j.status,j.customer_segment,j.property_type,j.site_name,j.area_size,j.area_unit,j.room_count,j.scope_snapshot,j.access_requirements,o.id AS order_id,o.status AS order_status,o.order_number,b.booking_number,s.name AS service_name,s.code AS service_code,b.branch_id,COALESCE((SELECT json_agg(json_build_object('id',co.id,'occurrence_number',co.occurrence_number,'scheduled_start',co.scheduled_start,'scheduled_end',co.scheduled_end,'status',co.status,'completion_notes',co.completion_notes) ORDER BY co.occurrence_number) FROM public.cleaning_occurrences co WHERE co.cleaning_job_id=j.id),'[]'::json) AS occurrences,COALESCE((SELECT json_agg(json_build_object('result',qi.result,'notes',qi.notes,'inspected_at',qi.inspected_at,'inspection_type',qi.inspection_type) ORDER BY qi.inspected_at DESC) FROM public.quality_inspections qi WHERE qi.service_order_id=o.id),'[]'::json) AS quality_history FROM public.cleaning_jobs j JOIN public.service_orders o ON o.id=j.service_order_id JOIN public.bookings b ON b.id=o.booking_id JOIN public.services s ON s.id=b.service_id ${cleaningScope.clause} ORDER BY j.created_at LIMIT 100`,cleaningScope.values):{rows:[]},
      actor.permissions.has('fulfilment.manage')?db.query(`SELECT f.id,f.leg_type,f.status,f.scheduled_start,f.scheduled_end,f.branch_id,f.assigned_staff_id,f.address_snapshot,f.exception_code,f.exception_notes,o.id AS order_id,o.status AS order_status,o.order_number,b.booking_number,c.display_name AS customer_name,s.name AS service_name,sp.display_name AS assigned_staff_name FROM public.fulfilment_legs f JOIN public.service_orders o ON o.id=f.service_order_id JOIN public.bookings b ON b.id=o.booking_id JOIN public.customers c ON c.id=b.customer_id JOIN public.services s ON s.id=b.service_id LEFT JOIN public.staff_profiles sp ON sp.id=f.assigned_staff_id ${fulfilmentScope} ORDER BY f.scheduled_start NULLS LAST,f.created_at LIMIT 100`,fulfilmentArgs):{rows:[]}
    ]);
    return json(res,200,{laundry:laundry.rows,cleaning:cleaning.rows,fulfilment:fulfilment.rows});
  }
  if(method==='GET'&&path==='/api/customer/notifications'){
    requireActor(actor); if(actor.account_type!=='customer')throw new HttpError(403,'Customer account required.');
    const [r,unread]=await Promise.all([
      db.query(`SELECT id,template_code,payload,status,created_at,sent_at,read_at FROM public.notifications WHERE customer_id=$1 AND channel='in_app' AND ($2::boolean IS NOT TRUE OR read_at IS NULL) ORDER BY created_at DESC LIMIT $3 OFFSET $4`,
        [actor.customer_id,url.searchParams.get('unread')==='true',Math.min(Math.max(Number.parseInt(url.searchParams.get('page_size')||'50',10)||50,1),100),(Math.max(Number.parseInt(url.searchParams.get('page')||'1',10)||1,1)-1)*Math.min(Math.max(Number.parseInt(url.searchParams.get('page_size')||'50',10)||50,1),100)]),
      db.query(`SELECT count(*)::int AS count FROM public.notifications WHERE customer_id=$1 AND channel='in_app' AND read_at IS NULL`,[actor.customer_id])
    ]);
    return json(res,200,{notifications:r.rows.map(n=>({...n,payload:customerNotificationPayload(n.payload)})),unread_count:unread.rows[0].count});
  }
  const customerNotificationRead=routeMatch(path,/^\/api\/customer\/notifications\/([0-9a-f-]+)\/read$/i);
  if(method==='POST'&&customerNotificationRead){
    requireActor(actor);if(actor.account_type!=='customer')throw new HttpError(403,'Customer account required.');
    const r=await db.query(`UPDATE public.notifications SET read_at=COALESCE(read_at,now()),updated_at=now() WHERE id=$1 AND customer_id=$2 AND channel='in_app' RETURNING id,read_at`,[customerNotificationRead[1],actor.customer_id]);
    if(!r.rowCount)throw new HttpError(404,'Notification not found.');
    return json(res,200,{notification:r.rows[0]});
  }
  if(method==='GET'&&path==='/api/ops/notifications'){
    requireStaff(actor);
    const r=await db.query(`SELECT id,template_code,payload,status,created_at,sent_at FROM public.notifications WHERE staff_id=$1 AND channel='in_app' ORDER BY created_at DESC LIMIT 100`,[actor.staff_id]);
    return json(res,200,{notifications:r.rows});
  }
  if(method==='GET'&&path==='/api/customer/invoices'){
    requireActor(actor); if(actor.account_type!=='customer')throw new HttpError(403,'Customer account required.');
    // Phase 6: draft invoices are not shown; void/refunded invoices carry no outstanding balance; overdue is decided here.
    const r=await db.query(`SELECT x.*,(x.outstanding_balance>0 AND x.due_at IS NOT NULL AND x.due_at<now()) AS overdue FROM (
      SELECT i.id,i.invoice_number,i.service_order_id,i.currency,i.subtotal,i.fees,i.tax,i.total,i.status,i.issued_at,i.due_at,o.order_number,b.id AS booking_id,b.booking_number,s.name AS service_name,
      COALESCE((SELECT sum(p.amount) FROM public.payments p WHERE p.invoice_id=i.id AND p.status='succeeded'),0)::numeric(14,2) AS amount_paid,
      CASE WHEN i.status IN ('void','refunded') THEN 0 ELSE GREATEST(i.total-COALESCE((SELECT sum(p.amount) FROM public.payments p WHERE p.invoice_id=i.id AND p.status='succeeded'),0),0) END::numeric(14,2) AS outstanding_balance
      FROM public.invoices i JOIN public.service_orders o ON o.id=i.service_order_id AND o.customer_id=i.customer_id JOIN public.bookings b ON b.id=o.booking_id AND b.customer_id=i.customer_id
      JOIN public.services s ON s.id=b.service_id
      WHERE i.customer_id=$1 AND i.status<>'draft') x ORDER BY x.issued_at DESC LIMIT 100`,[actor.customer_id]);
    return json(res,200,{invoices:r.rows});
  }
  if(method==='POST'&&path==='/api/admin/notifications/dispatch'){
    requireGlobalPermission(actor,'staff.manage');
    const result=await transaction(async client=>{
      const queued=await client.query(`SELECT id,channel FROM public.notifications WHERE status='queued' AND (next_attempt_at IS NULL OR next_attempt_at<=now()) ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 100`);
      let delivered=0,blocked=0;
      for(const n of queued.rows){
        if(n.channel==='in_app'){await client.query(`UPDATE public.notifications SET status='delivered',sent_at=now(),updated_at=now(),attempts=attempts+1 WHERE id=$1`,[n.id]);delivered++;}
        else {await client.query(`UPDATE public.notifications SET status='failed',last_error='No approved external notification provider is configured.',attempts=attempts+1,updated_at=now() WHERE id=$1`,[n.id]);blocked++;}
      }
      await audit(client,actor,'notifications.dispatch','notification_batch',null,null,{delivered,blocked});
      return {delivered,blocked};
    });
    return json(res,200,result);
  }

  if(method==='POST'&&path==='/api/ops/orders/assign'){
    requirePermission(actor,'staff.manage');
    const orderId=requiredString(body.service_order_id,'Service order',64),staffId=body.staff_id||null,teamId=body.team_id||null;
    if(Boolean(staffId)===Boolean(teamId))throw new HttpError(400,'Choose exactly one staff member or team.');
    const assignmentType=requiredString(body.assignment_type,'Assignment type',30);
    if(!['operator','supervisor','driver','cleaning_team','quality_control'].includes(assignmentType))throw new HttpError(400,'Unsupported assignment type.');
    const result=await transaction(async client=>{
      const oq=await client.query(`SELECT o.*,b.branch_id,s.service_family,s.code AS service_code FROM public.service_orders o JOIN public.bookings b ON b.id=o.booking_id JOIN public.services s ON s.id=b.service_id WHERE o.id=$1 FOR UPDATE OF o`,[orderId]);
      if(!oq.rowCount)throw new HttpError(404,'Service order not found.');
      ensureBranchAccess(actor,oq.rows[0].branch_id);
      if(staffId){
        const sq=await client.query(`SELECT id,branch_id,status,skills FROM public.staff_profiles WHERE id=$1 FOR UPDATE`,[staffId]);
        if(!sq.rowCount||sq.rows[0].status!=='active')throw new HttpError(409,'Selected staff member is not active.');
        if(sq.rows[0].branch_id!==oq.rows[0].branch_id)throw new HttpError(409,'Staff member is not assigned to the order branch.');
        const skills=sq.rows[0].skills||[];
        if(!skills.includes('*')&&!skills.includes(oq.rows[0].service_family)&&!skills.includes(oq.rows[0].service_code))throw new HttpError(409,'Staff member does not have a recorded qualification for this service.');
        const conflict=await client.query(`SELECT 1 FROM public.service_assignments WHERE staff_id=$1 AND status IN ('assigned','accepted') AND assigned_at>now()-interval '12 hours' AND service_order_id<>$2 LIMIT 1`,[staffId,orderId]);
        if(conflict.rowCount)throw new HttpError(409,'Staff member has another active assignment.');
      } else {
        const tq=await client.query(`SELECT id,branch_id,team_type,is_active FROM public.teams WHERE id=$1 FOR UPDATE`,[teamId]);
        if(!tq.rowCount||!tq.rows[0].is_active||tq.rows[0].branch_id!==oq.rows[0].branch_id)throw new HttpError(409,'Selected team is inactive or outside the order branch.');
        if(!['mixed',oq.rows[0].service_family].includes(tq.rows[0].team_type))throw new HttpError(409,'Team is not qualified for this service family.');
        const members=await client.query(`SELECT count(*)::int AS n FROM public.team_members tm JOIN public.staff_profiles sp ON sp.id=tm.staff_id WHERE tm.team_id=$1 AND tm.active_from<=current_date AND (tm.active_until IS NULL OR tm.active_until>=current_date) AND sp.status='active' AND sp.skills && ARRAY[$2,$3,'*']::text[]`,[teamId,oq.rows[0].service_family,oq.rows[0].service_code]);
        if(!members.rows[0].n)throw new HttpError(409,'Selected team has no active, appropriately qualified members.');
        const conflict=await client.query(`SELECT 1 FROM public.service_assignments WHERE team_id=$1 AND status IN ('assigned','accepted') AND service_order_id<>$2 LIMIT 1`,[teamId,orderId]);
        if(conflict.rowCount)throw new HttpError(409,'Team already has an active assignment.');
      }
      const duplicate=await client.query(`SELECT id FROM public.service_assignments WHERE service_order_id=$1 AND status IN ('assigned','accepted') AND (($2::uuid IS NOT NULL AND staff_id=$2) OR ($3::uuid IS NOT NULL AND team_id=$3))`,[orderId,staffId,teamId]);
      if(duplicate.rowCount)throw new HttpError(409,'This resource is already actively assigned to the order.');
      const prior=await client.query(`UPDATE public.service_assignments SET status='cancelled' WHERE service_order_id=$1 AND assignment_type=$2 AND status IN ('assigned','accepted') RETURNING id,staff_id,team_id`,[orderId,assignmentType]);
      for(const previous of prior.rows)await audit(client,actor,'service_order.assignment_replaced','service_assignment',previous.id,previous,{status:'cancelled'});
      const a=await client.query(`INSERT INTO public.service_assignments(service_order_id,staff_id,team_id,assignment_type,assigned_by) VALUES($1,$2,$3,$4,$5) RETURNING *`,[orderId,staffId,teamId,assignmentType,actor.staff_id]);
      await audit(client,actor,'service_order.assigned','service_assignment',a.rows[0].id,null,a.rows[0]);
      if(staffId)await enqueueNotification(client,{staffId,template:'work_assigned',eventType:'service_order.assigned',eventId:a.rows[0].id,payload:{order_number:oq.rows[0].order_number},key:`assignment:${a.rows[0].id}:staff`});
      if(teamId){const members=await client.query(`SELECT staff_id FROM public.team_members WHERE team_id=$1 AND active_from<=current_date AND (active_until IS NULL OR active_until>=current_date)`,[teamId]);for(const member of members.rows)await enqueueNotification(client,{staffId:member.staff_id,template:'team_work_assigned',eventType:'service_order.assigned',eventId:a.rows[0].id,payload:{order_number:oq.rows[0].order_number},key:`assignment:${a.rows[0].id}:staff:${member.staff_id}`});}
      return a.rows[0];
    });
    return json(res,201,{assignment:result});
  }
  const assignmentRoute=routeMatch(path,/^\/api\/ops\/assignments\/([0-9a-f-]+)\/(accept|decline|complete|cancel)$/i);
  if(method==='PATCH'&&assignmentRoute){
    requireActor(actor);requireStaff(actor);
    const action=assignmentRoute[2],next={accept:'accepted',decline:'declined',complete:'completed',cancel:'cancelled'}[action];
    const result=await transaction(async client=>{
      const q=await client.query(`SELECT a.*,o.order_number,o.status AS order_status,COALESCE(lj.status,cj.status) AS job_status,(o.status IN ('ready','completed') OR COALESCE(lj.status,cj.status) IN ('released','completed','closed')) AS work_complete,b.branch_id FROM public.service_assignments a JOIN public.service_orders o ON o.id=a.service_order_id LEFT JOIN public.laundry_jobs lj ON lj.service_order_id=o.id LEFT JOIN public.cleaning_jobs cj ON cj.service_order_id=o.id JOIN public.bookings b ON b.id=o.booking_id WHERE a.id=$1 FOR UPDATE OF a`,[assignmentRoute[1]]);
      if(!q.rowCount)throw new HttpError(404,'Assignment not found.');
      const a=q.rows[0];ensureBranchAccess(actor,a.branch_id);
      let assignedToActor=a.staff_id===actor.staff_id;
      if(!assignedToActor&&a.team_id&&actor.staff_id){const member=await client.query(`SELECT 1 FROM public.team_members WHERE team_id=$1 AND staff_id=$2 AND active_from<=current_date AND (active_until IS NULL OR active_until>=current_date)`,[a.team_id,actor.staff_id]);assignedToActor=member.rowCount>0;}
      if(action==='accept'||action==='decline'){
        if(!assignedToActor)throw new HttpError(403,'Only an assigned staff member or active team member can accept or decline this assignment.');
      }else if(action==='complete'){
        if(!assignedToActor&&!actor.permissions.has('staff.manage'))throw new HttpError(403,'Only the assigned staff member, active team member or an authorised manager can complete this assignment.');
        if(!a.work_complete)throw new HttpError(409,'Complete the service processing workflow before completing this assignment.');
      }else requirePermission(actor,'staff.manage');
      const allowed={assigned:['accepted','declined','cancelled'],accepted:['completed','cancelled']}[a.status]||[];
      if(!allowed.includes(next))throw new HttpError(409,'Assignment cannot make that transition.');
      const r=await client.query(`UPDATE public.service_assignments SET status=$1 WHERE id=$2 RETURNING *`,[next,a.id]);
      await audit(client,actor,`assignment.${action}`,'service_assignment',a.id,a,r.rows[0],String(body.reason||'').slice(0,500));
      return r.rows[0];
    });
    return json(res,200,{assignment:result});
  }
  const cleaningChecklistRoute=routeMatch(path,/^\/api\/ops\/cleaning\/([0-9a-f-]+)\/checklist$/i);
  if(method==='GET'&&cleaningChecklistRoute){
    requirePermission(actor,'cleaning.manage');
    const job=await db.query(`SELECT cj.id,cj.service_order_id,b.branch_id,b.service_id FROM public.cleaning_jobs cj JOIN public.service_orders o ON o.id=cj.service_order_id JOIN public.bookings b ON b.id=o.booking_id WHERE cj.id=$1`,[cleaningChecklistRoute[1]]);
    if(!job.rowCount)throw new HttpError(404,'Cleaning job not found.');
    ensureBranchAccess(actor,job.rows[0].branch_id);
    const assignedOnly=actor.roles.includes('CLEANING_STAFF')&&!actor.permissions.has('staff.manage')&&!actor.roles.includes('CLEANING_SUPERVISOR');
    if(assignedOnly){if(!actor.staff_id)throw new HttpError(403,'Your staff profile is not linked to this account.');const assigned=await db.query(`SELECT 1 FROM public.service_assignments a WHERE a.service_order_id=$1 AND a.status IN ('assigned','accepted') AND (a.staff_id=$2 OR a.team_id IN (SELECT tm.team_id FROM public.team_members tm WHERE tm.staff_id=$2 AND tm.active_from<=current_date AND (tm.active_until IS NULL OR tm.active_until>=current_date))) LIMIT 1`,[job.rows[0].service_order_id,actor.staff_id]);if(!assigned.rowCount)throw new HttpError(403,'Checklist is available only for jobs assigned to your staff profile or active team.');}
    const template=await db.query(`SELECT id,name,version FROM public.cleaning_checklist_templates WHERE service_id=$1 AND is_active ORDER BY version DESC,created_at DESC LIMIT 1`,[job.rows[0].service_id]);
    if(!template.rowCount)return json(res,200,{template:null,items:[]});
    const occurrenceId=url.searchParams.get('occurrence_id');
    if(occurrenceId){const occurrence=await db.query(`SELECT 1 FROM public.cleaning_occurrences WHERE id=$1 AND cleaning_job_id=$2 AND status='quality_check'`,[occurrenceId,job.rows[0].id]);if(!occurrence.rowCount)throw new HttpError(409,'Occurrence is not awaiting quality inspection.');}
    const items=await db.query(`SELECT i.id,i.item_code,i.label,i.area,i.is_required,i.sort_order,COALESCE(r.status,'pending') AS response_status,COALESCE(r.notes,'') AS response_notes FROM public.cleaning_checklist_items i LEFT JOIN public.cleaning_checklist_responses r ON r.checklist_item_id=i.id AND r.occurrence_id=$2 WHERE i.template_id=$1 ORDER BY i.sort_order,i.label`,[template.rows[0].id,occurrenceId]);
    return json(res,200,{template:template.rows[0],items:items.rows});
  }

  const qualityRoute=routeMatch(path,/^\/api\/ops\/orders\/([0-9a-f-]+)\/quality$/i);
  if(method==='POST'&&qualityRoute){
    requireStaff(actor);
    const result=requiredString(body.result,'Quality result',20);
    if(!['passed','failed','conditional'].includes(result))throw new HttpError(400,'Quality result must be passed, failed or conditional.');
    const notes=requiredString(body.notes,'Quality notes',2000);
    const snapshot=body.checklist_snapshot&&typeof body.checklist_snapshot==='object'&&!Array.isArray(body.checklist_snapshot)?body.checklist_snapshot:{};
    if(Buffer.byteLength(JSON.stringify(snapshot),'utf8')>12000)throw new HttpError(400,'Quality checklist snapshot is too large.');
    const resultRow=await transaction(async client=>{
      await setActorContext(client,actor,'Staff recorded service quality inspection');
      const orderQ=await client.query(`SELECT o.*,b.branch_id,b.customer_id,b.id AS booking_id,b.booking_number FROM public.service_orders o JOIN public.bookings b ON b.id=o.booking_id WHERE o.id=$1 FOR UPDATE OF o`,[qualityRoute[1]]);
      if(!orderQ.rowCount)throw new HttpError(404,'Service order not found.');
      const order=orderQ.rows[0];
      const family=order.service_family;
      if(!['laundry','cleaning'].includes(family))throw new HttpError(409,'This service family does not use this quality workflow.');
      requirePermission(actor,family==='laundry'?'laundry.manage':'cleaning.manage');
      const qualityRoles=family==='laundry'?['SUPER_ADMIN','BUSINESS_ADMIN','OPERATIONS_MANAGER','BRANCH_MANAGER','LAUNDRY_SUPERVISOR']:['SUPER_ADMIN','BUSINESS_ADMIN','OPERATIONS_MANAGER','BRANCH_MANAGER','CLEANING_SUPERVISOR'];
      if(!actor.roles.some(role=>qualityRoles.includes(role)))throw new HttpError(403,'Quality inspection decisions require an authorised supervisor or manager.');
      ensureBranchAccess(actor,order.branch_id);
      if(family==='laundry'){
        const jobQ=await client.query(`SELECT * FROM public.laundry_jobs WHERE service_order_id=$1 FOR UPDATE`,[order.id]);
        if(!jobQ.rowCount||jobQ.rows[0].status!=='quality_check')throw new HttpError(409,'Laundry job must be in quality check before recording an inspection.');
        const nextStatus=result==='passed'?'packaging':result==='failed'?'rework':'on_hold';
        const inspection=await client.query(`INSERT INTO public.quality_inspections(service_order_id,inspection_type,result,checklist_snapshot,notes,inspected_by) VALUES($1,'laundry',$2,$3::jsonb,$4,$5) RETURNING id,inspection_type,result,notes,inspected_at`,[order.id,result,JSON.stringify(snapshot),notes,actor.staff_id]);
        const updated=await client.query(`UPDATE public.laundry_jobs SET status=$1,updated_at=now() WHERE id=$2 RETURNING id,status`,[nextStatus,jobQ.rows[0].id]);
        await audit(client,actor,'laundry.quality_inspected','quality_inspection',inspection.rows[0].id,null,{inspection:inspection.rows[0],job:updated.rows[0]},notes);
        return {inspection:inspection.rows[0],job:updated.rows[0]};
      }
      const occurrenceId=requiredString(body.cleaning_occurrence_id,'Cleaning occurrence',64);
      const occurrenceQ=await client.query(`SELECT co.* FROM public.cleaning_occurrences co JOIN public.cleaning_jobs cj ON cj.id=co.cleaning_job_id WHERE cj.service_order_id=$1 AND co.id=$2 FOR UPDATE OF co`,[order.id,occurrenceId]);
      if(!occurrenceQ.rowCount||occurrenceQ.rows[0].status!=='quality_check')throw new HttpError(409,'Select a cleaning occurrence currently awaiting quality check.');
      const jobQ=await client.query(`SELECT * FROM public.cleaning_jobs WHERE service_order_id=$1 FOR UPDATE`,[order.id]);
      if(!jobQ.rowCount)throw new HttpError(404,'Cleaning job not found.');
      if(jobQ.rows[0].status!=='quality_check')throw new HttpError(409,'Cleaning job must be in quality check before recording an inspection.');
      const occurrenceStatus=result==='passed'?'completed':result==='failed'?'rework':'in_progress';
      const templateQ=await client.query(`SELECT id,name,version FROM public.cleaning_checklist_templates WHERE service_id=(SELECT service_id FROM public.bookings WHERE id=$1) AND is_active ORDER BY version DESC,created_at DESC LIMIT 1`,[order.booking_id]);
      let checklistSnapshot=snapshot;
      const checklistResponses=Array.isArray(body.checklist_responses)?body.checklist_responses:[];
      if(checklistResponses.length>100)throw new HttpError(400,'Too many cleaning checklist responses.');
      if(templateQ.rowCount){
        const itemRows=await client.query(`SELECT id,item_code,label,is_required FROM public.cleaning_checklist_items WHERE template_id=$1`,[templateQ.rows[0].id]);
        const itemMap=new Map(itemRows.rows.map(x=>[x.id,x]));
        const seen=new Set();
        for(const response of checklistResponses){
          if(!response||!itemMap.has(response.checklist_item_id)||seen.has(response.checklist_item_id))throw new HttpError(400,'Checklist contains an unknown or duplicate item.');
          if(!['pending','completed','not_applicable','exception'].includes(response.status))throw new HttpError(400,'Unsupported checklist response status.');
          const responseNotes=typeof response.notes==='string'?response.notes.trim().slice(0,1000):'';
          if(response.status==='not_applicable'&&!responseNotes)throw new HttpError(400,'Explain why a checklist item is not applicable.');
          seen.add(response.checklist_item_id);
        }
        if(result==='passed'&&itemRows.rows.some(item=>item.is_required&&!checklistResponses.some(response=>response.checklist_item_id===item.id&&response.status==='completed')))throw new HttpError(409,'Complete every required checklist item before passing cleaning quality control.');
        for(const response of checklistResponses){
          await client.query(`INSERT INTO public.cleaning_checklist_responses(occurrence_id,checklist_item_id,status,notes,completed_by,completed_at) VALUES($1,$2,$3,$4,$5,CASE WHEN $3 IN ('completed','not_applicable','exception') THEN now() ELSE NULL END) ON CONFLICT(occurrence_id,checklist_item_id) DO UPDATE SET status=EXCLUDED.status,notes=EXCLUDED.notes,completed_by=EXCLUDED.completed_by,completed_at=EXCLUDED.completed_at`,[occurrenceId,response.checklist_item_id,response.status,typeof response.notes==='string'?response.notes.trim().slice(0,1000):'',actor.staff_id]);
        }
        const persisted=await client.query(`SELECT i.item_code,i.label,i.is_required,r.status,r.notes FROM public.cleaning_checklist_items i LEFT JOIN public.cleaning_checklist_responses r ON r.checklist_item_id=i.id AND r.occurrence_id=$2 WHERE i.template_id=$1 ORDER BY i.sort_order,i.label`,[templateQ.rows[0].id,occurrenceId]);
        checklistSnapshot={template:templateQ.rows[0],items:persisted.rows};
      }else if(checklistResponses.length){throw new HttpError(409,'No active checklist template is configured for this cleaning service.');}
      const inspection=await client.query(`INSERT INTO public.quality_inspections(service_order_id,cleaning_occurrence_id,inspection_type,result,checklist_snapshot,notes,inspected_by) VALUES($1,$2,'cleaning',$3,$4::jsonb,$5,$6) RETURNING id,inspection_type,result,notes,inspected_at`,[order.id,occurrenceId,result,JSON.stringify(checklistSnapshot),notes,actor.staff_id]);
      const occurrence=await client.query(`UPDATE public.cleaning_occurrences SET status=$1,completion_notes=$2,completed_at=CASE WHEN $1='completed' THEN now() ELSE completed_at END WHERE id=$3 RETURNING id,status,occurrence_number`,[occurrenceStatus,notes,occurrenceId]);
      let job=jobQ.rows[0];
      if(result==='failed'||result==='conditional'){
        const nextJobStatus=result==='failed'?'rework':'in_progress';
        job=(await client.query(`UPDATE public.cleaning_jobs SET status=$1,updated_at=now() WHERE id=$2 RETURNING id,status`,[nextJobStatus,job.id])).rows[0];
      }else{
        const remaining=await client.query(`SELECT count(*)::int AS count FROM public.cleaning_occurrences WHERE cleaning_job_id=$1 AND status NOT IN ('completed','cancelled')`,[job.id]);
        if(remaining.rows[0].count===0)job=(await client.query(`UPDATE public.cleaning_jobs SET status='completed',updated_at=now() WHERE id=$1 RETURNING id,status`,[job.id])).rows[0];
      }
      await audit(client,actor,'cleaning.quality_inspected','quality_inspection',inspection.rows[0].id,null,{inspection:inspection.rows[0],occurrence:occurrence.rows[0],job},notes);
      if(job.status==='completed')await enqueueNotification(client,{customerId:order.customer_id,template:'cleaning_completed',eventType:'cleaning.completed',eventId:job.id,payload:{booking_id:order.booking_id,booking_number:order.booking_number,order_number:order.order_number,status:'completed'},key:`cleaning:${job.id}:status:completed`});
      return {inspection:inspection.rows[0],occurrence:occurrence.rows[0],job};
    });
    return json(res,201,resultRow);
  }

  const orderStatusRoute=routeMatch(path,/^\/api\/ops\/orders\/([0-9a-f-]+)\/status$/i);
  if(method==='PATCH'&&orderStatusRoute){
    requireActor(actor);requireStaff(actor);
    const target=requiredString(body.status,'Status',30);
    const eventKey=body.idempotency_key==null?null:requiredString(body.idempotency_key,'Idempotency key',160);
    const allowed={accepted:['scheduled','on_hold','cancelled'],scheduled:['in_progress','on_hold','cancelled'],in_progress:['quality_check','on_hold','rework','completed'],quality_check:['ready','rework','in_progress','on_hold'],ready:['completed','rework'],rework:['in_progress','quality_check','completed'],on_hold:['scheduled','in_progress','cancelled']};
    if(!['scheduled','in_progress','quality_check','ready','completed','on_hold','cancelled','rework'].includes(target))throw new HttpError(400,'Unsupported service-order status.');
    const result=await transaction(async client=>{
      await setActorContext(client,actor,String(body.reason||`Service order moved to ${target}`));
      const q=await client.query(`SELECT o.*,b.branch_id,b.customer_id FROM public.service_orders o JOIN public.bookings b ON b.id=o.booking_id WHERE o.id=$1 FOR UPDATE OF o`,[orderStatusRoute[1]]);
      if(!q.rowCount)throw new HttpError(404,'Service order not found.');
      const old=q.rows[0];ensureBranchAccess(actor,old.branch_id);
      const familyPermission=old.service_family==='laundry'?'laundry.manage':'cleaning.manage';
      if(!actor.permissions.has('booking.manage')&&!actor.permissions.has(familyPermission))throw new HttpError(403,'You cannot update this service order family.');
      const assignedOnly=old.service_family==='laundry'?actor.roles.includes('LAUNDRY_OPERATOR')&&!actor.permissions.has('staff.manage')&&!actor.roles.includes('LAUNDRY_SUPERVISOR'):actor.roles.includes('CLEANING_STAFF')&&!actor.permissions.has('staff.manage')&&!actor.roles.includes('CLEANING_SUPERVISOR');
      if(assignedOnly){if(!actor.staff_id)throw new HttpError(403,'Your staff profile is not linked to this account.');const assigned=await client.query(`SELECT 1 FROM public.service_assignments a WHERE a.service_order_id=$1 AND a.status IN ('assigned','accepted') AND (a.staff_id=$2 OR a.team_id IN (SELECT tm.team_id FROM public.team_members tm WHERE tm.staff_id=$2 AND tm.active_from<=current_date AND (tm.active_until IS NULL OR tm.active_until>=current_date))) LIMIT 1`,[old.id,actor.staff_id]);if(!assigned.rowCount)throw new HttpError(403,'Staff can only update service orders assigned to their own staff profile or active team.');}
      if(!(allowed[old.status]||[]).includes(target))throw new HttpError(409,`Invalid service-order transition: ${old.status} to ${target}.`);
      if(target==='ready'||target==='completed'){
        const table=old.service_family==='laundry'?'laundry_jobs':'cleaning_jobs';
        const job=await client.query(`SELECT status FROM public.${table} WHERE service_order_id=$1`,[old.id]);
        const readyStates=old.service_family==='laundry'?['ready','released','closed']:['completed','closed'];
        if(!job.rowCount||!readyStates.includes(job.rows[0].status))throw new HttpError(409,'The typed service job has not completed its required processing and quality workflow.');
      }
      if(target==='completed'){
        const openLegs=await client.query(`SELECT count(*)::int AS n FROM public.fulfilment_legs WHERE service_order_id=$1 AND status<>'completed'`,[old.id]);
        if(openLegs.rows[0].n>0)throw new HttpError(409,'All required fulfilment legs must be completed before closing the service order.');
      }
      const r=await client.query(`UPDATE public.service_orders SET status=$1,updated_at=now(),completed_at=CASE WHEN $1='completed' THEN now() ELSE completed_at END WHERE id=$2 RETURNING *`,[target,old.id]);
      if(target==='in_progress' && ['confirmed'].includes((await client.query(`SELECT status FROM public.bookings WHERE id=$1 FOR UPDATE`,[old.booking_id])).rows[0]?.status)) await client.query(`UPDATE public.bookings SET status='in_service',updated_at=now() WHERE id=$1`,[old.booking_id]);
      if(target==='completed') await client.query(`UPDATE public.bookings SET status='fulfilled',updated_at=now() WHERE id=$1 AND status='in_service'`,[old.booking_id]);
      if(target==='cancelled') await client.query(`UPDATE public.bookings SET status='cancelled',updated_at=now() WHERE id=$1 AND status='confirmed'`,[old.booking_id]);
      const event=await client.query(`INSERT INTO public.service_order_events(service_order_id,from_status,to_status,actor_type,actor_reference,reason,event_data,idempotency_key) VALUES($1,$2,$3,'staff',$4,$5,$6::jsonb,$7) RETURNING id`,[old.id,old.status,target,actor.id,String(body.reason||'').slice(0,500),JSON.stringify(body.event_data||{}),eventKey]);
      await audit(client,actor,'service_order.status_changed','service_order',old.id,old,r.rows[0],String(body.reason||'').slice(0,500));
      await enqueueNotification(client,{customerId:old.customer_id,template:`order_${target}`,eventType:'service_order.status_changed',eventId:event.rows[0].id,payload:{status:target,booking_id:old.booking_id,order_id:old.id,order_number:old.order_number},key:`order:${old.id}:status:${target}:${event.rows[0].id}`});
      return {order:r.rows[0],event_id:event.rows[0].id};
    });
    return json(res,200,result);
  }

  if(method==='POST'&&path==='/api/admin/invoices'){
    requirePermission(actor,'finance.manage');
    const orderId=requiredString(body.service_order_id,'Service order',64);
    const result=await transaction(async client=>{
      const oq=await client.query(`SELECT o.*,b.branch_id,b.customer_id FROM public.service_orders o JOIN public.bookings b ON b.id=o.booking_id WHERE o.id=$1 FOR UPDATE OF o`,[orderId]);
      if(!oq.rowCount)throw new HttpError(404,'Service order not found.');ensureFinanceBranchAccess(actor,oq.rows[0].branch_id);
      if(oq.rows[0].approved_total===null)throw new HttpError(409,'An approved service-order amount is required before invoicing.');
      const existing=await client.query(`SELECT id,invoice_number,status,total,currency FROM public.invoices WHERE service_order_id=$1 AND status<>'void' ORDER BY issued_at DESC LIMIT 1`,[orderId]);
      if(existing.rowCount)return existing.rows[0];
      const number=`MGT-INV-${Date.now().toString(36).toUpperCase()}-${randomBytes(3).toString('hex').toUpperCase()}`;
      const inv=await client.query(`INSERT INTO public.invoices(invoice_number,service_order_id,customer_id,currency,subtotal,fees,tax,total,status) VALUES($1,$2,$3,$4,$5,0,0,$5,'issued') RETURNING *`,[number,orderId,oq.rows[0].customer_id,oq.rows[0].currency,oq.rows[0].approved_total]);
      await audit(client,actor,'invoice.issued','invoice',inv.rows[0].id,null,inv.rows[0]);
      await enqueueNotification(client,{customerId:oq.rows[0].customer_id,template:'invoice_issued',eventType:'invoice.issued',eventId:inv.rows[0].id,payload:{invoice_id:inv.rows[0].id,invoice_number:number,total:String(inv.rows[0].total),currency:inv.rows[0].currency},key:`invoice:${inv.rows[0].id}:issued`});
      return inv.rows[0];
    });
    return json(res,201,{invoice:result});
  }
  if(method==='POST'&&path==='/api/customer/payments'){
    requireActor(actor);if(actor.account_type!=='customer')throw new HttpError(403,'Customer account required.');
    const invoiceId=requiredString(body.invoice_id,'Invoice',64),key=requiredString(body.idempotency_key,'Idempotency key',160);
    const result=await transaction(async client=>{
      const existing=await client.query(`SELECT id,status,amount,currency,provider FROM public.payments WHERE idempotency_key=$1 AND customer_id=$2`,[key,actor.customer_id]);if(existing.rowCount)return existing.rows[0];
      const inv=await client.query(`SELECT i.*,o.id AS order_id FROM public.invoices i JOIN public.service_orders o ON o.id=i.service_order_id WHERE i.id=$1 AND i.customer_id=$2 FOR UPDATE OF i`,[invoiceId,actor.customer_id]);
      if(!inv.rowCount)throw new HttpError(404,'Invoice not found.');
      if(!['issued','part_paid'].includes(inv.rows[0].status))throw new HttpError(409,'Invoice is not payable.');
      // One open payment per invoice: a second initiation returns the existing pending payment
      // instead of creating another charge that could later settle as a double payment.
      const open=await client.query(`SELECT id,status,amount,currency,provider FROM public.payments WHERE invoice_id=$1 AND customer_id=$2 AND status IN ('pending','authorized') ORDER BY created_at LIMIT 1`,[invoiceId,actor.customer_id]);
      if(open.rowCount)return open.rows[0];
      const paid=await client.query(`SELECT GREATEST($2::numeric(14,2)-COALESCE(sum(amount),0),0)::numeric(14,2) AS outstanding FROM public.payments WHERE invoice_id=$1 AND status='succeeded'`,[invoiceId,inv.rows[0].total]);
      const outstanding=String(paid.rows[0].outstanding);if(!(Number(outstanding)>0))throw new HttpError(409,'Invoice is already fully paid.');
      if(process.env.NODE_ENV==='production'||process.env.MGT_ENABLE_MOCK_PAYMENTS!=='true')throw new HttpError(503,'No approved payment provider is configured for this environment.');
      const provider='mock';
      const p=await client.query(`INSERT INTO public.payments(service_order_id,invoice_id,customer_id,provider,idempotency_key,amount,currency,status) VALUES($1,$2,$3,$4,$5,$6,$7,'pending') RETURNING id,status,amount,currency,provider`,[inv.rows[0].order_id,invoiceId,actor.customer_id,provider,key,outstanding,inv.rows[0].currency]);
      await audit(client,actor,'payment.initiated','payment',p.rows[0].id,null,p.rows[0]);
      return p.rows[0];
    });
    return json(res,201,{payment:result,callback_mode:result.provider==='mock'?'signed_mock_callback':'provider_not_configured'});
  }
  if(method==='GET'&&path==='/api/admin/finance'){
    requirePermission(actor,'finance.read');
    const globalFinance=actor.global_permissions.has('finance.read');
    if(!globalFinance&&!actor.branch_ids.length)throw new HttpError(403,'Your finance account has no assigned branch scope.');
    const values=globalFinance?[]:[actor.branch_ids],scope=globalFinance?'':'WHERE b.branch_id=ANY($1::uuid[])';
    const [invoices,payments,refunds]=await Promise.all([
      db.query(`SELECT i.id,i.invoice_number,i.currency,i.subtotal,i.fees,i.tax,i.total,i.status,i.issued_at,i.due_at,i.created_at,o.order_number FROM public.invoices i JOIN public.service_orders o ON o.id=i.service_order_id JOIN public.bookings b ON b.id=o.booking_id ${scope} ORDER BY i.issued_at DESC LIMIT 200`,values),
      db.query(`SELECT p.id,p.invoice_id,p.provider,p.amount,p.currency,p.status,p.received_at,p.created_at,o.order_number FROM public.payments p JOIN public.service_orders o ON o.id=p.service_order_id JOIN public.bookings b ON b.id=o.booking_id ${scope} ORDER BY p.created_at DESC LIMIT 200`,values),
      db.query(`SELECT r.id,r.payment_id,r.amount,r.reason,r.status,r.created_at,r.updated_at,p.provider,p.currency,p.id AS payment_reference,o.order_number FROM public.refunds r JOIN public.payments p ON p.id=r.payment_id JOIN public.service_orders o ON o.id=p.service_order_id JOIN public.bookings b ON b.id=o.booking_id ${scope} ORDER BY r.created_at DESC LIMIT 200`,values)
    ]);
    return json(res,200,{invoices:invoices.rows,payments:payments.rows,refunds:refunds.rows});
  }
  const refundCreate=routeMatch(path,/^\/api\/admin\/payments\/([0-9a-f-]+)\/refunds$/i);
  if(method==='POST'&&refundCreate){
    requirePermission(actor,'finance.manage');
    const reason=requiredString(body.reason,'Refund reason',500),amount=String(body.amount||'');
    if(!/^\d{1,12}(\.\d{1,2})?$/.test(amount)||Number(amount)<=0)throw new HttpError(400,'Refund amount must be a positive amount with up to two decimal places.');
    const result=await transaction(async client=>{
      const p=await client.query(`SELECT p.*,b.branch_id FROM public.payments p JOIN public.service_orders o ON o.id=p.service_order_id JOIN public.bookings b ON b.id=o.booking_id WHERE p.id=$1 FOR UPDATE OF p`,[refundCreate[1]]);
      if(!p.rowCount)throw new HttpError(404,'Payment not found.');ensureFinanceBranchAccess(actor,p.rows[0].branch_id);
      if(p.rows[0].status!=='succeeded')throw new HttpError(409,'Only a successfully settled payment can be refunded.');
      // Decimal-safe: the comparison is done in PostgreSQL numeric, never in JavaScript floats.
      const totals=await client.query(`SELECT (COALESCE(sum(amount),0)+$2::numeric(14,2))>$3::numeric(14,2) AS exceeds FROM public.refunds WHERE payment_id=$1 AND status IN ('requested','approved','processing','succeeded')`,[p.rows[0].id,amount,p.rows[0].amount]);
      if(totals.rows[0].exceeds)throw new HttpError(409,'Refund amount exceeds the unrefunded payment balance.');
      if(!actor.staff_id)throw new HttpError(403,'Refund requests require a linked staff profile.');
      const r=await client.query(`INSERT INTO public.refunds(payment_id,amount,reason,status,requested_by) VALUES($1,$2,$3,'requested',$4) RETURNING *`,[p.rows[0].id,amount,reason,actor.staff_id]);
      await audit(client,actor,'refund.requested','refund',r.rows[0].id,null,r.rows[0],reason,{branchId:p.rows[0].branch_id});return r.rows[0];
    });
    return json(res,201,{refund:result});
  }
  const refundApprove=routeMatch(path,/^\/api\/admin\/refunds\/([0-9a-f-]+)\/approve$/i);
  if(method==='POST'&&refundApprove){
    requirePermission(actor,'finance.manage');requirePermission(actor,'refund.approve');
    if(!actor.staff_id)throw new HttpError(403,'Refund approval requires a linked staff profile.');
    const result=await transaction(async client=>{
      const q=await client.query(`SELECT r.*,p.status AS payment_status,b.branch_id FROM public.refunds r JOIN public.payments p ON p.id=r.payment_id JOIN public.service_orders o ON o.id=p.service_order_id JOIN public.bookings b ON b.id=o.booking_id WHERE r.id=$1 FOR UPDATE OF r`,[refundApprove[1]]);
      if(!q.rowCount)throw new HttpError(404,'Refund request not found.');ensureFinanceBranchAccess(actor,q.rows[0].branch_id);
      if(q.rows[0].status!=='requested'||q.rows[0].payment_status!=='succeeded')throw new HttpError(409,'Refund is no longer eligible for approval.');
      // Maker-checker: the authenticated approver must differ from the staff member who raised it.
      if(q.rows[0].requested_by&&q.rows[0].requested_by===actor.staff_id)throw new HttpError(403,'A refund must be approved by a different staff member from the one who requested it.','maker_checker_violation');
      const r=await client.query(`UPDATE public.refunds SET status='approved',approved_by=$1,updated_at=now() WHERE id=$2 AND status='requested' RETURNING *`,[actor.staff_id,q.rows[0].id]);
      if(!r.rowCount)throw new HttpError(409,'Refund is no longer eligible for approval.');
      await audit(client,actor,'refund.approved','refund',r.rows[0].id,q.rows[0],r.rows[0],'',{branchId:q.rows[0].branch_id});return r.rows[0];
    });
    return json(res,200,{refund:result,execution_status:'provider_execution_not_configured'});
  }

  if(method==='POST'&&path==='/api/integrations/payments/mock/callback'){
    if(!mockPaymentsAllowed(process.env))throw new HttpError(404,'API route not found.','not_found');
    const secret=process.env.MGT_PAYMENT_WEBHOOK_SECRET;
    if(!secret)throw new HttpError(503,'Payment callback verification is not configured.');
    const supplied=String(req.headers['x-mgt-signature']||'');
    const expected=createHmac('sha256',secret).update(req.rawBody||JSON.stringify(body)).digest('hex');
    const a=Buffer.from(supplied,'hex'),b=Buffer.from(expected,'hex');
    if(a.length!==b.length||!timingSafeEqual(a,b))throw new HttpError(401,'Payment callback signature is invalid.');
    const eventId=requiredString(body.event_id,'Provider event ID',180),paymentId=requiredString(body.payment_id,'Payment',64);
    if(!['succeeded','failed','reversed'].includes(body.status))throw new HttpError(400,'Unsupported payment event status.');
    const result=await transaction(async client=>{
      const payment=await client.query(`SELECT p.*,i.total AS invoice_total FROM public.payments p LEFT JOIN public.invoices i ON i.id=p.invoice_id WHERE p.id=$1 AND p.provider='mock' FOR UPDATE OF p`,[paymentId]);
      if(!payment.rowCount)throw new HttpError(404,'Mock payment not found.');
      const p=payment.rows[0];
      const event=await client.query(`INSERT INTO public.payment_provider_events(provider,provider_event_id,payment_id,event_type,payload_hash) VALUES('mock',$1,$2,$3,$4) ON CONFLICT(provider,provider_event_id) DO NOTHING RETURNING id`,[eventId,paymentId,body.status,sha256(JSON.stringify(body))]);
      if(!event.rowCount){const prior=await client.query(`SELECT payload_hash FROM public.payment_provider_events WHERE provider='mock' AND provider_event_id=$1`,[eventId]);if(prior.rows[0]?.payload_hash!==sha256(JSON.stringify(body)))throw new HttpError(409,'Provider event ID was replayed with a different payload.');return {duplicate:true,status:p.status};}
      let callbackAmount;try{callbackAmount=addMoney(body.amount);}catch{throw new HttpError(400,'Provider callback amount is invalid.');}
      if(callbackAmount!==addMoney(p.amount)||String(body.currency).toUpperCase()!==String(p.currency).trim())throw new HttpError(409,'Provider callback amount or currency does not match the payment.');
      const transition={pending:['succeeded','failed'],authorized:['succeeded','failed'],succeeded:['reversed']};
      if(!(transition[p.status]||[]).includes(body.status))throw new HttpError(409,`Payment transition ${p.status} to ${body.status} is not permitted.`);
      const next=await client.query(`UPDATE public.payments SET status=$1,provider_reference=$2,callback_received_at=now(),received_at=CASE WHEN $1='succeeded' THEN now() ELSE received_at END,reversed_at=CASE WHEN $1='reversed' THEN now() ELSE reversed_at END,provider_metadata=$3::jsonb WHERE id=$4 RETURNING *`,[body.status,requiredString(body.provider_reference,'Provider reference',180),JSON.stringify({event_id:eventId}),paymentId]);
      if(p.invoice_id){
        const sums=await client.query(`SELECT COALESCE(sum(amount),0)::numeric(14,2) AS paid FROM public.payments WHERE invoice_id=$1 AND status='succeeded'`,[p.invoice_id]);
        const status=Number(sums.rows[0].paid)>=Number(p.invoice_total)?'paid':Number(sums.rows[0].paid)>0?'part_paid':'issued';
        await client.query(`UPDATE public.invoices SET status=$1 WHERE id=$2`,[status,p.invoice_id]);
      }
      await client.query(`UPDATE public.payment_provider_events SET processing_status='processed',processed_at=now() WHERE provider='mock' AND provider_event_id=$1`,[eventId]);
      await audit(client,{id:null,account_type:'integration'},`payment.${body.status}`,'payment',paymentId,p,next.rows[0]);
      await enqueueNotification(client,{customerId:p.customer_id,template:`payment_${body.status}`,eventType:`payment.${body.status}`,eventId:paymentId,payload:{payment_id:paymentId,invoice_id:p.invoice_id,amount:String(p.amount),currency:p.currency},key:`payment:${paymentId}:${body.status}:${eventId}`});
      return {duplicate:false,payment:next.rows[0]};
    });
    return json(res,200,result);
  }

  const jobRoute=routeMatch(path,/^\/api\/ops\/(laundry|cleaning)\/([0-9a-f-]+)\/status$/i);
  if (method==='PATCH' && jobRoute) {
    const family=jobRoute[1], id=jobRoute[2];
    requirePermission(actor,family==='laundry'?'laundry.manage':'cleaning.manage');
    const status=requiredString(body.status,'Status',30);
    const table=family==='laundry'?'laundry_jobs':'cleaning_jobs';
    const allowed=family==='laundry'?['intake','inspection','awaiting_approval','sorting','washing','treatment','drying','finishing','quality_check','rework','packaging','ready','released','closed','on_hold']:['assessment','quoted','awaiting_approval','scheduled','assigned','in_progress','quality_check','rework','completed','closed','on_hold'];
    if (!allowed.includes(status)) throw new HttpError(400,'Unsupported workflow status.');
    const result=await transaction(async client=>{
      const oldQ=await client.query(`SELECT j.*,o.customer_id,o.order_number,b.id AS booking_id,b.booking_number FROM public.${table} j JOIN public.service_orders o ON o.id=j.service_order_id JOIN public.bookings b ON b.id=o.booking_id WHERE j.id=$1 FOR UPDATE OF j`,[id]);
      if(!oldQ.rowCount) throw new HttpError(404,'Job not found.');
      const old=oldQ.rows[0];
      if(!actor.global_permissions.has('booking.read.all')){
        if(!actor.branch_ids.length) throw new HttpError(403,'Your staff account has no assigned branch scope.');
        const scope=await client.query(`SELECT b.branch_id FROM public.${table} j JOIN public.service_orders o ON o.id=j.service_order_id JOIN public.bookings b ON b.id=o.booking_id WHERE j.id=$1`,[id]);
        if(!scope.rows[0]?.branch_id||!actor.branch_ids.includes(scope.rows[0].branch_id)) throw new HttpError(403,'Job is outside your branch scope.');
      }
      const assignedOnly=family==='laundry'?actor.roles.includes('LAUNDRY_OPERATOR')&&!actor.permissions.has('staff.manage')&&!actor.roles.includes('LAUNDRY_SUPERVISOR'):actor.roles.includes('CLEANING_STAFF')&&!actor.permissions.has('staff.manage')&&!actor.roles.includes('CLEANING_SUPERVISOR');
      if(assignedOnly){const assigned=await client.query(`SELECT 1 FROM public.service_assignments a WHERE a.service_order_id=$1 AND a.status IN ('assigned','accepted') AND (a.staff_id=$2 OR a.team_id IN (SELECT tm.team_id FROM public.team_members tm WHERE tm.staff_id=$2 AND tm.active_from<=current_date AND (tm.active_until IS NULL OR tm.active_until>=current_date))) LIMIT 1`,[old.service_order_id,actor.staff_id]);if(!assigned.rowCount)throw new HttpError(403,'Staff can only update jobs assigned to their own staff profile or active team.');}
      if(!isJobTransitionAllowed(family,old.status,status)) throw new HttpError(409,`Invalid ${family} workflow transition: ${old.status} to ${status}.`);
      if(old.status==='quality_check') throw new HttpError(409,'Record a quality inspection decision before leaving quality check.');
      if(family==='cleaning'&&old.status==='completed'&&status==='rework')throw new HttpError(409,'Reopening a completed cleaning job requires a formal complaint/rework workflow, which is not yet available in this portal.');
      const nextQ=await client.query(`UPDATE public.${table} SET status=$1,updated_at=now() WHERE id=$2 RETURNING *`,[status,id]);
      if(family==='cleaning'){
        const occurrenceTransition={assigned:{from:['scheduled'],to:'assigned'},in_progress:{from:['assigned','rework'],to:'in_progress'},quality_check:{from:['in_progress'],to:'quality_check'},rework:{from:['quality_check'],to:'rework'}}[status];
        if(occurrenceTransition)await client.query(`UPDATE public.cleaning_occurrences SET status=$1 WHERE cleaning_job_id=$2 AND status=ANY($3::text[])`,[occurrenceTransition.to,old.id,occurrenceTransition.from]);
      }
      await audit(client,actor,`${family}.status_changed`,`${family}_job`,id,old,nextQ.rows[0],String(body.reason||'').slice(0,500));
      // Phase 6: customer-facing milestones (approval needed, processing started, ready, handed over / team assigned, started, done).
      const customerVisible=family==='laundry'?['awaiting_approval','washing','ready','released'].includes(status):['assigned','in_progress','completed'].includes(status);
      if(customerVisible) await enqueueNotification(client,{customerId:old.customer_id,template:`${family}_${status}`,eventType:`${family}.status_changed`,eventId:id,payload:{booking_id:old.booking_id,booking_number:old.booking_number,order_number:old.order_number,status},key:`${family}:${id}:status:${status}`});
      return nextQ.rows[0];
    });
    return json(res,200,{job:result});
  }
  const fulfilmentAssign=routeMatch(path,/^\/api\/ops\/fulfilment\/([0-9a-f-]+)\/assign$/i);
  if(method==='POST'&&fulfilmentAssign){
    requirePermission(actor,'fulfilment.manage');requirePermission(actor,'staff.manage');
    const staffId=requiredString(body.staff_id,'Staff member',64);
    const result=await transaction(async client=>{
      const f=await client.query(`SELECT f.*,o.order_number FROM public.fulfilment_legs f JOIN public.service_orders o ON o.id=f.service_order_id WHERE f.id=$1 FOR UPDATE OF f`,[fulfilmentAssign[1]]);
      if(!f.rowCount)throw new HttpError(404,'Fulfilment leg not found.');
      ensureBranchAccess(actor,f.rows[0].branch_id);
      if(!['scheduled','assigned'].includes(f.rows[0].status))throw new HttpError(409,'Fulfilment leg must be scheduled before it can be assigned.');
      const staff=await client.query(`SELECT id,status,branch_id,skills FROM public.staff_profiles WHERE id=$1 FOR UPDATE`,[staffId]);
      if(!staff.rowCount||staff.rows[0].status!=='active'||staff.rows[0].branch_id!==f.rows[0].branch_id)throw new HttpError(409,'Staff member is inactive or outside the fulfilment branch.');
      if(!(staff.rows[0].skills||[]).some(x=>['*','fulfilment','driver'].includes(x)))throw new HttpError(409,'Staff member lacks a recorded fulfilment qualification.');
      const r=await client.query(`UPDATE public.fulfilment_legs SET assigned_staff_id=$1,status='assigned',updated_at=now() WHERE id=$2 RETURNING *`,[staffId,f.rows[0].id]);
      await audit(client,actor,'fulfilment.assigned','fulfilment_leg',f.rows[0].id,f.rows[0],r.rows[0]);
      await enqueueNotification(client,{staffId,template:'fulfilment_assigned',eventType:'fulfilment.assigned',eventId:f.rows[0].id,payload:{order_number:f.rows[0].order_number,leg_type:f.rows[0].leg_type},key:`fulfilment:${f.rows[0].id}:assigned:${staffId}`});
      return r.rows[0];
    });
    return json(res,200,{fulfilment:result});
  }

  const fulfilmentRoute=routeMatch(path,/^\/api\/ops\/fulfilment\/([0-9a-f-]+)\/status$/i);
  if(method==='PATCH'&&fulfilmentRoute){
    requirePermission(actor,'fulfilment.manage');
    const id=fulfilmentRoute[1],status=requiredString(body.status,'Status',30);
    if(!['scheduled','assigned','en_route','arrived','handed_over','completed','failed','rescheduled','cancelled'].includes(status)) throw new HttpError(400,'Unsupported fulfilment status.');
    if(status==='failed'&&!String(body.exception_notes||body.reason||'').trim()) throw new HttpError(400,'A failure reason is required before marking fulfilment failed.');
    if(['cancelled','rescheduled'].includes(status)&&!String(body.reason||'').trim())throw new HttpError(400,'A reason is required before cancelling or rescheduling fulfilment.');
    let scheduledStart=null,scheduledEnd=null;
    if(['scheduled','rescheduled'].includes(status)){
      scheduledStart=requiredString(body.scheduled_start,'Scheduled start',50);
      if(!Number.isFinite(Date.parse(scheduledStart))||Date.parse(scheduledStart)<=Date.now()) throw new HttpError(400,'A valid future scheduled start is required.');
      if(body.scheduled_end){scheduledEnd=requiredString(body.scheduled_end,'Scheduled end',50);if(!Number.isFinite(Date.parse(scheduledEnd))||Date.parse(scheduledEnd)<=Date.parse(scheduledStart))throw new HttpError(400,'Scheduled end must be later than scheduled start.');}
    }
    const result=await transaction(async client=>{
      const oldQ=await client.query(`SELECT f.*,o.order_number,b.id AS booking_id,b.customer_id,b.booking_number FROM public.fulfilment_legs f JOIN public.service_orders o ON o.id=f.service_order_id JOIN public.bookings b ON b.id=o.booking_id WHERE f.id=$1 FOR UPDATE OF f`,[id]);
      if(!oldQ.rowCount) throw new HttpError(404,'Fulfilment leg not found.');
      const old=oldQ.rows[0];
      if(!actor.global_permissions.has('booking.read.all')){
        if(!actor.branch_ids.length||!old.branch_id||!actor.branch_ids.includes(old.branch_id)) throw new HttpError(403,'Fulfilment leg is outside your branch scope.');
      }
      if(actor.roles.includes('DRIVER')&&!actor.permissions.has('staff.manage')&&old.assigned_staff_id!==actor.staff_id)throw new HttpError(403,'Drivers can only update fulfilment legs assigned to their own staff profile.');
      if(!isFulfilmentTransitionAllowed(old.status,status)) throw new HttpError(409,`Invalid fulfilment transition: ${old.status} to ${status}.`);
      if(status==='assigned'&&!old.assigned_staff_id) throw new HttpError(409,'Assign a qualified staff member before marking this fulfilment leg assigned.');
      const r=await client.query(`UPDATE public.fulfilment_legs SET status=$1,updated_at=now(),completed_at=CASE WHEN $1='completed' THEN now() ELSE completed_at END,exception_code=CASE WHEN $1='failed' THEN $2 ELSE exception_code END,exception_notes=CASE WHEN $1='failed' THEN $3 ELSE exception_notes END,scheduled_start=CASE WHEN $1 IN ('scheduled','rescheduled') THEN $5::timestamptz ELSE scheduled_start END,scheduled_end=CASE WHEN $1 IN ('scheduled','rescheduled') THEN $6::timestamptz ELSE scheduled_end END WHERE id=$4 RETURNING *`,
        [status,body.exception_code||null,typeof body.exception_notes==='string'?body.exception_notes.slice(0,1000):String(body.reason||'').slice(0,1000),id,scheduledStart,scheduledEnd]);
      await audit(client,actor,'fulfilment.status_changed','fulfilment_leg',id,old,r.rows[0],String(body.reason||'').slice(0,500));
      const customerVisible=['en_route','arrived','handed_over','completed','failed','rescheduled'].includes(status);
      if(customerVisible) await enqueueNotification(client,{customerId:old.customer_id,template:`fulfilment_${status}`,eventType:'fulfilment.status_changed',eventId:id,payload:{booking_id:old.booking_id,booking_number:old.booking_number,order_number:old.order_number,leg_type:old.leg_type,status},key:`fulfilment:${id}:status:${status}`});
      return r.rows[0];
    });
    return json(res,200,{fulfilment:result});
  }

  throw new HttpError(404,'API route not found.','not_found');
}

async function processInAppOutbox(){
  try { await withOwnTransaction({kind:'system'},client=>client.query(`UPDATE public.notifications SET status='delivered',sent_at=COALESCE(sent_at,now()),attempts=attempts+1,updated_at=now() WHERE status='queued' AND channel='in_app' AND (next_attempt_at IS NULL OR next_attempt_at<=now())`)); }
  catch(error){ console.error('MGT in-app notification worker error:',error.message); }
}
const notificationWorker=setInterval(processInAppOutbox,10000);
notificationWorker.unref();

const server = createServer(async (req,res)=>{
  const requestId = randomUUID();
  res.setHeader('x-request-id', requestId);
  try { await handle(req,res,requestId); }
  catch(error) {
    const status=error instanceof HttpError?error.status:500;
    if(status===500&&!['22P02','22003','23505','23514','23503','42501'].includes(error.code)) console.error('MGT API error:',requestId,error);
    const mapped = error.code === '22P02' ? { status: 400, code: 'invalid_identifier', message: 'One or more supplied identifiers are invalid.' }
      : error.code === '22003' ? { status: 400, code: 'numeric_range', message: 'A supplied numeric value is outside the supported range.' }
      : error.code === '23505' ? { status: 409, code: 'conflict', message: 'A record with these details already exists.' }
      : error.code === '23514' ? { status: 409, code: 'business_rule', message: error.constraint ? 'The change breaks a data integrity rule.' : error.message }
      : error.code === '23503' ? { status: 409, code: 'reference_conflict', message: 'A referenced record is missing or cannot be changed.' }
      : error.code === '42501' ? { status: 403, code: 'forbidden', message: 'This action is not permitted for your account.' }
      : null;
    const finalStatus=mapped?.status||status;
    if(error.code==='42501')console.warn('MGT database authorization refusal:',requestId,error.message);
    // Security-relevant refusals are recorded even though the request transaction rolled back.
    if(finalStatus===403||(finalStatus===401&&cookieValue(req,COOKIE))){
      const actor=req.mgtActor||null;
      await securityAudit({actor,action:'security.access_denied',entityType:'api_request',details:{method:req.method,path:String(req.url||'').split('?')[0].slice(0,200),status:finalStatus,code:mapped?.code||error.code||'forbidden',db_error:error.code==='42501'?true:undefined},outcome:'denied',requestId});
    }
    if(res.headersSent){res.end();return;}
    json(res,finalStatus,{error:{code:mapped?.code||error.code||'internal_error',message:mapped?.message||(status===500?'The request could not be completed.':error.message),request_id:requestId}});
  }
});
try {
  await dbIdentityCheck();
  console.log('MGT runtime database identity verified.');
  server.listen(PORT,HOST,()=>console.log(`MGT API listening on http://${HOST}:${PORT}`));
} catch (error) {
  console.error('MGT API startup blocked:',error.message);
  await pool.end();
  process.exit(1);
}
process.on('SIGTERM',()=>{clearInterval(notificationWorker);server.close(()=>pool.end());});
process.on('SIGINT',()=>{clearInterval(notificationWorker);server.close(()=>pool.end());});
