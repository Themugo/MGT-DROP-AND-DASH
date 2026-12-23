// Phase 8: request-level helpers kept free of database access so they can be unit tested.

/** Client address for rate limiting. X-Forwarded-For is honoured only behind a declared trusted proxy,
 *  and only its last entry (the one that proxy appended). */
export function clientIp(req, trustProxy) {
  if (trustProxy) {
    const last = String(req.headers['x-forwarded-for'] || '').split(',').pop().trim();
    if (last) return last.slice(0, 64);
  }
  return req.socket.remoteAddress || 'unknown';
}
export const isSharedAddress = ip => ip === 'unknown' || ip === '::1' || /^(::ffff:)?127\./.test(ip);
export function safeDecode(value) { try { return decodeURIComponent(value); } catch { return null; } }
export function originHost(origin) { try { return new URL(origin).host; } catch { return null; } }
export const mockPaymentsAllowed = env => env.NODE_ENV !== 'production' || env.MGT_ALLOW_MOCK_PAYMENTS === 'true';
export const healthBody = (env, row) => env.NODE_ENV === 'production'
  ? { status: 'ok' }
  : { status: 'ok', database: row.database, role: row.role, postgres_version: row.postgres_version };
export function trimOldest(map, max) { while (map.size > max) map.delete(map.keys().next().value); }
