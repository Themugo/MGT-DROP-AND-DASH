-- MGT Phase 8 rollback for 0007_phase8_security_controls.sql
--
-- PURPOSE: restore the pre-Phase-8 database security posture (no RLS, baseline mgt_app grants,
-- baseline routine EXECUTE grants) if 0007 must be backed out after it has been applied.
--
-- RUN ONLY: as mgt_migrator, after a verified backup, with explicit authorization, and only
-- together with reverting server/index.mjs to the pre-Phase-8 build (the Phase 8 API depends on
-- the mgt_ctx* helpers and the refund.approve permission; the pre-Phase-8 API does not).
--
-- NON-DESTRUCTIVE BY DESIGN: no business, customer, financial, staff or audit row is deleted.
--   * audit_events.actor_roles / branch_id / outcome columns, their CHECK and indexes are KEPT:
--     they hold audit history written while Phase 8 was live and audit_events is append-only.
--   * The refund.approve permission catalogue entry and its role grants are KEPT: removing them
--     would erase RBAC history. Pre-Phase-8 code never reads the code, so it is inert.
--   * refunds_approver_differs_chk is dropped (it is NOT VALID and only constrains new rows).
--
-- Grants and routine settings below were GENERATED from the captured baseline catalogue
-- inventory (scripts/security-db-inventory.mjs --json against migrations 0001-0006) so the
-- restored state is the measured baseline, not a hand-written approximation.
-- Verified on a disposable database: see docs/mgt-reconstruction/security-permissions/migration-report.md.

BEGIN;
SELECT set_config('mgt.context', 'system', true),
       set_config('mgt.change_reason', 'Phase 8 rollback 0007', true);

DO $$
BEGIN
  IF current_user <> 'mgt_migrator' THEN
    RAISE EXCEPTION 'REFUSED: run the 0007 rollback as mgt_migrator (current_user=%)', current_user;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.schema_migrations WHERE version = '0007_phase8_security_controls.sql') THEN
    RAISE EXCEPTION 'REFUSED: 0007_phase8_security_controls.sql is not recorded in schema_migrations';
  END IF;
END $$;

-- 1. Row-level security: drop every policy (the baseline had none) and disable RLS.
DO $$
DECLARE p record; t record;
BEGIN
  FOR p IN SELECT tablename, policyname FROM pg_policies WHERE schemaname = 'public' LOOP
    EXECUTE format('DROP POLICY %I ON public.%I', p.policyname, p.tablename);
  END LOOP;
  FOR t IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
           WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relrowsecurity LOOP
    EXECUTE format('ALTER TABLE public.%I DISABLE ROW LEVEL SECURITY', t.relname);
  END LOOP;
END $$;

-- 2. Triggers created by 0007 (every trigger bound to a 0007 function), then the functions.
DO $$
DECLARE tr record;
BEGIN
  FOR tr IN SELECT c.relname, t.tgname FROM pg_trigger t
            JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace
            JOIN pg_proc p ON p.oid = t.tgfoid
            WHERE n.nspname = 'public' AND NOT t.tgisinternal
              AND p.proname IN ('mgt_guard_context_columns','mgt_prevent_owner_reassignment','mgt_guard_invoice_integrity',
                                'mgt_guard_payment_integrity','mgt_guard_refund_integrity','mgt_guard_provider_event_integrity',
                                'mgt_audit_security_change') LOOP
    EXECUTE format('DROP TRIGGER %I ON public.%I', tr.tgname, tr.relname);
  END LOOP;
END $$;
DROP FUNCTION IF EXISTS public.mgt_guard_context_columns();
DROP FUNCTION IF EXISTS public.mgt_prevent_owner_reassignment();
DROP FUNCTION IF EXISTS public.mgt_guard_invoice_integrity();
DROP FUNCTION IF EXISTS public.mgt_guard_payment_integrity();
DROP FUNCTION IF EXISTS public.mgt_guard_refund_integrity();
DROP FUNCTION IF EXISTS public.mgt_guard_provider_event_integrity();
DROP FUNCTION IF EXISTS public.mgt_audit_security_change();
DROP FUNCTION IF EXISTS public.mgt_staff_branch_visible(uuid);
DROP FUNCTION IF EXISTS public.mgt_ctx_branch_ids();
DROP FUNCTION IF EXISTS public.mgt_ctx_staff_global();
DROP FUNCTION IF EXISTS public.mgt_ctx_staff_id();
DROP FUNCTION IF EXISTS public.mgt_ctx_user_id();
DROP FUNCTION IF EXISTS public.mgt_ctx_customer_id();
DROP FUNCTION IF EXISTS public.mgt_ctx_uuid(text);
DROP FUNCTION IF EXISTS public.mgt_ctx();

