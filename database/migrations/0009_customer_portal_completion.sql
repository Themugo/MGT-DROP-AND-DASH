-- MGT Phase 6 (customer portal completion), 2026-12-19.
--
-- Additive only. No existing business, customer, financial, staff or audit row is updated or
-- deleted, and migrations 0001-0008 are not modified. The runner applies this file in one
-- transaction. Reverse script: database/rollback/0009_customer_portal_completion.rollback.sql.
--
-- What it adds, and why (see docs/mgt-reconstruction/phase-06-customer-portal/15-DATABASE-MIGRATION.md):
--   1. service_progress_events: an append-only, customer-safe history of laundry-job, cleaning-job
--      and fulfilment-leg stage changes. Before this, job stages were only kept as the current
--      status (customers cannot read job rows) and in the system-only audit trail, so real laundry
--      milestones (washing, drying, quality check ...) could not be shown to the customer.
--   2. Complaints and rework requests reuse the existing complaints table; customers may now read
--      and raise their own (never update). complaint_events keeps the resolution history.
--   3. support_tickets gains request_type / requested_resolution / complaint_id and a wider
--      category list (quotation, complaint, rework, account_closure).
--   4. Customer column allow-lists are widened only where the portal needs it:
--      bookings (customer_notes, address_id), customer_addresses (archived_at),
--      customers (business_name, billing_details). Business rules stay in the API.
--   5. customer_addresses.archived_at (addresses are never deleted), customers.billing_details,
--      customer_reviews access for the owning customer.

-- ---------------------------------------------------------------- 1. service progress history
CREATE TABLE IF NOT EXISTS public.service_progress_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_order_id uuid NOT NULL REFERENCES public.service_orders(id) ON DELETE RESTRICT,
  source text NOT NULL CHECK (source IN ('laundry_job','cleaning_job','fulfilment_leg')),
  source_id uuid NOT NULL,
  leg_type text,
  from_status text,
  to_status text NOT NULL,
  is_backfill boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS service_progress_events_order_idx ON public.service_progress_events(service_order_id, created_at);
COMMENT ON TABLE public.service_progress_events IS 'Append-only customer-safe stage history for laundry jobs, cleaning jobs and fulfilment legs. Written only by triggers; carries no staff notes.';
COMMENT ON COLUMN public.service_progress_events.is_backfill IS 'true for the single current-stage row recorded when migration 0009 was applied; its time is the job''s last update, not a recorded transition.';

CREATE OR REPLACE FUNCTION public.mgt_record_service_progress()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status IS NOT DISTINCT FROM NEW.status THEN RETURN NEW; END IF;
  INSERT INTO public.service_progress_events(service_order_id, source, source_id, leg_type, from_status, to_status)
  VALUES (NEW.service_order_id,
          CASE TG_TABLE_NAME WHEN 'laundry_jobs' THEN 'laundry_job' WHEN 'cleaning_jobs' THEN 'cleaning_job' ELSE 'fulfilment_leg' END,
          NEW.id,
          CASE WHEN TG_TABLE_NAME = 'fulfilment_legs' THEN to_jsonb(NEW)->>'leg_type' ELSE NULL END,
          CASE WHEN TG_OP = 'UPDATE' THEN OLD.status ELSE NULL END,
          NEW.status);
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS zz_laundry_jobs_progress ON public.laundry_jobs;
CREATE TRIGGER zz_laundry_jobs_progress AFTER INSERT OR UPDATE OF status ON public.laundry_jobs
  FOR EACH ROW EXECUTE FUNCTION public.mgt_record_service_progress();
DROP TRIGGER IF EXISTS zz_cleaning_jobs_progress ON public.cleaning_jobs;
CREATE TRIGGER zz_cleaning_jobs_progress AFTER INSERT OR UPDATE OF status ON public.cleaning_jobs
  FOR EACH ROW EXECUTE FUNCTION public.mgt_record_service_progress();
DROP TRIGGER IF EXISTS zz_fulfilment_legs_progress ON public.fulfilment_legs;
CREATE TRIGGER zz_fulfilment_legs_progress AFTER INSERT OR UPDATE OF status ON public.fulfilment_legs
  FOR EACH ROW EXECUTE FUNCTION public.mgt_record_service_progress();

DROP TRIGGER IF EXISTS service_progress_events_immutable ON public.service_progress_events;
CREATE TRIGGER service_progress_events_immutable BEFORE UPDATE OR DELETE ON public.service_progress_events
  FOR EACH ROW EXECUTE FUNCTION public.mgt_prevent_phase4_event_mutation();

