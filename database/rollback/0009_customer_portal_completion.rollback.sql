-- Reverse of 0009_customer_portal_completion.sql. Run as mgt_migrator inside one transaction,
-- only after a verified backup and only together with redeploying the pre-0009 API.
--
-- DATA NOTE: dropping service_progress_events and complaint_events discards their history, and
-- dropping the new columns discards archived-address flags, business billing details, complaint
-- request kinds and support request types. Export these tables first if any rows matter:
--   \copy public.service_progress_events TO 'service_progress_events.csv' CSV HEADER
--   \copy public.complaint_events TO 'complaint_events.csv' CSV HEADER
-- Rows that use the new support categories (quotation, complaint, rework, account_closure) would
-- violate the restored 0006 category check, so this script stops if any exist.
BEGIN;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.support_tickets WHERE category IN ('quotation','complaint','rework','account_closure')) THEN
    RAISE EXCEPTION 'Support tickets use Phase 6 categories; reclassify or export them before rolling back 0009';
  END IF;
END $$;

-- 5. restore the 0007 allow-lists
DROP TRIGGER IF EXISTS zz_customers_customer_columns ON public.customers;
CREATE TRIGGER zz_customers_customer_columns BEFORE UPDATE ON public.customers FOR EACH ROW
  EXECUTE FUNCTION public.mgt_guard_context_columns('customer','display_name','phone','communication_preferences','updated_at');
DROP TRIGGER IF EXISTS zz_customer_addresses_customer_columns ON public.customer_addresses;
CREATE TRIGGER zz_customer_addresses_customer_columns BEFORE UPDATE ON public.customer_addresses FOR EACH ROW
  EXECUTE FUNCTION public.mgt_guard_context_columns('customer','label','address','zone_id','access_instructions','is_default','updated_at');
DROP TRIGGER IF EXISTS zz_bookings_customer_columns ON public.bookings;
CREATE TRIGGER zz_bookings_customer_columns BEFORE UPDATE ON public.bookings FOR EACH ROW
  EXECUTE FUNCTION public.mgt_guard_context_columns('customer','status','capacity_slot_id','capacity_reserved','requested_start','requested_end','updated_at');

-- 4. addresses and business details
DROP INDEX IF EXISTS public.customer_addresses_active_idx;
ALTER TABLE public.customer_addresses DROP CONSTRAINT IF EXISTS customer_addresses_archived_not_default_check;
ALTER TABLE public.customer_addresses DROP COLUMN IF EXISTS archived_at;
ALTER TABLE public.customers DROP CONSTRAINT IF EXISTS customers_billing_details_object_check;
ALTER TABLE public.customers DROP COLUMN IF EXISTS billing_details;

-- 3. support request types
DROP INDEX IF EXISTS public.support_tickets_open_closure_uq;
DROP INDEX IF EXISTS public.support_tickets_complaint_uq;
ALTER TABLE public.support_tickets DROP CONSTRAINT IF EXISTS support_tickets_category_check;
ALTER TABLE public.support_tickets ADD CONSTRAINT support_tickets_category_check CHECK (category IN (
  'booking','rescheduling','cancellation','laundry_service','cleaning_service','payment_invoice','refund','fulfilment','account_access','general'));
ALTER TABLE public.support_tickets DROP CONSTRAINT IF EXISTS support_tickets_requested_resolution_check;
ALTER TABLE public.support_tickets DROP CONSTRAINT IF EXISTS support_tickets_request_type_check;
ALTER TABLE public.support_tickets DROP COLUMN IF EXISTS complaint_id, DROP COLUMN IF EXISTS requested_resolution, DROP COLUMN IF EXISTS request_type;

-- 2. complaints
DROP POLICY IF EXISTS p_customer_own ON public.customer_reviews;
DROP POLICY IF EXISTS p_customer_review ON public.customer_reviews;
ALTER TABLE public.customer_reviews DROP CONSTRAINT IF EXISTS customer_reviews_comments_length_check;
DROP POLICY IF EXISTS p_customer_own ON public.rework_tasks;
DROP POLICY IF EXISTS p_customer_own ON public.complaints;
DROP POLICY IF EXISTS p_customer_raise ON public.complaints;
DROP TABLE IF EXISTS public.complaint_events;
DROP TRIGGER IF EXISTS complaints_status_guard ON public.complaints;
DROP FUNCTION IF EXISTS public.mgt_guard_complaint_transition();
ALTER TABLE public.complaints DROP CONSTRAINT IF EXISTS complaints_order_booking_customer_fk;
ALTER TABLE public.complaints DROP CONSTRAINT IF EXISTS complaints_text_lengths_check;
ALTER TABLE public.complaints DROP CONSTRAINT IF EXISTS complaints_request_kind_check;
ALTER TABLE public.complaints DROP COLUMN IF EXISTS booking_id, DROP COLUMN IF EXISTS requested_resolution, DROP COLUMN IF EXISTS request_kind;

-- 1. progress history
DROP TRIGGER IF EXISTS zz_laundry_jobs_progress ON public.laundry_jobs;
DROP TRIGGER IF EXISTS zz_cleaning_jobs_progress ON public.cleaning_jobs;
DROP TRIGGER IF EXISTS zz_fulfilment_legs_progress ON public.fulfilment_legs;
DROP TABLE IF EXISTS public.service_progress_events;
DROP FUNCTION IF EXISTS public.mgt_record_service_progress();

DELETE FROM public.schema_migrations WHERE version = '0009_customer_portal_completion.sql';
COMMIT;
