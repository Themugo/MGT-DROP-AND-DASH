import { randomBytes, scrypt as scryptCallback } from 'node:crypto';
import { promisify } from 'node:util';
import { Pool } from 'pg';
import { createSuperAdmin } from '../server/lib/setup-admin.mjs';
const scrypt=promisify(scryptCallback);
const email=String(process.env.MGT_INITIAL_ADMIN_EMAIL||'').trim().toLowerCase();
const password=String(process.env.MGT_INITIAL_ADMIN_PASSWORD||'');
const name=String(process.env.MGT_INITIAL_ADMIN_NAME||'').trim();
if(!email||!password||!name) throw new Error('Set MGT_INITIAL_ADMIN_EMAIL, MGT_INITIAL_ADMIN_PASSWORD (12+ chars), and MGT_INITIAL_ADMIN_NAME in the local shell.');
if(password.length<12) throw new Error('Initial administrator password must be at least 12 characters.');
const raw=process.env.MGT_RUNTIME_DATABASE_URL;
if(!raw) throw new Error('MGT_RUNTIME_DATABASE_URL is required.');
const u=new URL(raw);
if(u.hostname!=='127.0.0.1'||u.port!=='55432'||u.pathname!=='/mgt_drop_dash'||decodeURIComponent(u.username)!=='mgt_app') throw new Error('Refusing database target other than mgt_app@127.0.0.1:55432/mgt_drop_dash.');
const pool=new Pool({connectionString:raw,max:1});
try{
 const ident=await pool.query(`SELECT current_user,current_database(),current_setting('server_version_num')::int AS version_num,inet_server_port() AS port,inet_server_addr()::text AS address,(SELECT rolsuper FROM pg_roles WHERE rolname=current_user) AS superuser,(SELECT rolcreatedb FROM pg_roles WHERE rolname=current_user) AS createdb,(SELECT rolcreaterole FROM pg_roles WHERE rolname=current_user) AS createrole,(SELECT rolbypassrls FROM pg_roles WHERE rolname=current_user) AS bypassrls`);
 const v=ident.rows[0];
 if(v.current_user!=='mgt_app'||v.current_database!=='mgt_drop_dash'||v.version_num<170000||v.version_num>=180000||v.port!==5432) throw new Error('Connected database identity/version does not match MGT PostgreSQL 17 runtime.');
 const salt=randomBytes(16).toString('hex');
 const key=await scrypt(password,salt,64);
 const hash=`scrypt$${salt}$${Buffer.from(key).toString('hex')}`;
 const client=await pool.connect();
 try{
  await client.query('BEGIN');
  // Runs in the transaction-local system context (see server/lib/setup-admin.mjs).
  if(!(await createSuperAdmin(client,{name,email,passwordHash:hash,reason:'One-time local bootstrap'}))) throw new Error('A SUPER_ADMIN account already exists. Bootstrap is one-time and will not create another.');
  await client.query('COMMIT');
  console.log(`Created initial MGT SUPER_ADMIN account for ${email}. Remove bootstrap variables from your shell.`);
 }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
}finally{await pool.end();}
