import test from 'node:test';
import assert from 'node:assert/strict';
import { clientIp, healthBody, isSharedAddress, mockPaymentsAllowed, originHost, safeDecode, trimOldest } from '../server/lib/http-security.mjs';

const req = (xff, ip = '127.0.0.1') => ({ headers: xff ? { 'x-forwarded-for': xff } : {}, socket: { remoteAddress: ip } });

test('forwarded address is ignored unless the proxy is trusted', () => {
  assert.equal(clientIp(req('1.2.3.4'), false), '127.0.0.1');
  assert.equal(clientIp(req('6.6.6.6, 1.2.3.4'), true), '1.2.3.4');
});
test('loopback counts as a shared address', () => {
  assert.ok(isSharedAddress('::ffff:127.0.0.1'));
  assert.ok(!isSharedAddress('41.90.1.1'));
});
test('malformed cookie and origin values do not throw', () => {
  assert.equal(safeDecode('%E0%A4%A'), null);
  assert.equal(originHost('null'), null);
});
test('production hides health details and disables the mock payment callback', () => {
  assert.deepEqual(healthBody({ NODE_ENV: 'production' }, { database: 'x' }), { status: 'ok' });
  assert.equal(mockPaymentsAllowed({ NODE_ENV: 'production' }), false);
  assert.equal(mockPaymentsAllowed({ NODE_ENV: 'test' }), true);
});
test('rate-limit maps drop the oldest keys instead of resetting everyone', () => {
  const map = new Map([['a', 1], ['b', 2], ['c', 3]]);
  trimOldest(map, 2);
  assert.deepEqual([...map.keys()], ['b', 'c']);
});