-- One current-stage row per existing job/leg, clearly flagged as a backfill (no history is invented).
INSERT INTO public.service_progress_events(service_order_id, source, source_id, leg_type, from_status, to_status, is_backfill, created_at)
SELECT j.service_order_id, 'laundry_job', j.id, NULL, NULL, j.status, true, j.updated_at FROM public.laundry_jobs j
UNION ALL
SELECT j.service_order_id, 'cleaning_job', j.id, NULL, NULL, j.status, true, j.updated_at FROM public.cleaning_jobs j
UNION ALL
SELECT l.service_order_id, 'fulfilment_leg', l.id, l.leg_type, NULL, l.status, true, l.updated_at FROM public.fulfilment_legs l;

ALTER TABLE public.service_progress_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY p_system_all ON public.service_progress_events FOR ALL TO mgt_app USING (public.mgt_ctx() = 'system') WITH CHECK (public.mgt_ctx() = 'system');
CREATE POLICY p_customer_own ON public.service_progress_events FOR SELECT TO mgt_app
  USING (public.mgt_ctx() = 'customer' AND EXISTS (SELECT 1 FROM public.service_orders o WHERE o.id = service_order_id AND o.customer_id = public.mgt_ctx_customer_id()));
CREATE POLICY p_staff_branch ON public.service_progress_events FOR SELECT TO mgt_app
  USING (public.mgt_ctx() = 'staff' AND EXISTS (SELECT 1 FROM public.service_orders o WHERE o.id = service_order_id));
CREATE POLICY p_writer ON public.service_progress_events FOR INSERT TO mgt_app
  WITH CHECK (public.mgt_ctx() IN ('staff','integration') AND EXISTS (SELECT 1 FROM public.service_orders o WHERE o.id = service_order_id));
GRANT SELECT, INSERT ON public.service_progress_events TO mgt_app;

-- ---------------------------------------------------------------- 2. complaints and rework requests
ALTER TABLE public.complaints
  ADD COLUMN IF NOT EXISTS request_kind text NOT NULL DEFAULT 'complaint',
  ADD COLUMN IF NOT EXISTS requested_resolution text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS booking_id uuid REFERENCES public.bookings(id) ON DELETE RESTRICT;
ALTER TABLE public.complaints DROP CONSTRAINT IF EXISTS complaints_request_kind_check;
ALTER TABLE public.complaints ADD CONSTRAINT complaints_request_kind_check CHECK (request_kind IN ('complaint','rework_request'));
ALTER TABLE public.complaints DROP CONSTRAINT IF EXISTS complaints_text_lengths_check;
ALTER TABLE public.complaints ADD CONSTRAINT complaints_text_lengths_check
  CHECK (length(description) BETWEEN 1 AND 8000 AND length(requested_resolution) <= 2000 AND length(category) BETWEEN 1 AND 60) NOT VALID;
-- The linked booking must be the service order's own booking (same customer).
ALTER TABLE public.complaints DROP CONSTRAINT IF EXISTS complaints_order_booking_customer_fk;
ALTER TABLE public.complaints ADD CONSTRAINT complaints_order_booking_customer_fk
  FOREIGN KEY (service_order_id, booking_id, customer_id) REFERENCES public.service_orders(id, booking_id, customer_id) ON DELETE RESTRICT;

CREATE OR REPLACE FUNCTION public.mgt_guard_complaint_transition()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE allowed_next text[];
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'open' THEN RAISE EXCEPTION 'A complaint must start as open' USING ERRCODE = '23514'; END IF;
    RETURN NEW;
  END IF;
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
  allowed_next := CASE OLD.status
    WHEN 'open' THEN ARRAY['investigating','awaiting_customer','resolved','rejected']
    WHEN 'investigating' THEN ARRAY['awaiting_customer','resolved','rejected']
    WHEN 'awaiting_customer' THEN ARRAY['investigating','resolved','rejected']
    WHEN 'resolved' THEN ARRAY['reopened']
    WHEN 'rejected' THEN ARRAY['reopened']
    WHEN 'reopened' THEN ARRAY['investigating','awaiting_customer','resolved','rejected']
    ELSE ARRAY[]::text[] END;
  IF NOT (NEW.status = ANY(allowed_next)) THEN
    RAISE EXCEPTION 'Invalid complaint transition: % -> %', OLD.status, NEW.status USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS complaints_status_guard ON public.complaints;
CREATE TRIGGER complaints_status_guard BEFORE INSERT OR UPDATE OF status ON public.complaints
  FOR EACH ROW EXECUTE FUNCTION public.mgt_guard_complaint_transition();

