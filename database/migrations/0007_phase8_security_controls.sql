-- MGT Phase 8: security, customer isolation, RLS, routine privileges and audit integrity.
--
-- Additive only. No business, customer, financial, staff or audit row is updated, deleted or
-- rewritten. Historical migrations 0001-0006 are not modified. The migration runner applies this
-- file inside one transaction (BEGIN ... COMMIT); any failure rolls the whole file back.
--
-- Identity model (see docs/mgt-reconstruction/security-permissions/rls-policy-inventory.md):
--   The API connects as the single restricted role mgt_app through a pool. For every request it
--   opens a transaction and sets TRANSACTION-LOCAL settings (set_config(..., true)):
--     mgt.context      none|anonymous|customer|staff|auth|integration|system
--     mgt.user_id      authenticated auth_users.id
--     mgt.customer_id  customer id resolved from the session (never from the request body)
--     mgt.staff_id     staff profile id resolved from the session
--     mgt.staff_scope  'global' when the staff member holds any role assignment with no branch
--     mgt.branch_ids   '{uuid,...}' branch ids from trusted staff_user_roles / staff_profiles
--   Settings vanish at COMMIT/ROLLBACK, so pooled connections never inherit an identity.
--   With no context every policy below denies access (fail closed).
--   RLS is defence in depth beneath the API's authorization checks; it does not replace them.
--
-- FORCE ROW LEVEL SECURITY is deliberately NOT enabled: all tables are owned by mgt_migrator,
-- which is never used by the runtime (server/index.mjs refuses any role but mgt_app) and must keep
-- the ability to run reviewed data migrations and logical backups. mgt_app is not the owner, so
-- RLS always applies to it.
--
-- Rollback / recovery: see docs/mgt-reconstruction/security-permissions/migration-report.md.
-- The reverse script is database/rollback/0007_phase8_security_controls.rollback.sql.

-- ---------------------------------------------------------------- 1. audit record enrichment
ALTER TABLE public.audit_events
  ADD COLUMN IF NOT EXISTS actor_roles text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS branch_id uuid,
  ADD COLUMN IF NOT EXISTS outcome text NOT NULL DEFAULT 'success';
ALTER TABLE public.audit_events DROP CONSTRAINT IF EXISTS audit_events_outcome_check;
ALTER TABLE public.audit_events ADD CONSTRAINT audit_events_outcome_check CHECK (outcome IN ('success','denied','failed'));
CREATE INDEX IF NOT EXISTS audit_events_action_created_idx ON public.audit_events(action, created_at DESC);
CREATE INDEX IF NOT EXISTS audit_events_correlation_idx ON public.audit_events(correlation_id) WHERE correlation_id IS NOT NULL;
COMMENT ON COLUMN public.audit_events.actor_roles IS 'Role codes held by the authenticated actor when the event was recorded.';
COMMENT ON COLUMN public.audit_events.outcome IS 'success, denied (authorization refusal) or failed (e.g. failed login).';

-- ---------------------------------------------------------------- 2. explicit refund authorization
-- Extends the existing canonical catalogue (no parallel RBAC). finance.manage still allows a
-- refund REQUEST; approving one additionally needs refund.approve and a different staff identity.
INSERT INTO public.staff_permissions(code, description)
VALUES ('refund.approve','Approve customer refund requests raised by another staff member (maker-checker)')
ON CONFLICT (code) DO NOTHING;
INSERT INTO public.staff_role_permissions(role_id, permission_code)
SELECT r.id, 'refund.approve' FROM public.staff_roles r
WHERE r.code IN ('SUPER_ADMIN','BUSINESS_ADMIN','FINANCE_OFFICER')
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------- 3. identity context helpers
CREATE OR REPLACE FUNCTION public.mgt_ctx() RETURNS text
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog AS $$
  SELECT coalesce(nullif(pg_catalog.current_setting('mgt.context', true), ''), 'none')
$$;
CREATE OR REPLACE FUNCTION public.mgt_ctx_uuid(setting_name text) RETURNS uuid
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog AS $$
  SELECT nullif(pg_catalog.current_setting(setting_name, true), '')::uuid
$$;
CREATE OR REPLACE FUNCTION public.mgt_ctx_customer_id() RETURNS uuid
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog, public AS $$ SELECT public.mgt_ctx_uuid('mgt.customer_id') $$;
CREATE OR REPLACE FUNCTION public.mgt_ctx_user_id() RETURNS uuid
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog, public AS $$ SELECT public.mgt_ctx_uuid('mgt.user_id') $$;
CREATE OR REPLACE FUNCTION public.mgt_ctx_staff_id() RETURNS uuid
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog, public AS $$ SELECT public.mgt_ctx_uuid('mgt.staff_id') $$;
CREATE OR REPLACE FUNCTION public.mgt_ctx_staff_global() RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog, public AS $$
  SELECT public.mgt_ctx() = 'staff' AND coalesce(pg_catalog.current_setting('mgt.staff_scope', true), '') = 'global'
$$;
CREATE OR REPLACE FUNCTION public.mgt_ctx_branch_ids() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog AS $$
  SELECT coalesce(nullif(pg_catalog.current_setting('mgt.branch_ids', true), ''), '{}')::uuid[]