ALTER TABLE public.refunds DROP CONSTRAINT IF EXISTS refunds_approver_differs_chk;

-- 3. Table privileges: reset mgt_app to the measured baseline.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM mgt_app;
REVOKE UPDATE (processing_status, processed_at, rejection_reason) ON public.payment_provider_events FROM mgt_app;
GRANT SELECT ON public.public_service_catalogue, public.public_service_categories TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.api_idempotency_keys TO mgt_app;
GRANT SELECT, INSERT ON public.audit_events TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.auth_password_reset_tokens TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.auth_sessions TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.auth_users TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.booking_events TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.bookings TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.branch_service_availability TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.branches TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cleaning_checklist_items TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cleaning_checklist_responses TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cleaning_checklist_templates TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cleaning_contracts TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cleaning_jobs TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cleaning_occurrences TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cleaning_recurring_schedules TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.complaints TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.consumable_items TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.customer_addresses TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.customer_reviews TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.customers TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.equipment_assets TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.equipment_assignments TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.fulfilment_legs TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.inventory_movements TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.invoices TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.laundry_batch_items TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.laundry_batches TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.laundry_items TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.laundry_jobs TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.notifications TO mgt_app;
GRANT SELECT, INSERT, UPDATE ON public.payment_provider_events TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.payments TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.price_books TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.price_rules TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.quality_inspections TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.quote_approvals TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.quote_revisions TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.quotes TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.refunds TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rework_tasks TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.scope_change_requests TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.service_assignments TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.service_capacity_slots TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.service_categories TO mgt_app;
GRANT SELECT, INSERT ON public.service_category_events TO mgt_app;
GRANT SELECT, INSERT ON public.service_order_events TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.service_orders TO mgt_app;
GRANT SELECT, INSERT ON public.service_publication_events TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.service_readiness_checks TO mgt_app;
GRANT SELECT, INSERT ON public.service_readiness_events TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.service_variants TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.service_zone_availability TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.service_zones TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.services TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.staff_permissions TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.staff_profiles TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.staff_role_permissions TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.staff_roles TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.staff_user_roles TO mgt_app;
GRANT SELECT, INSERT ON public.support_messages TO mgt_app;
GRANT SELECT, INSERT ON public.support_ticket_events TO mgt_app;
GRANT SELECT, INSERT, UPDATE ON public.support_tickets TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.team_members TO mgt_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.teams TO mgt_app;