CREATE TABLE IF NOT EXISTS public.complaint_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id uuid NOT NULL REFERENCES public.complaints(id) ON DELETE RESTRICT,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  from_status text,
  to_status text NOT NULL,
  actor_type text NOT NULL CHECK (actor_type IN ('customer','staff','system')),
  actor_user_id uuid REFERENCES public.auth_users(id) ON DELETE RESTRICT,
  actor_staff_id uuid REFERENCES public.staff_profiles(id) ON DELETE RESTRICT,
  customer_note text NOT NULL DEFAULT '' CHECK (length(customer_note) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((actor_type = 'customer' AND actor_user_id IS NOT NULL AND actor_staff_id IS NULL)
      OR (actor_type = 'staff' AND actor_staff_id IS NOT NULL AND actor_user_id IS NULL)
      OR (actor_type = 'system' AND actor_user_id IS NULL AND actor_staff_id IS NULL))
);
CREATE INDEX IF NOT EXISTS complaint_events_history_idx ON public.complaint_events(complaint_id, created_at);
COMMENT ON COLUMN public.complaint_events.customer_note IS 'Customer-visible explanation of the decision. Internal reasoning belongs in support internal notes, never here.';
DROP TRIGGER IF EXISTS complaint_events_immutable ON public.complaint_events;
CREATE TRIGGER complaint_events_immutable BEFORE UPDATE OR DELETE ON public.complaint_events
  FOR EACH ROW EXECUTE FUNCTION public.mgt_prevent_phase4_event_mutation();
ALTER TABLE public.complaint_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY p_system_all ON public.complaint_events FOR ALL TO mgt_app USING (public.mgt_ctx() = 'system') WITH CHECK (public.mgt_ctx() = 'system');
CREATE POLICY p_customer_own ON public.complaint_events FOR SELECT TO mgt_app
  USING (public.mgt_ctx() = 'customer' AND customer_id = public.mgt_ctx_customer_id());
CREATE POLICY p_customer_record ON public.complaint_events FOR INSERT TO mgt_app
  WITH CHECK (public.mgt_ctx() = 'customer' AND customer_id = public.mgt_ctx_customer_id() AND actor_type = 'customer'
              AND actor_user_id = public.mgt_ctx_user_id() AND from_status IS NULL AND to_status = 'open');
CREATE POLICY p_staff_branch ON public.complaint_events FOR ALL TO mgt_app
  USING (public.mgt_ctx() = 'staff' AND EXISTS (SELECT 1 FROM public.complaints c WHERE c.id = complaint_id))
  WITH CHECK (public.mgt_ctx() = 'staff' AND EXISTS (SELECT 1 FROM public.complaints c WHERE c.id = complaint_id));
GRANT SELECT, INSERT ON public.complaint_events TO mgt_app;

-- Customers may read and raise their own complaints, never change them.
DROP POLICY IF EXISTS p_customer_own ON public.complaints;
CREATE POLICY p_customer_own ON public.complaints FOR SELECT TO mgt_app
  USING (public.mgt_ctx() = 'customer' AND customer_id = public.mgt_ctx_customer_id());
DROP POLICY IF EXISTS p_customer_raise ON public.complaints;
CREATE POLICY p_customer_raise ON public.complaints FOR INSERT TO mgt_app
  WITH CHECK (public.mgt_ctx() = 'customer' AND customer_id = public.mgt_ctx_customer_id() AND status = 'open'
              AND resolution = '' AND resolved_by IS NULL AND resolved_at IS NULL
              AND EXISTS (SELECT 1 FROM public.service_orders o WHERE o.id = service_order_id AND o.customer_id = public.mgt_ctx_customer_id()));
-- Customers can see rework that was opened against their own complaint (status only via API).
DROP POLICY IF EXISTS p_customer_own ON public.rework_tasks;
CREATE POLICY p_customer_own ON public.rework_tasks FOR SELECT TO mgt_app
  USING (public.mgt_ctx() = 'customer' AND EXISTS (SELECT 1 FROM public.service_orders o WHERE o.id = service_order_id AND o.customer_id = public.mgt_ctx_customer_id()));

-- Reviews of completed services.
DROP POLICY IF EXISTS p_customer_own ON public.customer_reviews;
CREATE POLICY p_customer_own ON public.customer_reviews FOR SELECT TO mgt_app
  USING (public.mgt_ctx() = 'customer' AND customer_id = public.mgt_ctx_customer_id());
DROP POLICY IF EXISTS p_customer_review ON public.customer_reviews;
CREATE POLICY p_customer_review ON public.customer_reviews FOR INSERT TO mgt_app
  WITH CHECK (public.mgt_ctx() = 'customer' AND customer_id = public.mgt_ctx_customer_id() AND visibility = 'private'
              AND EXISTS (SELECT 1 FROM public.service_orders o WHERE o.id = service_order_id AND o.customer_id = public.mgt_ctx_customer_id() AND o.status = 'completed'));