$$;
-- Staff branch ceiling: global staff see every branch; branch staff see their branches plus rows
-- not yet bound to a branch (e.g. an unconfirmed collection booking awaiting a branch slot).
CREATE OR REPLACE FUNCTION public.mgt_staff_branch_visible(target_branch uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog, public AS $$
  SELECT public.mgt_ctx() = 'staff'
     AND (public.mgt_ctx_staff_global() OR target_branch IS NULL OR target_branch = ANY(public.mgt_ctx_branch_ids()))
$$;

-- ---------------------------------------------------------------- 4. integrity triggers
-- 4a. Restrict which columns a customer-context UPDATE may change (mass-assignment defence).
CREATE OR REPLACE FUNCTION public.mgt_guard_context_columns()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE
  allowed text[] := TG_ARGV[1:array_length(TG_ARGV,1)];
  old_row jsonb; new_row jsonb;
BEGIN
  IF public.mgt_ctx() <> TG_ARGV[0] THEN RETURN NEW; END IF;
  old_row := to_jsonb(OLD) - allowed;
  new_row := to_jsonb(NEW) - allowed;
  IF old_row IS DISTINCT FROM new_row THEN
    RAISE EXCEPTION 'This change is not permitted for the % context on %', TG_ARGV[0], TG_TABLE_NAME USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

-- 4b. Ownership can never be reassigned outside the trusted system context.
CREATE OR REPLACE FUNCTION public.mgt_prevent_owner_reassignment()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
BEGIN
  IF public.mgt_ctx() <> 'system' AND to_jsonb(NEW)->'customer_id' IS DISTINCT FROM to_jsonb(OLD)->'customer_id' THEN
    RAISE EXCEPTION 'Record ownership cannot be reassigned' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

-- 4c. Issued invoices: money, currency, ownership and numbering are immutable; void is final.
CREATE OR REPLACE FUNCTION public.mgt_guard_invoice_integrity()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW.subtotal IS DISTINCT FROM OLD.subtotal OR NEW.fees IS DISTINCT FROM OLD.fees OR NEW.tax IS DISTINCT FROM OLD.tax
     OR NEW.total IS DISTINCT FROM OLD.total OR NEW.currency IS DISTINCT FROM OLD.currency
     OR NEW.customer_id IS DISTINCT FROM OLD.customer_id OR NEW.service_order_id IS DISTINCT FROM OLD.service_order_id
     OR NEW.invoice_number IS DISTINCT FROM OLD.invoice_number OR NEW.issued_at IS DISTINCT FROM OLD.issued_at THEN
    RAISE EXCEPTION 'Issued invoice amounts, currency, ownership and numbering cannot be changed; issue a credit or void and reissue' USING ERRCODE = '42501';
  END IF;
  IF OLD.status = 'void' AND NEW.status IS DISTINCT FROM 'void' THEN
    RAISE EXCEPTION 'A void invoice cannot be reopened' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

-- 4d. Payments: the captured amount, currency, owner, links and provider reference are immutable.
CREATE OR REPLACE FUNCTION public.mgt_guard_payment_integrity()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW.amount IS DISTINCT FROM OLD.amount OR NEW.currency IS DISTINCT FROM OLD.currency
     OR NEW.customer_id IS DISTINCT FROM OLD.customer_id OR NEW.service_order_id IS DISTINCT FROM OLD.service_order_id
     OR NEW.invoice_id IS DISTINCT FROM OLD.invoice_id OR NEW.provider IS DISTINCT FROM OLD.provider
     OR NEW.idempotency_key IS DISTINCT FROM OLD.idempotency_key
     OR (OLD.provider_reference IS NOT NULL AND NEW.provider_reference IS DISTINCT FROM OLD.provider_reference) THEN
    RAISE EXCEPTION 'Payment amount, currency, ownership, links and provider reference are immutable' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

-- 4e. Refunds: never exceed captured funds (all open/settled refunds counted), immutable amount,
--     controlled transitions, and approver must differ from requester (maker-checker).
CREATE OR REPLACE FUNCTION public.mgt_guard_refund_integrity()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE
  payment_row record;
  committed numeric(14,2);
  active_states text[] := ARRAY['requested','approved','processing','succeeded'];
  allowed_next text[];
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.amount IS DISTINCT FROM OLD.amount OR NEW.payment_id IS DISTINCT FROM OLD.payment_id
       OR NEW.requested_by IS DISTINCT FROM OLD.requested_by THEN
      RAISE EXCEPTION 'Refund amount, payment and requester are immutable' USING ERRCODE = '42501';
    END IF;
    IF OLD.approved_by IS NOT NULL AND NEW.approved_by IS DISTINCT FROM OLD.approved_by THEN
      RAISE EXCEPTION 'Refund approver cannot be changed after approval' USING ERRCODE = '42501';
    END IF;
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      allowed_next := CASE OLD.status
        WHEN 'requested' THEN ARRAY['approved','rejected']
        WHEN 'approved' THEN ARRAY['processing','failed']
        WHEN 'processing' THEN ARRAY['succeeded','failed']
        ELSE ARRAY[]::text[] END;
      IF NOT (NEW.status = ANY(allowed_next)) THEN
        RAISE EXCEPTION 'Invalid refund status transition: % -> %', OLD.status, NEW.status USING ERRCODE = '23514';
      END IF;
    END IF;
  ELSIF NEW.status <> 'requested' THEN
    RAISE EXCEPTION 'Refunds must start as requested' USING ERRCODE = '23514';
  END IF;
  IF NEW.status = 'approved' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'approved') THEN
    IF NEW.approved_by IS NULL OR NEW.approved_by IS NOT DISTINCT FROM NEW.requested_by THEN
      RAISE EXCEPTION 'Refund approval requires a staff member other than the requester' USING ERRCODE = '42501';
    END IF;
  END IF;
  SELECT id, amount, status INTO payment_row FROM public.payments WHERE id = NEW.payment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Refund payment not found' USING ERRCODE = '23503'; END IF;
  IF TG_OP = 'INSERT' AND payment_row.status <> 'succeeded' THEN
    RAISE EXCEPTION 'Only a settled payment can be refunded' USING ERRCODE = '23514';
  END IF;
  IF NEW.status = ANY(active_states) THEN
    SELECT coalesce(sum(r.amount), 0) INTO committed FROM public.refunds r
    WHERE r.payment_id = NEW.payment_id AND r.status = ANY(active_states) AND r.id IS DISTINCT FROM NEW.id;
    IF committed + NEW.amount > payment_row.amount THEN
      RAISE EXCEPTION 'Refunds would exceed the captured payment amount' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- 4f. Provider callback inbox: identity and payload hash are immutable once received.
CREATE OR REPLACE FUNCTION public.mgt_guard_provider_event_integrity()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW.provider IS DISTINCT FROM OLD.provider OR NEW.provider_event_id IS DISTINCT FROM OLD.provider_event_id
     OR NEW.payment_id IS DISTINCT FROM OLD.payment_id OR NEW.event_type IS DISTINCT FROM OLD.event_type
     OR NEW.payload_hash IS DISTINCT FROM OLD.payload_hash OR NEW.received_at IS DISTINCT FROM OLD.received_at THEN
    RAISE EXCEPTION 'Provider events are append-only apart from processing status' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