-- 4. Routine privileges and settings: reset to the measured baseline.
ALTER DEFAULT PRIVILEGES FOR ROLE mgt_migrator IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO PUBLIC;
ALTER FUNCTION public.mgt_guard_booking_service() RESET search_path;
GRANT EXECUTE ON FUNCTION public.mgt_guard_booking_service() TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.mgt_guard_booking_service() TO mgt_app;
ALTER FUNCTION public.mgt_guard_booking_service() SECURITY INVOKER;
ALTER FUNCTION public.mgt_guard_initial_status() RESET search_path;
GRANT EXECUTE ON FUNCTION public.mgt_guard_initial_status() TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.mgt_guard_initial_status() TO mgt_app;
ALTER FUNCTION public.mgt_guard_initial_status() SECURITY INVOKER;
ALTER FUNCTION public.mgt_guard_payment_transition() RESET search_path;
GRANT EXECUTE ON FUNCTION public.mgt_guard_payment_transition() TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.mgt_guard_payment_transition() TO mgt_app;
ALTER FUNCTION public.mgt_guard_payment_transition() SECURITY INVOKER;
ALTER FUNCTION public.mgt_guard_public_quote_service() RESET search_path;
GRANT EXECUTE ON FUNCTION public.mgt_guard_public_quote_service() TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.mgt_guard_public_quote_service() TO mgt_app;
ALTER FUNCTION public.mgt_guard_public_quote_service() SECURITY INVOKER;
ALTER FUNCTION public.mgt_guard_public_service_state() RESET search_path;
GRANT EXECUTE ON FUNCTION public.mgt_guard_public_service_state() TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.mgt_guard_public_service_state() TO mgt_app;
ALTER FUNCTION public.mgt_guard_public_service_state() SECURITY INVOKER;
ALTER FUNCTION public.mgt_guard_service_order_family() RESET search_path;
GRANT EXECUTE ON FUNCTION public.mgt_guard_service_order_family() TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.mgt_guard_service_order_family() TO mgt_app;
ALTER FUNCTION public.mgt_guard_service_order_family() SECURITY INVOKER;
ALTER FUNCTION public.mgt_guard_status_transition() RESET search_path;
GRANT EXECUTE ON FUNCTION public.mgt_guard_status_transition() TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.mgt_guard_status_transition() TO mgt_app;
ALTER FUNCTION public.mgt_guard_status_transition() SECURITY INVOKER;
ALTER FUNCTION public.mgt_guard_support_ticket_transition() RESET search_path;
GRANT EXECUTE ON FUNCTION public.mgt_guard_support_ticket_transition() TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.mgt_guard_support_ticket_transition() TO mgt_app;
ALTER FUNCTION public.mgt_guard_support_ticket_transition() SECURITY INVOKER;
ALTER FUNCTION public.mgt_guard_typed_service_family() RESET search_path;
GRANT EXECUTE ON FUNCTION public.mgt_guard_typed_service_family() TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.mgt_guard_typed_service_family() TO mgt_app;
ALTER FUNCTION public.mgt_guard_typed_service_family() SECURITY INVOKER;
ALTER FUNCTION public.mgt_manage_booking_capacity() RESET search_path;
GRANT EXECUTE ON FUNCTION public.mgt_manage_booking_capacity() TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.mgt_manage_booking_capacity() TO mgt_app;
ALTER FUNCTION public.mgt_manage_booking_capacity() SECURITY INVOKER;
ALTER FUNCTION public.mgt_prevent_audit_mutation() RESET search_path;
GRANT EXECUTE ON FUNCTION public.mgt_prevent_audit_mutation() TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.mgt_prevent_audit_mutation() TO mgt_app;
ALTER FUNCTION public.mgt_prevent_audit_mutation() SECURITY INVOKER;
ALTER FUNCTION public.mgt_prevent_phase4_event_mutation() RESET search_path;
GRANT EXECUTE ON FUNCTION public.mgt_prevent_phase4_event_mutation() TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.mgt_prevent_phase4_event_mutation() TO mgt_app;
ALTER FUNCTION public.mgt_prevent_phase4_event_mutation() SECURITY INVOKER;
ALTER FUNCTION public.mgt_prevent_readiness_check_delete() RESET search_path;
GRANT EXECUTE ON FUNCTION public.mgt_prevent_readiness_check_delete() TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.mgt_prevent_readiness_check_delete() TO mgt_app;
ALTER FUNCTION public.mgt_prevent_readiness_check_delete() SECURITY INVOKER;
ALTER FUNCTION public.mgt_prevent_support_history_mutation() RESET search_path;
GRANT EXECUTE ON FUNCTION public.mgt_prevent_support_history_mutation() TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.mgt_prevent_support_history_mutation() TO mgt_app;
ALTER FUNCTION public.mgt_prevent_support_history_mutation() SECURITY INVOKER;
ALTER FUNCTION public.mgt_record_booking_status_event() RESET search_path;
GRANT EXECUTE ON FUNCTION public.mgt_record_booking_status_event() TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.mgt_record_booking_status_event() TO mgt_app;
ALTER FUNCTION public.mgt_record_booking_status_event() SECURITY INVOKER;
ALTER FUNCTION public.mgt_record_service_category_event() RESET search_path;
GRANT EXECUTE ON FUNCTION public.mgt_record_service_category_event() TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.mgt_record_service_category_event() TO mgt_app;
ALTER FUNCTION public.mgt_record_service_category_event() SECURITY INVOKER;
ALTER FUNCTION public.mgt_record_service_publication_event() RESET search_path;
GRANT EXECUTE ON FUNCTION public.mgt_record_service_publication_event() TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.mgt_record_service_publication_event() TO mgt_app;
ALTER FUNCTION public.mgt_record_service_publication_event() SECURITY INVOKER;
ALTER FUNCTION public.mgt_sync_service_readiness() RESET search_path;
GRANT EXECUTE ON FUNCTION public.mgt_sync_service_readiness() TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.mgt_sync_service_readiness() TO mgt_app;
ALTER FUNCTION public.mgt_sync_service_readiness() SECURITY INVOKER;

-- 5. Ledger: allow 0007 to be re-applied after the rollback.
DELETE FROM public.schema_migrations WHERE version = '0007_phase8_security_controls.sql';

COMMIT;
