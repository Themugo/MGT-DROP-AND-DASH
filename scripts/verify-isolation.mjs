import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const failures = [];
const checks = [];
const pass = (name, detail = '') => checks.push({ name, status: 'PASS', detail });
const fail = (name, detail) => { checks.push({ name, status: 'FAIL', detail }); failures.push(name); };

if (path.basename(root) === 'MGT-DROP-AND-DASH') pass('Independent MGT root', root); else fail('Independent MGT root', `Unexpected root: ${root}`);

const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
if (pkg.name === 'mgt-drop-dash') pass('Independent package identity'); else fail('Independent package identity', pkg.name);

const activeFiles = ['package.json','vite.config.ts','.env.example','docker-compose.yml','index.html'];
for (const rel of ['src','database','scripts','infrastructure','public','tests']) {
  const walk = dir => { for (const ent of fs.readdirSync(path.join(root,dir), {withFileTypes:true})) { const relp=path.join(dir,ent.name); if(ent.isDirectory()) walk(relp); else activeFiles.push(relp); } };
  if (fs.existsSync(path.join(root, rel))) walk(rel);
}
const forbidden = [/cvjmfplhdlfvqnnmzqcp/i, /toplinefloorandwaterproofing\.co\.ke/i, /TOPLINE/i];
let contamination = [];
for (const rel of activeFiles) {
  if (rel === 'scripts/verify-isolation.mjs') continue; // This verifier necessarily contains the forbidden-pattern literals.
  const body = fs.readFileSync(path.join(root, rel), 'utf8');
  for (const pattern of forbidden) if (pattern.test(body)) contamination.push(`${rel}: ${pattern}`);
}
if (!contamination.length) pass('No donor identity in active configuration/source'); else fail('No donor identity in active configuration/source', contamination.join('; '));

if (fs.existsSync(path.join(root,'.env'))) {
  try { execFileSync('git',['check-ignore','-q','.env'],{cwd:root}); pass('Local .env is git-ignored'); }
  catch { fail('Local .env is git-ignored', '.env exists but is not ignored'); }
} else pass('No local secret file included in foundation package');

if (fs.existsSync(path.join(root,'database/migrations')) && fs.existsSync(path.join(root,'database/bootstrap'))) pass('Independent database migration structure'); else fail('Independent database migration structure');

const compose = fs.readFileSync(path.join(root,'docker-compose.yml'),'utf8');
if (compose.includes('mgt_drop_dash') && compose.includes('127.0.0.1:55432:5432') && compose.includes('postgres:17')) pass('Local PostgreSQL is MGT-namespaced and loopback-bound'); else fail('Local PostgreSQL is MGT-namespaced and loopback-bound');

try {
  const top = execFileSync('git',['rev-parse','--show-toplevel'],{cwd:root,encoding:'utf8'}).trim();
  if (path.resolve(top) === root) pass('Independent Git repository', top); else fail('Independent Git repository', top);
} catch { fail('Independent Git repository', 'Git repository not initialized'); }


try {
  const remotes = execFileSync('git', ['remote'], { cwd: root, encoding: 'utf8' }).trim();
  if (!remotes) pass('No Git remotes configured'); else fail('No Git remotes configured', remotes);
} catch { fail('No Git remotes configured', 'Unable to inspect Git remotes'); }

try {
  const tracked = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).split(/\r?\n/).filter(Boolean);
  const prohibited = tracked.filter(file => file === '.env' || file.startsWith('.env.') && file !== '.env.example' ||
    file.startsWith('node_modules/') || file.startsWith('dist/') || /\.(dump|sql\.gz|backup)$/i.test(file));
  if (!prohibited.length) pass('No tracked environment secrets, dependency tree or database dumps');
  else fail('No tracked environment secrets, dependency tree or database dumps', prohibited.join('; '));
} catch { fail('No tracked environment secrets, dependency tree or database dumps', 'Unable to inspect tracked files'); }

for (const item of checks) console.log(`${item.status.padEnd(4)} ${item.name}${item.detail ? ` — ${item.detail}` : ''}`);
console.log(`
Isolation result: ${checks.filter(x=>x.status==='PASS').length}/${checks.length} passed; ${failures.length} failed.`);
if (failures.length) process.exit(1);