ALTER TABLE public.customer_reviews DROP CONSTRAINT IF EXISTS customer_reviews_comments_length_check;
ALTER TABLE public.customer_reviews ADD CONSTRAINT customer_reviews_comments_length_check CHECK (length(comments) <= 2000) NOT VALID;

-- ---------------------------------------------------------------- 3. support request types
ALTER TABLE public.support_tickets
  ADD COLUMN IF NOT EXISTS request_type text NOT NULL DEFAULT 'support',
  ADD COLUMN IF NOT EXISTS requested_resolution text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS complaint_id uuid REFERENCES public.complaints(id) ON DELETE RESTRICT;
ALTER TABLE public.support_tickets DROP CONSTRAINT IF EXISTS support_tickets_request_type_check;
ALTER TABLE public.support_tickets ADD CONSTRAINT support_tickets_request_type_check
  CHECK (request_type IN ('support','complaint','rework','account_closure'));
ALTER TABLE public.support_tickets DROP CONSTRAINT IF EXISTS support_tickets_requested_resolution_check;
ALTER TABLE public.support_tickets ADD CONSTRAINT support_tickets_requested_resolution_check CHECK (length(requested_resolution) <= 2000);
-- Superset of the 0006 list: every existing value stays valid.
ALTER TABLE public.support_tickets DROP CONSTRAINT IF EXISTS support_tickets_category_check;
ALTER TABLE public.support_tickets ADD CONSTRAINT support_tickets_category_check CHECK (category IN (
  'booking','rescheduling','cancellation','laundry_service','cleaning_service','payment_invoice','refund','fulfilment',
  'account_access','general','quotation','complaint','rework','account_closure'));
CREATE UNIQUE INDEX IF NOT EXISTS support_tickets_complaint_uq ON public.support_tickets(complaint_id) WHERE complaint_id IS NOT NULL;
-- At most one open account-closure request per customer.
CREATE UNIQUE INDEX IF NOT EXISTS support_tickets_open_closure_uq ON public.support_tickets(customer_id)
  WHERE request_type = 'account_closure' AND status NOT IN ('resolved','closed');

-- ---------------------------------------------------------------- 4. addresses and business details
ALTER TABLE public.customer_addresses ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE public.customer_addresses DROP CONSTRAINT IF EXISTS customer_addresses_archived_not_default_check;
ALTER TABLE public.customer_addresses ADD CONSTRAINT customer_addresses_archived_not_default_check
  CHECK (archived_at IS NULL OR is_default = false) NOT VALID;
CREATE INDEX IF NOT EXISTS customer_addresses_active_idx ON public.customer_addresses(customer_id) WHERE archived_at IS NULL;

ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS billing_details jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.customers DROP CONSTRAINT IF EXISTS customers_billing_details_object_check;
ALTER TABLE public.customers ADD CONSTRAINT customers_billing_details_object_check
  CHECK (jsonb_typeof(billing_details) = 'object' AND pg_column_size(billing_details) <= 4000) NOT VALID;

-- ---------------------------------------------------------------- 5. customer column allow-lists
DROP TRIGGER IF EXISTS zz_customers_customer_columns ON public.customers;
CREATE TRIGGER zz_customers_customer_columns BEFORE UPDATE ON public.customers FOR EACH ROW
  EXECUTE FUNCTION public.mgt_guard_context_columns('customer','display_name','phone','communication_preferences','business_name','billing_details','updated_at');
DROP TRIGGER IF EXISTS zz_customer_addresses_customer_columns ON public.customer_addresses;
CREATE TRIGGER zz_customer_addresses_customer_columns BEFORE UPDATE ON public.customer_addresses FOR EACH ROW
  EXECUTE FUNCTION public.mgt_guard_context_columns('customer','label','address','zone_id','access_instructions','is_default','archived_at','updated_at');
DROP TRIGGER IF EXISTS zz_bookings_customer_columns ON public.bookings;
CREATE TRIGGER zz_bookings_customer_columns BEFORE UPDATE ON public.bookings FOR EACH ROW
  EXECUTE FUNCTION public.mgt_guard_context_columns('customer','status','capacity_slot_id','capacity_reserved','requested_start','requested_end','customer_notes','address_id','updated_at');

-- ---------------------------------------------------------------- 6. routine privileges (as 0007)
-- Trigger functions need no EXECUTE grant; nothing new is callable directly by PUBLIC or mgt_app.
REVOKE EXECUTE ON FUNCTION public.mgt_record_service_progress(), public.mgt_guard_complaint_transition() FROM PUBLIC, mgt_app;

COMMENT ON COLUMN public.customer_addresses.archived_at IS 'Customer removed the address from their list. Rows are never deleted so historical bookings keep their address.';
COMMENT ON COLUMN public.customers.billing_details IS 'Business billing details (KRA PIN, billing email/phone, billing address, contact person). Validated by the API.';
