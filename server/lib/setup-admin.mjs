// First-administrator creation, shared by scripts/bootstrap-admin.mjs and the one-time web setup.
// The caller owns the transaction.
import { createHash, timingSafeEqual } from 'node:crypto';

export const setupTokenConfigured = env => String(env.MGT_SETUP_TOKEN || '').length >= 24;
export function setupTokenMatches(env, supplied) {
  if (!setupTokenConfigured(env)) return false;
  const digest = v => createHash('sha256').update(String(v ?? '')).digest();
  return timingSafeEqual(digest(env.MGT_SETUP_TOKEN), digest(supplied));
}
export async function superAdminExists(client) {
  await client.query(`SELECT set_config('mgt.context','system',true),set_config('mgt.change_reason','One-time SUPER_ADMIN setup',true)`);
  const r = await client.query(`SELECT count(*)::int AS n FROM public.auth_users u JOIN public.staff_user_roles ur ON ur.staff_id=u.staff_id JOIN public.staff_roles r ON r.id=ur.role_id WHERE u.account_type='staff' AND r.code='SUPER_ADMIN'`);
  return r.rows[0].n > 0;
}
/** Returns false, writing nothing, when an administrator already exists. */
export async function createSuperAdmin(client, { name, email, passwordHash, reason }) {
  // Serialises concurrent setup attempts until this transaction ends.
  await client.query(`SELECT pg_advisory_xact_lock(hashtext('mgt:super-admin-setup'))`);
  if (await superAdminExists(client)) return false;
  const role = await client.query(`SELECT id FROM public.staff_roles WHERE code='SUPER_ADMIN'`);
  if (!role.rowCount) throw new Error('SUPER_ADMIN role seed is missing; apply migrations first.');
  const staff = await client.query(`INSERT INTO public.staff_profiles(display_name,email,status,employment_type) VALUES($1,$2,'active','employee') RETURNING id`, [name, email]);
  const user = await client.query(`INSERT INTO public.auth_users(email,password_hash,account_type,staff_id,status) VALUES($1,$2,'staff',$3,'active') RETURNING id`, [email, passwordHash, staff.rows[0].id]);
  await client.query(`UPDATE public.staff_profiles SET auth_subject=$1 WHERE id=$2`, [user.rows[0].id, staff.rows[0].id]);
  await client.query(`INSERT INTO public.staff_user_roles(staff_id,role_id,granted_by) VALUES($1,$2,$3)`, [staff.rows[0].id, role.rows[0].id, user.rows[0].id]);
  await client.query(`INSERT INTO public.audit_events(actor_type,actor_reference,action,entity_type,entity_id,after_state,reason) VALUES('system',$1,'bootstrap.super_admin.created','staff_profile',$2,$3::jsonb,$4)`, [user.rows[0].id, staff.rows[0].id, JSON.stringify({ email }), reason]);
  return true;
}