-- 4g. Database-level audit of role, permission, branch-membership and account-status changes,
--     including changes made directly in SQL outside the API.
CREATE OR REPLACE FUNCTION public.mgt_audit_security_change()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE
  action_name text; entity_type_name text; entity uuid; before_state jsonb; after_state jsonb; branch uuid;
BEGIN
  IF TG_TABLE_NAME = 'staff_user_roles' THEN
    entity_type_name := 'staff_profile';
    entity := coalesce(NEW.staff_id, OLD.staff_id);
    branch := coalesce(NEW.branch_id, OLD.branch_id);
    action_name := CASE TG_OP WHEN 'INSERT' THEN 'staff.role_granted' WHEN 'DELETE' THEN 'staff.role_revoked' ELSE 'staff.role_changed' END;
  ELSIF TG_TABLE_NAME = 'staff_role_permissions' THEN
    entity_type_name := 'staff_role';
    entity := coalesce(NEW.role_id, OLD.role_id);
    action_name := CASE TG_OP WHEN 'INSERT' THEN 'rbac.permission_granted' WHEN 'DELETE' THEN 'rbac.permission_revoked' ELSE 'rbac.permission_changed' END;
  ELSIF TG_TABLE_NAME = 'staff_profiles' THEN
    entity_type_name := 'staff_profile';
    entity := NEW.id; branch := NEW.branch_id;
    IF NEW.status IS DISTINCT FROM OLD.status THEN action_name := 'staff.status_changed';
    ELSIF NEW.branch_id IS DISTINCT FROM OLD.branch_id THEN action_name := 'staff.branch_changed';
    ELSE RETURN NULL; END IF;
    before_state := jsonb_build_object('status', OLD.status, 'branch_id', OLD.branch_id);
    after_state := jsonb_build_object('status', NEW.status, 'branch_id', NEW.branch_id);
  ELSIF TG_TABLE_NAME = 'auth_users' THEN
    IF NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NULL; END IF;
    entity_type_name := 'auth_user'; entity := NEW.id; action_name := 'auth.account_status_changed';
    before_state := jsonb_build_object('status', OLD.status);
    after_state := jsonb_build_object('status', NEW.status);
  ELSE
    RETURN NULL;
  END IF;
  IF before_state IS NULL AND TG_OP <> 'INSERT' THEN before_state := to_jsonb(OLD); END IF;
  IF after_state IS NULL AND TG_OP <> 'DELETE' THEN after_state := to_jsonb(NEW); END IF;
  INSERT INTO public.audit_events(actor_type, actor_reference, action, entity_type, entity_id, before_state, after_state, reason, branch_id, correlation_id)
  VALUES ('system', coalesce(public.mgt_ctx_user_id()::text, 'db:' || session_user), action_name, entity_type_name, entity,
          before_state, coalesce(after_state, '{}'::jsonb) || jsonb_build_object('db_role', current_user, 'context', public.mgt_ctx()),
          coalesce(nullif(pg_catalog.current_setting('mgt.change_reason', true), ''), 'Security-relevant change recorded by database trigger'),
          branch, public.mgt_ctx_uuid('mgt.request_id'));
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS staff_user_roles_security_audit ON public.staff_user_roles;
CREATE TRIGGER staff_user_roles_security_audit AFTER INSERT OR UPDATE OR DELETE ON public.staff_user_roles
  FOR EACH ROW EXECUTE FUNCTION public.mgt_audit_security_change();
DROP TRIGGER IF EXISTS staff_role_permissions_security_audit ON public.staff_role_permissions;
CREATE TRIGGER staff_role_permissions_security_audit AFTER INSERT OR UPDATE OR DELETE ON public.staff_role_permissions
  FOR EACH ROW EXECUTE FUNCTION public.mgt_audit_security_change();
DROP TRIGGER IF EXISTS staff_profiles_security_audit ON public.staff_profiles;
CREATE TRIGGER staff_profiles_security_audit AFTER UPDATE OF status, branch_id ON public.staff_profiles
  FOR EACH ROW EXECUTE FUNCTION public.mgt_audit_security_change();
DROP TRIGGER IF EXISTS auth_users_security_audit ON public.auth_users;
CREATE TRIGGER auth_users_security_audit AFTER UPDATE OF status ON public.auth_users
  FOR EACH ROW EXECUTE FUNCTION public.mgt_audit_security_change();

DROP TRIGGER IF EXISTS invoices_integrity_guard ON public.invoices;
CREATE TRIGGER invoices_integrity_guard BEFORE UPDATE ON public.invoices FOR EACH ROW EXECUTE FUNCTION public.mgt_guard_invoice_integrity();
DROP TRIGGER IF EXISTS payments_integrity_guard ON public.payments;
CREATE TRIGGER payments_integrity_guard BEFORE UPDATE ON public.payments FOR EACH ROW EXECUTE FUNCTION public.mgt_guard_payment_integrity();
DROP TRIGGER IF EXISTS refunds_integrity_guard ON public.refunds;
CREATE TRIGGER refunds_integrity_guard BEFORE INSERT OR UPDATE ON public.refunds FOR EACH ROW EXECUTE FUNCTION public.mgt_guard_refund_integrity();
DROP TRIGGER IF EXISTS payment_provider_events_integrity_guard ON public.payment_provider_events;
CREATE TRIGGER payment_provider_events_integrity_guard BEFORE UPDATE ON public.payment_provider_events FOR EACH ROW EXECUTE FUNCTION public.mgt_guard_provider_event_integrity();

-- Maker-checker also as a declarative constraint for new and changed rows (NOT VALID keeps
-- historical rows untouched; it is enforced for every INSERT/UPDATE from now on).
ALTER TABLE public.refunds DROP CONSTRAINT IF EXISTS refunds_approver_differs_chk;
ALTER TABLE public.refunds ADD CONSTRAINT refunds_approver_differs_chk
  CHECK (approved_by IS NULL OR requested_by IS NULL OR approved_by <> requested_by) NOT VALID;

-- Owner reassignment guard on every customer-owned table that carries customer_id.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['customer_addresses','quotes','bookings','service_orders','invoices','payments','notifications',
    'support_tickets','complaints','customer_reviews','cleaning_contracts','cleaning_recurring_schedules','auth_users'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', t || '_owner_guard', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.mgt_prevent_owner_reassignment()', t || '_owner_guard', t);
  END LOOP;
END $$;

