import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Every /api path the browser code calls must have a matching server route (paths only, not behaviour).
const read = f => fs.readFileSync(f, 'utf8');
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(d, e.name)] : []);
const server = [read('server/index.mjs'), ...walk('server/lib').map(read), ...fs.readdirSync('server/lib').map(f => read(`server/lib/${f}`))].join('\n');
const literals = new Set([...server.matchAll(/['"](\/api\/[\w\-/.]+)['"]/g)].map(m => m[1]));
const patterns = [...server.matchAll(/\/(\^\\\/api(?:\\.|\[[^\]]*\]|[^/\n])+)\/[a-z]*/g)].map(m => new RegExp(m[1]));

test('frontend API paths exist on the server', () => {
  const missing = [];
  for (const file of walk('src')) for (const m of read(file).matchAll(/[`'"](\/api\/[^`'"?\s]*)/g)) {
    const call = m[1];
    const samples = ['00000000-0000-0000-0000-000000000000', 'laundry', 'accept'].map(v => call.replace(/\$\{([^}]*)\}/g, (_, name) => name === 'family' ? 'laundry' : v).replace(/\$\{.*$/, ''));
    if (!samples.some(s => literals.has(s) || patterns.some(r => r.test(s)))) missing.push(`${file}: ${call}`);
  }
  assert.deepEqual(missing, []);
});
