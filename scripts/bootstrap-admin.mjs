import { randomBytes, scrypt as scryptCallback } from 'node:crypto';
import { promisify } from 'node:util';
import { Pool } from 'pg';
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
  // Phase 8 RLS: one-time bootstrap is a trusted operator action and runs in the transaction-local
  // system context. The setting disappears at COMMIT/ROLLBACK.
  await client.query(`SELECT set_config('mgt.context','system',true),set_config('mgt.change_reason','One-time local SUPER_ADMIN bootstrap',true)`);
  const existing=await client.query(`SELECT count(*)::int AS n FROM public.auth_users u JOIN public.staff_user_roles ur ON ur.staff_id=u.staff_id JOIN public.staff_roles r ON r.id=ur.role_id WHERE u.account_type='staff' AND r.code='SUPER_ADMIN'`);
  if(existing.rows[0].n>0) throw new Error('A SUPER_ADMIN account already exists. Bootstrap is one-time and will not create another.');
  const staff=await client.query(`INSERT INTO public.staff_profiles(display_name,email,status,employment_type) VALUES($1,$2,'active','employee') RETURNING id`,[name,email]);
  const user=await client.query(`INSERT INTO public.auth_users(email,password_hash,account_type,staff_id,status) VALUES($1,$2,'staff',$3,'active') RETURNING id`,[email,hash,staff.rows[0].id]);
  await client.query(`UPDATE public.staff_profiles SET auth_subject=$1 WHERE id=$2`,[user.rows[0].id,staff.rows[0].id]);
  const role=await client.query(`SELECT id FROM public.staff_roles WHERE code='SUPER_ADMIN'`);
  if(!role.rowCount) throw new Error('SUPER_ADMIN role seed is missing; apply migrations first.');
  await client.query(`INSERT INTO public.staff_user_roles(staff_id,role_id,granted_by) VALUES($1,$2,$3)`,[staff.rows[0].id,role.rows[0].id,user.rows[0].id]);
  await client.query(`INSERT INTO public.audit_events(actor_type,actor_reference,action,entity_type,entity_id,after_state,reason) VALUES('system',$1,'bootstrap.super_admin.created','staff_profile',$2,$3::jsonb,'One-time local bootstrap')`,[user.rows[0].id,staff.rows[0].id,JSON.stringify({email})]);
  await client.query('COMMIT');
  console.log(`Created initial MGT SUPER_ADMIN account for ${email}. Remove bootstrap variables from your shell.`);
 }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
}finally{await pool.end();}