-- Customer-context column allow-lists. Trigger names start with zz_ so they run after the
-- existing BEFORE triggers (e.g. capacity bookkeeping) and see the final row.
DROP TRIGGER IF EXISTS zz_customers_customer_columns ON public.customers;
CREATE TRIGGER zz_customers_customer_columns BEFORE UPDATE ON public.customers FOR EACH ROW
  EXECUTE FUNCTION public.mgt_guard_context_columns('customer','display_name','phone','communication_preferences','updated_at');
DROP TRIGGER IF EXISTS zz_customer_addresses_customer_columns ON public.customer_addresses;
CREATE TRIGGER zz_customer_addresses_customer_columns BEFORE UPDATE ON public.customer_addresses FOR EACH ROW
  EXECUTE FUNCTION public.mgt_guard_context_columns('customer','label','address','zone_id','access_instructions','is_default','updated_at');
DROP TRIGGER IF EXISTS zz_quotes_customer_columns ON public.quotes;
CREATE TRIGGER zz_quotes_customer_columns BEFORE UPDATE ON public.quotes FOR EACH ROW
  EXECUTE FUNCTION public.mgt_guard_context_columns('customer','status','updated_at');
DROP TRIGGER IF EXISTS zz_bookings_customer_columns ON public.bookings;
CREATE TRIGGER zz_bookings_customer_columns BEFORE UPDATE ON public.bookings FOR EACH ROW
  EXECUTE FUNCTION public.mgt_guard_context_columns('customer','status','capacity_slot_id','capacity_reserved','requested_start','requested_end','updated_at');
DROP TRIGGER IF EXISTS zz_notifications_customer_columns ON public.notifications;
CREATE TRIGGER zz_notifications_customer_columns BEFORE UPDATE ON public.notifications FOR EACH ROW
  EXECUTE FUNCTION public.mgt_guard_context_columns('customer','read_at','updated_at');
DROP TRIGGER IF EXISTS zz_support_tickets_customer_columns ON public.support_tickets;
CREATE TRIGGER zz_support_tickets_customer_columns BEFORE UPDATE ON public.support_tickets FOR EACH ROW
  EXECUTE FUNCTION public.mgt_guard_context_columns('customer','status','updated_at');
DROP TRIGGER IF EXISTS zz_auth_users_customer_columns ON public.auth_users;
CREATE TRIGGER zz_auth_users_customer_columns BEFORE UPDATE ON public.auth_users FOR EACH ROW
  EXECUTE FUNCTION public.mgt_guard_context_columns('customer','password_hash','password_changed_at','updated_at');
DROP TRIGGER IF EXISTS zz_auth_sessions_customer_columns ON public.auth_sessions;
CREATE TRIGGER zz_auth_sessions_customer_columns BEFORE UPDATE ON public.auth_sessions FOR EACH ROW
  EXECUTE FUNCTION public.mgt_guard_context_columns('customer','revoked_at','last_seen_at');

-- ---------------------------------------------------------------- 5. least-privilege grants
-- The application never deletes rows; history is preserved by status changes.
REVOKE DELETE, TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM mgt_app;
-- The RBAC catalogue is changed only through reviewed migrations.
REVOKE INSERT, UPDATE ON public.staff_roles, public.staff_permissions, public.staff_role_permissions FROM mgt_app;
-- Role assignment is not an API capability; INSERT is kept only for the one-time bootstrap
-- script and is restricted to the system context by RLS below.
REVOKE UPDATE ON public.staff_user_roles FROM mgt_app;
-- Unused by the runtime.
REVOKE INSERT, UPDATE ON public.api_idempotency_keys FROM mgt_app;
REVOKE UPDATE ON public.payment_provider_events FROM mgt_app;
GRANT UPDATE (processing_status, processed_at, rejection_reason) ON public.payment_provider_events TO mgt_app;

-- ---------------------------------------------------------------- 6. routine privileges
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM mgt_app;
ALTER DEFAULT PRIVILEGES FOR ROLE mgt_migrator IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
-- Only the context helpers used inside RLS policies are executable by the runtime role.
GRANT EXECUTE ON FUNCTION public.mgt_ctx(), public.mgt_ctx_uuid(text), public.mgt_ctx_customer_id(), public.mgt_ctx_user_id(),
  public.mgt_ctx_staff_id(), public.mgt_ctx_staff_global(), public.mgt_ctx_branch_ids(), public.mgt_staff_branch_visible(uuid) TO mgt_app;

-- Pin search_path on every pre-existing routine (0002-0006). Bodies are unchanged.
ALTER FUNCTION public.mgt_guard_booking_service() SET search_path = pg_catalog, public;
ALTER FUNCTION public.mgt_guard_initial_status() SET search_path = pg_catalog, public;
ALTER FUNCTION public.mgt_guard_payment_transition() SET search_path = pg_catalog, public;
ALTER FUNCTION public.mgt_guard_public_quote_service() SET search_path = pg_catalog, public;
ALTER FUNCTION public.mgt_guard_public_service_state() SET search_path = pg_catalog, public;
ALTER FUNCTION public.mgt_guard_service_order_family() SET search_path = pg_catalog, public;
ALTER FUNCTION public.mgt_guard_status_transition() SET search_path = pg_catalog, public;
ALTER FUNCTION public.mgt_guard_support_ticket_transition() SET search_path = pg_catalog, public;
ALTER FUNCTION public.mgt_guard_typed_service_family() SET search_path = pg_catalog, public;
ALTER FUNCTION public.mgt_manage_booking_capacity() SET search_path = pg_catalog, public;
ALTER FUNCTION public.mgt_prevent_audit_mutation() SET search_path = pg_catalog, public;
ALTER FUNCTION public.mgt_prevent_phase4_event_mutation() SET search_path = pg_catalog, public;
ALTER FUNCTION public.mgt_prevent_readiness_check_delete() SET search_path = pg_catalog, public;
ALTER FUNCTION public.mgt_prevent_support_history_mutation() SET search_path = pg_catalog, public;
ALTER FUNCTION public.mgt_record_booking_status_event() SET search_path = pg_catalog, public;
ALTER FUNCTION public.mgt_record_service_category_event() SET search_path = pg_catalog, public;
ALTER FUNCTION public.mgt_record_service_publication_event() SET search_path = pg_catalog, public;
ALTER FUNCTION public.mgt_sync_service_readiness() SET search_path = pg_catalog, public;
-- Capacity bookkeeping runs as the table owner so a customer-context booking can reserve or
-- release a slot without the customer context holding UPDATE rights on capacity slots. It is a
-- trigger function (cannot be invoked directly), uses only NEW/OLD values of the triggering
-- booking and fully qualified tables, and has a pinned search_path.
ALTER FUNCTION public.mgt_manage_booking_capacity() SECURITY DEFINER;

