// Writes a .env for running MGT on this computer. Never overwrites an existing file.
import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';

if (existsSync('.env')) { console.log('.env already exists; nothing changed. Add MGT_SETUP_TOKEN (24+ characters) to it if missing.'); process.exit(0); }
const secret = () => randomBytes(18).toString('hex');
const [bootstrap, migration, runtime, token] = [secret(), secret(), secret(), secret()];
const at = '127.0.0.1:55432/mgt_drop_dash';
writeFileSync('.env', `NODE_ENV=development
MGT_DB_BOOTSTRAP_PASSWORD=${bootstrap}
MGT_DB_MIGRATION_PASSWORD=${migration}
MGT_DB_RUNTIME_PASSWORD=${runtime}
DATABASE_URL=postgresql://mgt_migrator:${migration}@${at}
MGT_DATABASE_NAME=mgt_drop_dash
MGT_DATABASE_HOST=127.0.0.1
MGT_DATABASE_PORT=55432
MGT_RUNTIME_DATABASE_URL=postgresql://mgt_app:${runtime}@${at}
MGT_SETUP_TOKEN=${token}
`, { mode: 0o600 });
console.log(`Created .env. Your one-time setup code is:\n\n  ${token}\n`);
