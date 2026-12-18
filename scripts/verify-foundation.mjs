import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const required=['package.json','index.html','vite.config.ts','tsconfig.json','.env.example','.gitignore','docker-compose.yml','src/main.tsx','src/App.tsx','src/styles.css','database/bootstrap/000-create-mgt-roles.sh','database/bootstrap/001-create-migration-ledger.sql','database/maintenance/001-transition-existing-volume-roles.sql','database/maintenance/002-verify-mgt-role-privileges.sql','database/migrations/0001_foundation_metadata.sql','scripts/migrate.mjs','scripts/db-target.mjs','scripts/verify-migration-target.mjs','scripts/verify-isolation.mjs','docs/mgt-reconstruction/phase-00/PHASE-00-EXECUTIVE-SUMMARY.md'];
const missing=required.filter(f=>!fs.existsSync(path.join(root,f)));
for(const f of required) console.log(`${fs.existsSync(path.join(root,f))?'PASS':'FAIL'} ${f}`);
console.log(`
Foundation structure: ${required.length-missing.length}/${required.length} present.`);
if(missing.length) process.exit(1);