-- ---------------------------------------------------------------- 7. row-level security
-- 7a. Enable RLS on every application table (not on the migration ledger / metadata, which
--     mgt_app cannot access at all).
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
           WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname NOT IN ('schema_migrations','system_metadata') LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.relname);
    EXECUTE format('DROP POLICY IF EXISTS p_system_all ON public.%I', t.relname);
    EXECUTE format('CREATE POLICY p_system_all ON public.%I AS PERMISSIVE FOR ALL TO mgt_app USING (public.mgt_ctx() = %L) WITH CHECK (public.mgt_ctx() = %L)', t.relname, 'system', 'system');
  END LOOP;
END $$;

-- 7b. Public reference / configuration data: readable in every established context, writable
--     only by staff (the API additionally requires global configuration permissions).
--     Customers may LOCK (SELECT ... FOR SHARE/UPDATE) but WITH CHECK (false) forbids any change.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['branches','service_zones','service_categories','services','service_variants','branch_service_availability',
    'service_zone_availability','service_capacity_slots','price_books','price_rules','cleaning_checklist_templates','cleaning_checklist_items'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS p_reference_read ON public.%I', t);
    EXECUTE format('CREATE POLICY p_reference_read ON public.%I FOR SELECT TO mgt_app USING (public.mgt_ctx() IN (''anonymous'',''customer'',''staff'',''auth'',''integration''))', t);
    EXECUTE format('DROP POLICY IF EXISTS p_staff_write ON public.%I', t);
    EXECUTE format('CREATE POLICY p_staff_write ON public.%I FOR ALL TO mgt_app USING (public.mgt_ctx() = ''staff'') WITH CHECK (public.mgt_ctx() = ''staff'')', t);
    EXECUTE format('DROP POLICY IF EXISTS p_customer_lock ON public.%I', t);
    EXECUTE format('CREATE POLICY p_customer_lock ON public.%I FOR UPDATE TO mgt_app USING (public.mgt_ctx() = ''customer'') WITH CHECK (false)', t);
  END LOOP;
END $$;

-- 7c. Staff-only operational data. Rows linked to a service order inherit the branch ceiling
--     through the service_orders policy (nested RLS).
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['laundry_jobs','cleaning_jobs','quality_inspections','service_assignments','rework_tasks','complaints',
    'customer_reviews','equipment_assignments'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS p_staff_branch ON public.%I', t);
    EXECUTE format('CREATE POLICY p_staff_branch ON public.%I FOR ALL TO mgt_app USING (public.mgt_ctx() = ''staff'' AND EXISTS (SELECT 1 FROM public.service_orders o WHERE o.id = service_order_id)) WITH CHECK (public.mgt_ctx() = ''staff'' AND EXISTS (SELECT 1 FROM public.service_orders o WHERE o.id = service_order_id))', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['laundry_batches','laundry_batch_items','cleaning_recurring_schedules','cleaning_contracts','consumable_items','inventory_movements',
    'equipment_assets','service_readiness_checks','service_readiness_events','service_publication_events','service_category_events','teams','team_members','scope_change_requests'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS p_staff_all ON public.%I', t);
    EXECUTE format('CREATE POLICY p_staff_all ON public.%I FOR ALL TO mgt_app USING (public.mgt_ctx() = ''staff'') WITH CHECK (public.mgt_ctx() = ''staff'')', t);
  END LOOP;
END $$;
DROP POLICY IF EXISTS p_staff_branch ON public.laundry_items;
CREATE POLICY p_staff_branch ON public.laundry_items FOR ALL TO mgt_app
  USING (public.mgt_ctx() = 'staff' AND EXISTS (SELECT 1 FROM public.laundry_jobs j WHERE j.id = laundry_job_id))
  WITH CHECK (public.mgt_ctx() = 'staff' AND EXISTS (SELECT 1 FROM public.laundry_jobs j WHERE j.id = laundry_job_id));
DROP POLICY IF EXISTS p_staff_branch ON public.cleaning_occurrences;
CREATE POLICY p_staff_branch ON public.cleaning_occurrences FOR ALL TO mgt_app
  USING (public.mgt_ctx() = 'staff' AND EXISTS (SELECT 1 FROM public.cleaning_jobs j WHERE j.id = cleaning_job_id))
  WITH CHECK (public.mgt_ctx() = 'staff' AND EXISTS (SELECT 1 FROM public.cleaning_jobs j WHERE j.id = cleaning_job_id));
DROP POLICY IF EXISTS p_staff_branch ON public.cleaning_checklist_responses;
CREATE POLICY p_staff_branch ON public.cleaning_checklist_responses FOR ALL TO mgt_app
  USING (public.mgt_ctx() = 'staff' AND EXISTS (SELECT 1 FROM public.cleaning_occurrences co WHERE co.id = occurrence_id))
  WITH CHECK (public.mgt_ctx() = 'staff' AND EXISTS (SELECT 1 FROM public.cleaning_occurrences co WHERE co.id = occurrence_id));

-- 7d. Staff identity and RBAC catalogue: readable by staff and the auth context (session
--     resolution); role assignment rows are written only in the system context (bootstrap).
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['staff_profiles','staff_roles','staff_permissions','staff_role_permissions','staff_user_roles'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS p_staff_auth_read ON public.%I', t);
    EXECUTE format('CREATE POLICY p_staff_auth_read ON public.%I FOR SELECT TO mgt_app USING (public.mgt_ctx() IN (''staff'',''auth''))', t);
  END LOOP;
END $$;
-- staff_profiles: assignment endpoints lock a staff row (FOR UPDATE) but the API never edits it.
DROP POLICY IF EXISTS p_staff_lock ON public.staff_profiles;
CREATE POLICY p_staff_lock ON public.staff_profiles FOR UPDATE TO mgt_app USING (public.mgt_ctx() = 'staff') WITH CHECK (false);

-- 7e. Customer-owned data.
-- customers
CREATE POLICY p_customer_own ON public.customers FOR SELECT TO mgt_app USING (public.mgt_ctx() = 'customer' AND id = public.mgt_ctx_customer_id());
CREATE POLICY p_customer_update_own ON public.customers FOR UPDATE TO mgt_app
  USING (public.mgt_ctx() = 'customer' AND id = public.mgt_ctx_customer_id()) WITH CHECK (public.mgt_ctx() = 'customer' AND id = public.mgt_ctx_customer_id());
CREATE POLICY p_staff_read ON public.customers FOR SELECT TO mgt_app USING (public.mgt_ctx() = 'staff');
CREATE POLICY p_auth_register ON public.customers FOR ALL TO mgt_app USING (public.mgt_ctx() = 'auth') WITH CHECK (public.mgt_ctx() = 'auth');

-- customer_addresses
CREATE POLICY p_customer_own ON public.customer_addresses FOR ALL TO mgt_app
  USING (public.mgt_ctx() = 'customer' AND customer_id = public.mgt_ctx_customer_id())
  WITH CHECK (public.mgt_ctx() = 'customer' AND customer_id = public.mgt_ctx_customer_id());
CREATE POLICY p_staff_read ON public.customer_addresses FOR SELECT TO mgt_app USING (public.mgt_ctx() = 'staff');

-- quotes, revisions and approvals
CREATE POLICY p_customer_own ON public.quotes FOR SELECT TO mgt_app USING (public.mgt_ctx() = 'customer' AND customer_id = public.mgt_ctx_customer_id());
CREATE POLICY p_customer_request ON public.quotes FOR INSERT TO mgt_app
  WITH CHECK (public.mgt_ctx() = 'customer' AND customer_id = public.mgt_ctx_customer_id() AND status = 'draft' AND total = 0);
CREATE POLICY p_customer_decide ON public.quotes FOR UPDATE TO mgt_app
  USING (public.mgt_ctx() = 'customer' AND customer_id = public.mgt_ctx_customer_id())
  WITH CHECK (public.mgt_ctx() = 'customer' AND customer_id = public.mgt_ctx_customer_id() AND status IN ('approved','declined','draft','awaiting_approval'));
CREATE POLICY p_staff_branch ON public.quotes FOR ALL TO mgt_app USING (public.mgt_staff_branch_visible(branch_id)) WITH CHECK (public.mgt_staff_branch_visible(branch_id));
CREATE POLICY p_customer_own ON public.quote_revisions FOR SELECT TO mgt_app
  USING (public.mgt_ctx() = 'customer' AND EXISTS (SELECT 1 FROM public.quotes q WHERE q.id = quote_id AND q.customer_id = public.mgt_ctx_customer_id()));
CREATE POLICY p_staff_branch ON public.quote_revisions FOR ALL TO mgt_app
  USING (public.mgt_ctx() = 'staff' AND EXISTS (SELECT 1 FROM public.quotes q WHERE q.id = quote_id))
  WITH CHECK (public.mgt_ctx() = 'staff' AND EXISTS (SELECT 1 FROM public.quotes q WHERE q.id = quote_id));
CREATE POLICY p_customer_own ON public.quote_approvals FOR SELECT TO mgt_app
  USING (public.mgt_ctx() = 'customer' AND EXISTS (SELECT 1 FROM public.quotes q WHERE q.id = quote_id AND q.customer_id = public.mgt_ctx_customer_id()));
CREATE POLICY p_customer_decide ON public.quote_approvals FOR INSERT TO mgt_app
  WITH CHECK (public.mgt_ctx() = 'customer' AND decision_channel = 'customer_portal' AND EXISTS (SELECT 1 FROM public.quotes q WHERE q.id = quote_id AND q.customer_id = public.mgt_ctx_customer_id()));
CREATE POLICY p_staff_branch ON public.quote_approvals FOR ALL TO mgt_app
  USING (public.mgt_ctx() = 'staff' AND EXISTS (SELECT 1 FROM public.quotes q WHERE q.id = quote_id))
  WITH CHECK (public.mgt_ctx() = 'staff' AND EXISTS (SELECT 1 FROM public.quotes q WHERE q.id = quote_id));

-- bookings and booking history
CREATE POLICY p_customer_own ON public.bookings FOR SELECT TO mgt_app USING (public.mgt_ctx() = 'customer' AND customer_id = public.mgt_ctx_customer_id());
CREATE POLICY p_customer_request ON public.bookings FOR INSERT TO mgt_app
  WITH CHECK (public.mgt_ctx() = 'customer' AND customer_id = public.mgt_ctx_customer_id() AND status = 'requested' AND booking_channel = 'public' AND created_by_staff_id IS NULL);
CREATE POLICY p_customer_change ON public.bookings FOR UPDATE TO mgt_app
  USING (public.mgt_ctx() = 'customer' AND customer_id = public.mgt_ctx_customer_id())
  WITH CHECK (public.mgt_ctx() = 'customer' AND customer_id = public.mgt_ctx_customer_id() AND status IN ('requested','assessment','quote_issued','awaiting_approval','confirmed','cancelled','draft'));
CREATE POLICY p_staff_branch ON public.bookings FOR ALL TO mgt_app USING (public.mgt_staff_branch_visible(branch_id)) WITH CHECK (public.mgt_staff_branch_visible(branch_id));
CREATE POLICY p_customer_own ON public.booking_events FOR SELECT TO mgt_app
  USING (public.mgt_ctx() = 'customer' AND EXISTS (SELECT 1 FROM public.bookings b WHERE b.id = booking_id AND b.customer_id = public.mgt_ctx_customer_id()));
CREATE POLICY p_customer_record ON public.booking_events FOR INSERT TO mgt_app
  WITH CHECK (public.mgt_ctx() = 'customer' AND EXISTS (SELECT 1 FROM public.bookings b WHERE b.id = booking_id AND b.customer_id = public.mgt_ctx_customer_id()));
CREATE POLICY p_staff_branch ON public.booking_events FOR ALL TO mgt_app
  USING (public.mgt_ctx() = 'staff' AND EXISTS (SELECT 1 FROM public.bookings b WHERE b.id = booking_id))
  WITH CHECK (public.mgt_ctx() = 'staff' AND EXISTS (SELECT 1 FROM public.bookings b WHERE b.id = booking_id));

-- service orders, history and fulfilment
CREATE POLICY p_customer_own ON public.service_orders FOR SELECT TO mgt_app USING (public.mgt_ctx() = 'customer' AND customer_id = public.mgt_ctx_customer_id());
CREATE POLICY p_staff_branch ON public.service_orders FOR ALL TO mgt_app
  USING (public.mgt_ctx() = 'staff' AND EXISTS (SELECT 1 FROM public.bookings b WHERE b.id = booking_id))
  WITH CHECK (public.mgt_ctx() = 'staff' AND EXISTS (SELECT 1 FROM public.bookings b WHERE b.id = booking_id));
CREATE POLICY p_integration_read ON public.service_orders FOR SELECT TO mgt_app USING (public.mgt_ctx() = 'integration');
CREATE POLICY p_customer_own ON public.service_order_events FOR SELECT TO mgt_app
  USING (public.mgt_ctx() = 'customer' AND EXISTS (SELECT 1 FROM public.service_orders o WHERE o.id = service_order_id AND o.customer_id = public.mgt_ctx_customer_id()));
CREATE POLICY p_staff_branch ON public.service_order_events FOR ALL TO mgt_app
  USING (public.mgt_ctx() = 'staff' AND EXISTS (SELECT 1 FROM public.service_orders o WHERE o.id = service_order_id))
  WITH CHECK (public.mgt_ctx() = 'staff' AND EXISTS (SELECT 1 FROM public.service_orders o WHERE o.id = service_order_id));
CREATE POLICY p_customer_own ON public.fulfilment_legs FOR SELECT TO mgt_app
  USING (public.mgt_ctx() = 'customer' AND EXISTS (SELECT 1 FROM public.service_orders o WHERE o.id = service_order_id AND o.customer_id = public.mgt_ctx_customer_id()));
CREATE POLICY p_staff_branch ON public.fulfilment_legs FOR ALL TO mgt_app
  USING (public.mgt_staff_branch_visible(branch_id) AND EXISTS (SELECT 1 FROM public.service_orders o WHERE o.id = service_order_id))
  WITH CHECK (public.mgt_staff_branch_visible(branch_id) AND EXISTS (SELECT 1 FROM public.service_orders o WHERE o.id = service_order_id));

-- invoices, payments, refunds and the provider inbox
CREATE POLICY p_customer_own ON public.invoices FOR SELECT TO mgt_app USING (public.mgt_ctx() = 'customer' AND customer_id = public.mgt_ctx_customer_id());
CREATE POLICY p_customer_lock ON public.invoices FOR UPDATE TO mgt_app USING (public.mgt_ctx() = 'customer' AND customer_id = public.mgt_ctx_customer_id()) WITH CHECK (false);
CREATE POLICY p_staff_branch ON public.invoices FOR ALL TO mgt_app
  USING (public.mgt_ctx() = 'staff' AND EXISTS (SELECT 1 FROM public.service_orders o WHERE o.id = service_order_id))
  WITH CHECK (public.mgt_ctx() = 'staff' AND EXISTS (SELECT 1 FROM public.service_orders o WHERE o.id = service_order_id));
CREATE POLICY p_integration ON public.invoices FOR ALL TO mgt_app USING (public.mgt_ctx() = 'integration') WITH CHECK (public.mgt_ctx() = 'integration');
CREATE POLICY p_customer_own ON public.payments FOR SELECT TO mgt_app USING (public.mgt_ctx() = 'customer' AND customer_id = public.mgt_ctx_customer_id());
CREATE POLICY p_customer_initiate ON public.payments FOR INSERT TO mgt_app
  WITH CHECK (public.mgt_ctx() = 'customer' AND customer_id = public.mgt_ctx_customer_id() AND status = 'pending' AND provider_reference IS NULL);
CREATE POLICY p_staff_branch ON public.payments FOR ALL TO mgt_app
  USING (public.mgt_ctx() = 'staff' AND EXISTS (SELECT 1 FROM public.service_orders o WHERE o.id = service_order_id))
  WITH CHECK (public.mgt_ctx() = 'staff' AND EXISTS (SELECT 1 FROM public.service_orders o WHERE o.id = service_order_id));
CREATE POLICY p_integration ON public.payments FOR ALL TO mgt_app USING (public.mgt_ctx() = 'integration') WITH CHECK (public.mgt_ctx() = 'integration');
CREATE POLICY p_customer_own ON public.refunds FOR SELECT TO mgt_app
  USING (public.mgt_ctx() = 'customer' AND EXISTS (SELECT 1 FROM public.payments p WHERE p.id = payment_id AND p.customer_id = public.mgt_ctx_customer_id()));
CREATE POLICY p_staff_branch ON public.refunds FOR ALL TO mgt_app
  USING (public.mgt_ctx() = 'staff' AND EXISTS (SELECT 1 FROM public.payments p WHERE p.id = payment_id))
  WITH CHECK (public.mgt_ctx() = 'staff' AND EXISTS (SELECT 1 FROM public.payments p WHERE p.id = payment_id));
CREATE POLICY p_integration ON public.payment_provider_events FOR ALL TO mgt_app USING (public.mgt_ctx() = 'integration') WITH CHECK (public.mgt_ctx() = 'integration');

-- notifications
CREATE POLICY p_customer_own ON public.notifications FOR SELECT TO mgt_app USING (public.mgt_ctx() = 'customer' AND customer_id = public.mgt_ctx_customer_id());
CREATE POLICY p_customer_read_state ON public.notifications FOR UPDATE TO mgt_app
  USING (public.mgt_ctx() = 'customer' AND customer_id = public.mgt_ctx_customer_id()) WITH CHECK (public.mgt_ctx() = 'customer' AND customer_id = public.mgt_ctx_customer_id());
CREATE POLICY p_customer_enqueue ON public.notifications FOR INSERT TO mgt_app
  WITH CHECK (public.mgt_ctx() = 'customer' AND customer_id = public.mgt_ctx_customer_id() AND staff_id IS NULL);
CREATE POLICY p_staff_enqueue ON public.notifications FOR INSERT TO mgt_app WITH CHECK (public.mgt_ctx() IN ('staff','integration'));
CREATE POLICY p_staff_own ON public.notifications FOR SELECT TO mgt_app
  USING (public.mgt_ctx() = 'staff' AND (staff_id = public.mgt_ctx_staff_id() OR public.mgt_ctx_staff_global()));
CREATE POLICY p_staff_dispatch ON public.notifications FOR UPDATE TO mgt_app
  USING (public.mgt_ctx_staff_global()) WITH CHECK (public.mgt_ctx_staff_global());

-- support
CREATE POLICY p_customer_own ON public.support_tickets FOR SELECT TO mgt_app USING (public.mgt_ctx() = 'customer' AND customer_id = public.mgt_ctx_customer_id());
CREATE POLICY p_customer_open ON public.support_tickets FOR INSERT TO mgt_app
  WITH CHECK (public.mgt_ctx() = 'customer' AND customer_id = public.mgt_ctx_customer_id() AND status = 'open' AND assigned_staff_id IS NULL);
CREATE POLICY p_customer_change ON public.support_tickets FOR UPDATE TO mgt_app
  USING (public.mgt_ctx() = 'customer' AND customer_id = public.mgt_ctx_customer_id())
  WITH CHECK (public.mgt_ctx() = 'customer' AND customer_id = public.mgt_ctx_customer_id() AND status IN ('open','in_progress','awaiting_customer','assigned'));
CREATE POLICY p_staff_branch ON public.support_tickets FOR ALL TO mgt_app
  USING (public.mgt_ctx() = 'staff' AND (booking_id IS NULL OR EXISTS (SELECT 1 FROM public.bookings b WHERE b.id = booking_id)))
  WITH CHECK (public.mgt_ctx() = 'staff' AND (booking_id IS NULL OR EXISTS (SELECT 1 FROM public.bookings b WHERE b.id = booking_id)));
CREATE POLICY p_customer_own ON public.support_messages FOR SELECT TO mgt_app
  USING (public.mgt_ctx() = 'customer' AND customer_id = public.mgt_ctx_customer_id() AND is_internal = false);
CREATE POLICY p_customer_post ON public.support_messages FOR INSERT TO mgt_app
  WITH CHECK (public.mgt_ctx() = 'customer' AND customer_id = public.mgt_ctx_customer_id() AND author_type = 'customer'
              AND author_user_id = public.mgt_ctx_user_id() AND is_internal = false);
CREATE POLICY p_staff_branch ON public.support_messages FOR ALL TO mgt_app
  USING (public.mgt_ctx() = 'staff' AND EXISTS (SELECT 1 FROM public.support_tickets t WHERE t.id = ticket_id))
  WITH CHECK (public.mgt_ctx() = 'staff' AND EXISTS (SELECT 1 FROM public.support_tickets t WHERE t.id = ticket_id));
CREATE POLICY p_customer_own ON public.support_ticket_events FOR SELECT TO mgt_app USING (public.mgt_ctx() = 'customer' AND customer_id = public.mgt_ctx_customer_id());
CREATE POLICY p_customer_record ON public.support_ticket_events FOR INSERT TO mgt_app
  WITH CHECK (public.mgt_ctx() = 'customer' AND customer_id = public.mgt_ctx_customer_id() AND actor_type = 'customer' AND actor_user_id = public.mgt_ctx_user_id());
CREATE POLICY p_staff_branch ON public.support_ticket_events FOR ALL TO mgt_app
  USING (public.mgt_ctx() = 'staff' AND EXISTS (SELECT 1 FROM public.support_tickets t WHERE t.id = ticket_id))
  WITH CHECK (public.mgt_ctx() = 'staff' AND EXISTS (SELECT 1 FROM public.support_tickets t WHERE t.id = ticket_id));

-- 7f. Authentication data: the auth context resolves sessions and logs in; an authenticated
--     customer may change only their own password and revoke their own sessions.
CREATE POLICY p_auth ON public.auth_users FOR ALL TO mgt_app USING (public.mgt_ctx() = 'auth') WITH CHECK (public.mgt_ctx() = 'auth');
CREATE POLICY p_self ON public.auth_users FOR SELECT TO mgt_app USING (public.mgt_ctx() IN ('customer','staff') AND id = public.mgt_ctx_user_id());
CREATE POLICY p_self_password ON public.auth_users FOR UPDATE TO mgt_app
  USING (public.mgt_ctx() = 'customer' AND id = public.mgt_ctx_user_id()) WITH CHECK (public.mgt_ctx() = 'customer' AND id = public.mgt_ctx_user_id());
CREATE POLICY p_auth ON public.auth_sessions FOR ALL TO mgt_app USING (public.mgt_ctx() = 'auth') WITH CHECK (public.mgt_ctx() = 'auth');
CREATE POLICY p_self ON public.auth_sessions FOR SELECT TO mgt_app USING (public.mgt_ctx() IN ('customer','staff') AND user_id = public.mgt_ctx_user_id());
CREATE POLICY p_self_revoke ON public.auth_sessions FOR UPDATE TO mgt_app
  USING (public.mgt_ctx() = 'customer' AND user_id = public.mgt_ctx_user_id()) WITH CHECK (public.mgt_ctx() = 'customer' AND user_id = public.mgt_ctx_user_id());
CREATE POLICY p_auth ON public.auth_password_reset_tokens FOR ALL TO mgt_app USING (public.mgt_ctx() = 'auth') WITH CHECK (public.mgt_ctx() = 'auth');
CREATE POLICY p_self_consume ON public.auth_password_reset_tokens FOR UPDATE TO mgt_app
  USING (public.mgt_ctx() = 'customer' AND user_id = public.mgt_ctx_user_id()) WITH CHECK (public.mgt_ctx() = 'customer' AND user_id = public.mgt_ctx_user_id());
CREATE POLICY p_self_consume_read ON public.auth_password_reset_tokens FOR SELECT TO mgt_app
  USING (public.mgt_ctx() = 'customer' AND user_id = public.mgt_ctx_user_id());

-- 7g. Audit trail: every established context may append; only the system context may read.
--     UPDATE/DELETE are not granted and are additionally blocked by audit_events_immutable.
CREATE POLICY p_append ON public.audit_events FOR INSERT TO mgt_app
  WITH CHECK (public.mgt_ctx() IN ('customer','staff','auth','integration'));

COMMENT ON FUNCTION public.mgt_ctx() IS 'Transaction-local MGT request context used by RLS policies; none when unset (fail closed).';
