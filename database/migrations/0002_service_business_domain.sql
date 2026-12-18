-- MGT Phase 2 business-domain foundation.
-- Source-reviewed only in the current execution environment; NOT applied to PostgreSQL.
-- All commercial amounts remain configurable; no price values are seeded.

CREATE TABLE public.branches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  address jsonb NOT NULL DEFAULT '{}'::jsonb,
  timezone text NOT NULL DEFAULT 'Africa/Nairobi',
  is_active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (length(trim(code)) BETWEEN 2 AND 40),
  CHECK (length(trim(name)) BETWEEN 2 AND 160)
);

CREATE TABLE public.equipment_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_code text NOT NULL UNIQUE,
  name text NOT NULL,
  asset_type text NOT NULL,
  branch_id uuid REFERENCES public.branches(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'available' CHECK (status IN ('available','in_use','maintenance','retired')),
  capability_codes text[] NOT NULL DEFAULT '{}',
  maintenance_due_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.service_zones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  description text,
  coverage jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.service_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  service_family text NOT NULL CHECK (service_family IN ('laundry','cleaning')),
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, service_family)
);

CREATE TABLE public.services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid NOT NULL,
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  service_family text NOT NULL CHECK (service_family IN ('laundry','cleaning')),
  customer_segment text NOT NULL CHECK (customer_segment IN ('residential','commercial','both')),
  fulfilment_modes text[] NOT NULL DEFAULT '{}',
  pricing_basis text[] NOT NULL DEFAULT '{}',
  capability_requirements text[] NOT NULL DEFAULT '{}',
  implementation_status text NOT NULL DEFAULT 'planned'
    CHECK (implementation_status IN ('planned','in_progress','implemented','verified')),
  readiness_status text NOT NULL DEFAULT 'not_assessed'
    CHECK (readiness_status IN ('not_assessed','blocked','incomplete','ready')),
  public_visible boolean NOT NULL DEFAULT false,
  quote_request_enabled boolean NOT NULL DEFAULT false,
  bookable boolean NOT NULL DEFAULT false,
  paused boolean NOT NULL DEFAULT false,
  effective_from timestamptz,
  effective_until timestamptz,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, service_family),
  FOREIGN KEY (category_id, service_family) REFERENCES public.service_categories(id, service_family) ON DELETE RESTRICT,
  CHECK (cardinality(fulfilment_modes) = 0 OR fulfilment_modes <@ ARRAY['collection_delivery','branch_dropoff','onsite']::text[]),
  CHECK (cardinality(pricing_basis) = 0 OR pricing_basis <@ ARRAY['per_kg','per_item','per_garment','fixed_package','per_room','per_area','hourly','team_hour','site_quote','hybrid','recurring_package']::text[]),
  CHECK (effective_until IS NULL OR effective_from IS NULL OR effective_until > effective_from),
  CHECK (NOT bookable OR public_visible),
  CHECK (NOT quote_request_enabled OR public_visible),
  CHECK (NOT public_visible OR (implementation_status = 'verified' AND readiness_status = 'ready' AND NOT paused))
);
CREATE INDEX services_public_catalogue_idx ON public.services(service_family, public_visible, bookable) WHERE public_visible;

INSERT INTO public.service_categories(code, name, description, service_family, sort_order) VALUES
  ('LAUNDRY','Laundry','Laundry and garment-care service family','laundry',10),
  ('RESIDENTIAL_CLEANING','Residential Cleaning','Residential cleaning service family','cleaning',20),
  ('COMMERCIAL_CLEANING','Office & Commercial Cleaning','Office and commercial cleaning service family','cleaning',30),
  ('SPECIALIST_CLEANING','Specialist Cleaning','Capability-gated specialist cleaning services','cleaning',40)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.services(category_id, code, name, description, service_family, customer_segment, fulfilment_modes, pricing_basis, capability_requirements)
SELECT c.id, v.code, v.name, v.description, v.service_family, v.customer_segment, v.fulfilment_modes, v.pricing_basis, v.capability_requirements
FROM (VALUES
  ('LAUNDRY','LND-WF','Wash & Fold','Wash, dry, fold, inspect and pack','laundry','both',ARRAY['collection_delivery','branch_dropoff']::text[],ARRAY['per_kg']::text[],ARRAY['laundry_intake','washing','drying','quality_control']::text[]),
  ('LAUNDRY','LND-WI','Wash & Iron','Wash, dry, iron, inspect and pack','laundry','both',ARRAY['collection_delivery','branch_dropoff']::text[],ARRAY['per_kg','per_garment']::text[],ARRAY['laundry_intake','washing','drying','ironing','quality_control']::text[]),
  ('LAUNDRY','LND-IO','Iron Only','Garment intake, pressing and inspection','laundry','both',ARRAY['collection_delivery','branch_dropoff']::text[],ARRAY['per_garment']::text[],ARRAY['garment_intake','ironing','quality_control']::text[]),
  ('LAUNDRY','LND-DC','Dry Cleaning','Specialist garment cleaning','laundry','both',ARRAY['collection_delivery','branch_dropoff']::text[],ARRAY['per_garment']::text[],ARRAY['specialist_supplier','garment_assessment','quality_control']::text[]),
  ('LAUNDRY','LND-BB','Duvets & Bulky Bedding','Cleaning of duvets, blankets and bulky bedding','laundry','both',ARRAY['collection_delivery','branch_dropoff']::text[],ARRAY['per_item','fixed_package']::text[],ARRAY['bulky_equipment','drying_capacity','quality_control']::text[]),
  ('LAUNDRY','LND-ST','Stain & Special Treatment','Approved stain assessment and specialist treatment','laundry','both',ARRAY['collection_delivery','branch_dropoff']::text[],ARRAY['per_item','per_garment']::text[],ARRAY['stain_assessment','specialist_training','customer_approval']::text[]),
  ('LAUNDRY','LND-DL','Delicate & Hand Wash','Care-led processing for delicate garments','laundry','both',ARRAY['collection_delivery','branch_dropoff']::text[],ARRAY['per_garment','per_kg']::text[],ARRAY['delicate_handling','trained_staff','quality_control']::text[]),
  ('LAUNDRY','LND-CL','Commercial Laundry','Laundry programmes for business customers','laundry','commercial',ARRAY['collection_delivery','branch_dropoff']::text[],ARRAY['per_kg','fixed_package','hybrid']::text[],ARRAY['commercial_capacity','contract_terms','quality_control']::text[]),
  ('RESIDENTIAL_CLEANING','CLN-RS','Residential Standard Cleaning','Routine household cleaning','cleaning','residential',ARRAY['onsite']::text[],ARRAY['per_room','per_area','fixed_package','hourly']::text[],ARRAY['cleaning_team','residential_checklist','quality_control']::text[]),
  ('RESIDENTIAL_CLEANING','CLN-RD','Residential Deep Cleaning','Detailed household deep cleaning','cleaning','residential',ARRAY['onsite']::text[],ARRAY['per_room','per_area','fixed_package','hourly']::text[],ARRAY['deep_cleaning_equipment','cleaning_team','deep_cleaning_checklist']::text[]),
  ('RESIDENTIAL_CLEANING','CLN-RM','Move-in / Move-out Cleaning','Property turnover cleaning','cleaning','residential',ARRAY['onsite']::text[],ARRAY['per_area','fixed_package','site_quote']::text[],ARRAY['property_assessment','cleaning_team','turnover_checklist']::text[]),
  ('COMMERCIAL_CLEANING','CLN-OF','Office Cleaning','Scheduled office cleaning','cleaning','commercial',ARRAY['onsite']::text[],ARRAY['per_area','hourly','team_hour','recurring_package','site_quote']::text[],ARRAY['commercial_team','site_access','commercial_checklist']::text[]),
  ('COMMERCIAL_CLEANING','CLN-CP','Commercial Premises Cleaning','Cleaning for business premises','cleaning','commercial',ARRAY['onsite']::text[],ARRAY['per_area','hourly','team_hour','site_quote']::text[],ARRAY['commercial_team','site_access','commercial_checklist']::text[]),
  ('SPECIALIST_CLEANING','CLN-PC','Post-construction Cleaning','Specialist post-construction cleaning','cleaning','both',ARRAY['onsite']::text[],ARRAY['site_quote','per_area']::text[],ARRAY['risk_assessment','specialist_equipment','ppe']::text[]),
  ('SPECIALIST_CLEANING','CLN-UP','Upholstery, Carpet & Mattress Cleaning','Specialist fabric and surface cleaning','cleaning','both',ARRAY['onsite']::text[],ARRAY['per_item','per_area','site_quote']::text[],ARRAY['specialist_equipment','material_assessment','trained_staff']::text[])
) AS v(category_code, code, name, description, service_family, customer_segment, fulfilment_modes, pricing_basis, capability_requirements)
JOIN public.service_categories c ON c.code = v.category_code
ON CONFLICT (code) DO NOTHING;

CREATE TABLE public.service_variants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id uuid NOT NULL REFERENCES public.services(id) ON DELETE RESTRICT,
  code text NOT NULL,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  attributes jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (service_id, code)
);

CREATE TABLE public.branch_service_availability (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  service_id uuid NOT NULL REFERENCES public.services(id) ON DELETE RESTRICT,
  fulfilment_mode text NOT NULL CHECK (fulfilment_mode IN ('collection_delivery','branch_dropoff','onsite')),
  is_enabled boolean NOT NULL DEFAULT false,
  capacity_per_slot integer CHECK (capacity_per_slot IS NULL OR capacity_per_slot >= 0),
  operating_rules jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (branch_id, service_id, fulfilment_mode)
);

CREATE TABLE public.service_zone_availability (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  zone_id uuid NOT NULL REFERENCES public.service_zones(id) ON DELETE RESTRICT,
  service_id uuid NOT NULL REFERENCES public.services(id) ON DELETE RESTRICT,
  fulfilment_mode text NOT NULL CHECK (fulfilment_mode IN ('collection_delivery','branch_dropoff','onsite')),
  is_enabled boolean NOT NULL DEFAULT false,
  fee_rule jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (zone_id, service_id, fulfilment_mode)
);

CREATE TABLE public.service_capacity_slots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id uuid REFERENCES public.branches(id) ON DELETE RESTRICT,
  service_id uuid NOT NULL REFERENCES public.services(id) ON DELETE RESTRICT,
  fulfilment_mode text NOT NULL CHECK (fulfilment_mode IN ('collection_delivery','branch_dropoff','onsite')),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  capacity integer NOT NULL CHECK (capacity >= 0),
  reserved integer NOT NULL DEFAULT 0 CHECK (reserved >= 0),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at),
  CHECK (reserved <= capacity)
);
CREATE INDEX service_capacity_slot_lookup_idx ON public.service_capacity_slots(service_id, branch_id, starts_at) WHERE status = 'open';

CREATE TABLE public.service_readiness_checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id uuid NOT NULL REFERENCES public.services(id) ON DELETE RESTRICT,
  check_code text NOT NULL,
  label text NOT NULL,
  is_required boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','passed','failed','waived')),
  evidence_reference text,
  checked_by uuid,
  checked_at timestamptz,
  notes text NOT NULL DEFAULT '',
  UNIQUE (service_id, check_code),
  CHECK (status <> 'waived' OR NOT is_required OR length(trim(notes)) > 0)
);

INSERT INTO public.service_readiness_checks(service_id, check_code, label, is_required)
SELECT s.id, checks.check_code, checks.label, checks.is_required
FROM public.services s
CROSS JOIN (VALUES
  ('approved_scope','Service scope and customer disclosures confirmed',true),
  ('pricing_configured','Approved pricing rules configured',true),
  ('staff_capability','Required staff skills and capacity verified',true),
  ('equipment_supplies','Required equipment and supplies available',true),
  ('service_coverage','Branch and service-zone coverage configured',true),
  ('operating_schedule','Operating hours and scheduling capacity configured',true),
  ('quality_procedure','Quality-control and exception procedure approved',true),
  ('customer_terms','Customer terms and approval path configured',true)
) AS checks(check_code, label, is_required)
ON CONFLICT (service_id, check_code) DO NOTHING;

CREATE TABLE public.service_readiness_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id uuid NOT NULL REFERENCES public.services(id) ON DELETE RESTRICT,
  readiness_check_id uuid NOT NULL REFERENCES public.service_readiness_checks(id) ON DELETE RESTRICT,
  actor_id uuid,
  previous_state jsonb NOT NULL,
  new_state jsonb NOT NULL,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX service_readiness_events_service_idx ON public.service_readiness_events(service_id, created_at DESC);

CREATE TABLE public.service_publication_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id uuid NOT NULL REFERENCES public.services(id) ON DELETE RESTRICT,
  actor_id uuid,
  action text NOT NULL CHECK (action IN ('publish','unpublish','pause','resume','enable_booking','disable_booking','enable_quote_requests','disable_quote_requests','readiness_changed')),
  previous_state jsonb NOT NULL,
  new_state jsonb NOT NULL,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX service_publication_events_service_idx ON public.service_publication_events(service_id, created_at DESC);

CREATE TABLE public.service_category_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid NOT NULL REFERENCES public.service_categories(id) ON DELETE RESTRICT,
  actor_id uuid,
  previous_state jsonb NOT NULL,
  new_state jsonb NOT NULL,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX service_category_events_category_idx ON public.service_category_events(category_id, created_at DESC);

CREATE TABLE public.price_books (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  currency char(3) NOT NULL DEFAULT 'KES',
  branch_id uuid REFERENCES public.branches(id) ON DELETE RESTRICT,
  customer_segment text NOT NULL DEFAULT 'both' CHECK (customer_segment IN ('residential','commercial','both')),
  effective_from timestamptz NOT NULL,
  effective_until timestamptz,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','retired')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (effective_until IS NULL OR effective_until > effective_from)
);

CREATE TABLE public.price_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  price_book_id uuid NOT NULL REFERENCES public.price_books(id) ON DELETE RESTRICT,
  service_id uuid NOT NULL REFERENCES public.services(id) ON DELETE RESTRICT,
  variant_id uuid REFERENCES public.service_variants(id) ON DELETE RESTRICT,
  pricing_basis text NOT NULL CHECK (pricing_basis IN ('per_kg','per_item','per_garment','fixed_package','per_room','per_area','hourly','team_hour','site_quote','hybrid','recurring_package')),
  unit_label text NOT NULL,
  unit_rate numeric(14,2),
  minimum_quantity numeric(12,3) CHECK (minimum_quantity IS NULL OR minimum_quantity >= 0),
  minimum_charge numeric(14,2) CHECK (minimum_charge IS NULL OR minimum_charge >= 0),
  increment_quantity numeric(12,3) CHECK (increment_quantity IS NULL OR increment_quantity > 0),
  rounding_mode text NOT NULL DEFAULT 'none' CHECK (rounding_mode IN ('none','ceil','nearest')),
  rounding_scale integer NOT NULL DEFAULT 2 CHECK (rounding_scale BETWEEN 0 AND 3),
  tax_code text,
  inclusions jsonb NOT NULL DEFAULT '[]'::jsonb,
  exclusions jsonb NOT NULL DEFAULT '[]'::jsonb,
  conditions jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (unit_rate IS NULL OR unit_rate >= 0),
  CHECK (pricing_basis = 'site_quote' OR unit_rate IS NOT NULL)
);
CREATE INDEX price_rules_lookup_idx ON public.price_rules(service_id, price_book_id, is_active);

CREATE TABLE public.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  external_auth_subject text UNIQUE,
  customer_type text NOT NULL DEFAULT 'individual' CHECK (customer_type IN ('individual','business')),
  display_name text NOT NULL,
  email text,
  phone text,
  business_name text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','archived')),
  communication_preferences jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (length(trim(display_name)) > 0)
);
CREATE INDEX customers_phone_idx ON public.customers(phone);

CREATE TABLE public.customer_addresses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  label text NOT NULL DEFAULT 'Primary',
  address jsonb NOT NULL,
  zone_id uuid REFERENCES public.service_zones(id) ON DELETE RESTRICT,
  access_instructions text NOT NULL DEFAULT '',
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX customer_addresses_customer_idx ON public.customer_addresses(customer_id);

CREATE TABLE public.cleaning_contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_number text NOT NULL UNIQUE,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  service_id uuid NOT NULL REFERENCES public.services(id) ON DELETE RESTRICT,
  branch_id uuid REFERENCES public.branches(id) ON DELETE RESTRICT,
  scope_snapshot jsonb NOT NULL,
  service_level jsonb NOT NULL DEFAULT '{}'::jsonb,
  price_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  starts_on date NOT NULL,
  ends_on date,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','pending_approval','active','suspended','expired','terminated')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_on IS NULL OR ends_on >= starts_on)
);

CREATE TABLE public.quotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quote_number text NOT NULL UNIQUE,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  service_id uuid NOT NULL REFERENCES public.services(id) ON DELETE RESTRICT,
  branch_id uuid REFERENCES public.branches(id) ON DELETE RESTRICT,
  address_id uuid REFERENCES public.customer_addresses(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','issued','awaiting_approval','approved','declined','expired','superseded','cancelled')),
  quote_channel text NOT NULL DEFAULT 'public' CHECK (quote_channel IN ('public','staff','internal_test')),
  currency char(3) NOT NULL DEFAULT 'KES',
  subtotal numeric(14,2) NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
  fees numeric(14,2) NOT NULL DEFAULT 0 CHECK (fees >= 0),
  tax numeric(14,2) NOT NULL DEFAULT 0 CHECK (tax >= 0),
  total numeric(14,2) NOT NULL DEFAULT 0 CHECK (total >= 0),
  valid_until timestamptz,
  current_revision integer NOT NULL DEFAULT 1 CHECK (current_revision > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.quote_revisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quote_id uuid NOT NULL REFERENCES public.quotes(id) ON DELETE RESTRICT,
  revision integer NOT NULL CHECK (revision > 0),
  scope_snapshot jsonb NOT NULL,
  pricing_snapshot jsonb NOT NULL,
  subtotal numeric(14,2) NOT NULL CHECK (subtotal >= 0),
  fees numeric(14,2) NOT NULL DEFAULT 0 CHECK (fees >= 0),
  tax numeric(14,2) NOT NULL DEFAULT 0 CHECK (tax >= 0),
  total numeric(14,2) NOT NULL CHECK (total >= 0),
  change_reason text NOT NULL DEFAULT '',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (quote_id, revision)
);

CREATE TABLE public.quote_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quote_id uuid NOT NULL REFERENCES public.quotes(id) ON DELETE RESTRICT,
  revision integer NOT NULL,
  decision text NOT NULL CHECK (decision IN ('approved','declined','requested_change')),
  decision_channel text NOT NULL CHECK (decision_channel IN ('customer_portal','email','sms','whatsapp','staff_assisted','other')),
  actor_reference text,
  notes text NOT NULL DEFAULT '',
  decided_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (quote_id, revision) REFERENCES public.quote_revisions(quote_id, revision) ON DELETE RESTRICT
);

CREATE TABLE public.scope_change_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quote_id uuid,
  booking_id uuid,
  service_order_id uuid,
  original_scope jsonb NOT NULL,
  proposed_scope jsonb NOT NULL,
  original_total numeric(14,2) CHECK (original_total IS NULL OR original_total >= 0),
  revised_total numeric(14,2) CHECK (revised_total IS NULL OR revised_total >= 0),
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'awaiting_approval' CHECK (status IN ('draft','awaiting_approval','approved','declined','cancelled')),
  requested_by uuid,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(quote_id, booking_id, service_order_id) = 1)
);

CREATE TABLE public.bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_number text NOT NULL UNIQUE,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  service_id uuid NOT NULL REFERENCES public.services(id) ON DELETE RESTRICT,
  variant_id uuid REFERENCES public.service_variants(id) ON DELETE RESTRICT,
  quote_id uuid REFERENCES public.quotes(id) ON DELETE RESTRICT,
  branch_id uuid REFERENCES public.branches(id) ON DELETE RESTRICT,
  capacity_slot_id uuid REFERENCES public.service_capacity_slots(id) ON DELETE RESTRICT,
  capacity_reserved boolean NOT NULL DEFAULT false,
  address_id uuid REFERENCES public.customer_addresses(id) ON DELETE RESTRICT,
  fulfilment_mode text NOT NULL CHECK (fulfilment_mode IN ('collection_delivery','branch_dropoff','onsite')),
  requested_start timestamptz,
  requested_end timestamptz,
  status text NOT NULL DEFAULT 'requested' CHECK (status IN ('draft','requested','assessment','quote_issued','awaiting_approval','confirmed','in_service','fulfilled','closed','declined','cancelled','no_show')),
  booking_channel text NOT NULL DEFAULT 'public' CHECK (booking_channel IN ('public','staff','internal_test')),
  created_by_staff_id uuid,
  customer_notes text NOT NULL DEFAULT '',
  scope_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  price_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  estimated_total numeric(14,2) CHECK (estimated_total IS NULL OR estimated_total >= 0),
  currency char(3) NOT NULL DEFAULT 'KES',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (requested_end IS NULL OR requested_start IS NULL OR requested_end > requested_start)
);
CREATE INDEX bookings_customer_created_idx ON public.bookings(customer_id, created_at DESC);
CREATE INDEX bookings_status_start_idx ON public.bookings(status, requested_start);

CREATE TABLE public.booking_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE RESTRICT,
  from_status text,
  to_status text NOT NULL,
  actor_id uuid,
  reason text NOT NULL DEFAULT '',
  event_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.mgt_record_booking_status_event()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status IS DISTINCT FROM NEW.status THEN
    INSERT INTO public.booking_events(booking_id, from_status, to_status, actor_id, reason, event_data)
    VALUES (NEW.id, OLD.status, NEW.status,
      nullif(current_setting('mgt.actor_id', true), '')::uuid,
      coalesce(nullif(current_setting('mgt.change_reason', true), ''), 'Booking status changed'),
      jsonb_build_object('booking_channel', NEW.booking_channel));
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER bookings_status_event AFTER UPDATE OF status ON public.bookings
FOR EACH ROW EXECUTE FUNCTION public.mgt_record_booking_status_event();

ALTER TABLE public.scope_change_requests
  ADD CONSTRAINT scope_change_requests_quote_fk FOREIGN KEY (quote_id) REFERENCES public.quotes(id) ON DELETE RESTRICT,
  ADD CONSTRAINT scope_change_requests_booking_fk FOREIGN KEY (booking_id) REFERENCES public.bookings(id) ON DELETE RESTRICT;

CREATE TABLE public.service_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number text NOT NULL UNIQUE,
  booking_id uuid NOT NULL UNIQUE REFERENCES public.bookings(id) ON DELETE RESTRICT,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  service_family text NOT NULL CHECK (service_family IN ('laundry','cleaning')),
  status text NOT NULL DEFAULT 'accepted' CHECK (status IN ('accepted','scheduled','in_progress','quality_check','ready','completed','on_hold','cancelled','rework')),
  approved_total numeric(14,2) CHECK (approved_total IS NULL OR approved_total >= 0),
  final_total numeric(14,2) CHECK (final_total IS NULL OR final_total >= 0),
  currency char(3) NOT NULL DEFAULT 'KES',
  accepted_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.scope_change_requests
  ADD CONSTRAINT scope_change_requests_service_order_fk FOREIGN KEY (service_order_id) REFERENCES public.service_orders(id) ON DELETE RESTRICT;

CREATE OR REPLACE FUNCTION public.mgt_guard_service_order_family()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  booking_family text;
BEGIN
  SELECT s.service_family INTO booking_family
  FROM public.bookings b JOIN public.services s ON s.id = b.service_id
  WHERE b.id = NEW.booking_id;
  IF booking_family IS NULL OR booking_family <> NEW.service_family THEN
    RAISE EXCEPTION 'Service order family must match the booked service family' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER service_orders_family_guard
BEFORE INSERT OR UPDATE OF booking_id, service_family ON public.service_orders
FOR EACH ROW EXECUTE FUNCTION public.mgt_guard_service_order_family();

CREATE OR REPLACE FUNCTION public.mgt_guard_typed_service_family()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  actual_family text;
  expected_family text;
BEGIN
  expected_family := CASE TG_TABLE_NAME
    WHEN 'laundry_jobs' THEN 'laundry'
    WHEN 'cleaning_jobs' THEN 'cleaning'
    WHEN 'cleaning_contracts' THEN 'cleaning'
    WHEN 'cleaning_recurring_schedules' THEN 'cleaning'
    ELSE NULL END;
  IF TG_TABLE_NAME IN ('laundry_jobs','cleaning_jobs') THEN
    SELECT service_family INTO actual_family FROM public.service_orders WHERE id = NEW.service_order_id;
  ELSE
    SELECT service_family INTO actual_family FROM public.services WHERE id = NEW.service_id;
  END IF;
  IF actual_family IS DISTINCT FROM expected_family THEN
    RAISE EXCEPTION '% must reference a % service, found %', TG_TABLE_NAME, expected_family, actual_family USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER cleaning_contracts_family_guard BEFORE INSERT OR UPDATE OF service_id ON public.cleaning_contracts
FOR EACH ROW EXECUTE FUNCTION public.mgt_guard_typed_service_family();

CREATE TABLE public.laundry_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_order_id uuid NOT NULL UNIQUE REFERENCES public.service_orders(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'intake' CHECK (status IN ('intake','inspection','awaiting_approval','sorting','washing','treatment','drying','finishing','quality_check','rework','packaging','ready','released','closed','on_hold')),
  measured_weight_kg numeric(10,3) CHECK (measured_weight_kg IS NULL OR measured_weight_kg >= 0),
  intake_notes text NOT NULL DEFAULT '',
  care_instructions text NOT NULL DEFAULT '',
  inspected_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.laundry_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  laundry_job_id uuid NOT NULL REFERENCES public.laundry_jobs(id) ON DELETE RESTRICT,
  item_code text NOT NULL,
  description text NOT NULL,
  item_type text NOT NULL DEFAULT 'garment',
  quantity integer NOT NULL DEFAULT 1 CHECK (quantity > 0),
  condition_at_intake text NOT NULL DEFAULT '',
  care_label text NOT NULL DEFAULT '',
  stain_notes text NOT NULL DEFAULT '',
  special_handling text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'received' CHECK (status IN ('received','sorted','processing','quality_check','packed','released','exception')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (laundry_job_id, item_code)
);

CREATE TABLE public.laundry_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_number text NOT NULL UNIQUE,
  branch_id uuid REFERENCES public.branches(id) ON DELETE RESTRICT,
  process_type text NOT NULL,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','processing','completed','quality_check','closed','exception')),
  machine_reference text,
  started_at timestamptz,
  completed_at timestamptz,
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.laundry_batch_items (
  batch_id uuid NOT NULL REFERENCES public.laundry_batches(id) ON DELETE RESTRICT,
  laundry_item_id uuid NOT NULL REFERENCES public.laundry_items(id) ON DELETE RESTRICT,
  PRIMARY KEY (batch_id, laundry_item_id)
);

CREATE TABLE public.cleaning_recurring_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  service_id uuid NOT NULL REFERENCES public.services(id) ON DELETE RESTRICT,
  contract_id uuid REFERENCES public.cleaning_contracts(id) ON DELETE RESTRICT,
  frequency text NOT NULL CHECK (frequency IN ('daily','weekly','selected_weekdays','monthly','custom')),
  schedule_rule jsonb NOT NULL,
  timezone text NOT NULL DEFAULT 'Africa/Nairobi',
  starts_on date NOT NULL,
  ends_on date,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','paused','completed','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_on IS NULL OR ends_on >= starts_on)
);

CREATE TRIGGER cleaning_recurring_family_guard BEFORE INSERT OR UPDATE OF service_id ON public.cleaning_recurring_schedules
FOR EACH ROW EXECUTE FUNCTION public.mgt_guard_typed_service_family();

CREATE TABLE public.cleaning_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_order_id uuid NOT NULL UNIQUE REFERENCES public.service_orders(id) ON DELETE RESTRICT,
  contract_id uuid REFERENCES public.cleaning_contracts(id) ON DELETE RESTRICT,
  recurring_schedule_id uuid REFERENCES public.cleaning_recurring_schedules(id) ON DELETE RESTRICT,
  customer_segment text NOT NULL CHECK (customer_segment IN ('residential','commercial')),
  property_type text NOT NULL DEFAULT '',
  site_name text NOT NULL DEFAULT '',
  area_size numeric(12,2) CHECK (area_size IS NULL OR area_size >= 0),
  area_unit text NOT NULL DEFAULT 'sqm',
  room_count integer CHECK (room_count IS NULL OR room_count >= 0),
  scope_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  access_requirements jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'assessment' CHECK (status IN ('assessment','quoted','awaiting_approval','scheduled','assigned','in_progress','quality_check','rework','completed','closed','on_hold')),
  site_assessment_required boolean NOT NULL DEFAULT false,
  site_assessed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER laundry_jobs_family_guard BEFORE INSERT OR UPDATE OF service_order_id ON public.laundry_jobs
FOR EACH ROW EXECUTE FUNCTION public.mgt_guard_typed_service_family();
CREATE TRIGGER cleaning_jobs_family_guard BEFORE INSERT OR UPDATE OF service_order_id ON public.cleaning_jobs
FOR EACH ROW EXECUTE FUNCTION public.mgt_guard_typed_service_family();

CREATE TABLE public.cleaning_checklist_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id uuid NOT NULL REFERENCES public.services(id) ON DELETE RESTRICT,
  name text NOT NULL,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (service_id, name, version)
);

CREATE TABLE public.cleaning_checklist_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id uuid NOT NULL REFERENCES public.cleaning_checklist_templates(id) ON DELETE RESTRICT,
  item_code text NOT NULL,
  label text NOT NULL,
  area text NOT NULL DEFAULT '',
  is_required boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  UNIQUE (template_id, item_code)
);

CREATE TABLE public.cleaning_occurrences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cleaning_job_id uuid NOT NULL REFERENCES public.cleaning_jobs(id) ON DELETE RESTRICT,
  occurrence_number integer NOT NULL CHECK (occurrence_number > 0),
  scheduled_start timestamptz NOT NULL,
  scheduled_end timestamptz,
  status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','assigned','in_progress','quality_check','completed','rework','cancelled','missed')),
  scope_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  completion_notes text NOT NULL DEFAULT '',
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (cleaning_job_id, occurrence_number),
  CHECK (scheduled_end IS NULL OR scheduled_end > scheduled_start)
);

CREATE TABLE public.cleaning_checklist_responses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  occurrence_id uuid NOT NULL REFERENCES public.cleaning_occurrences(id) ON DELETE RESTRICT,
  checklist_item_id uuid NOT NULL REFERENCES public.cleaning_checklist_items(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','completed','not_applicable','exception')),
  notes text NOT NULL DEFAULT '',
  evidence_reference text,
  completed_by uuid,
  completed_at timestamptz,
  UNIQUE (occurrence_id, checklist_item_id)
);

CREATE TABLE public.quality_inspections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_order_id uuid NOT NULL REFERENCES public.service_orders(id) ON DELETE RESTRICT,
  cleaning_occurrence_id uuid REFERENCES public.cleaning_occurrences(id) ON DELETE RESTRICT,
  inspection_type text NOT NULL CHECK (inspection_type IN ('laundry','cleaning','fulfilment')),
  result text NOT NULL CHECK (result IN ('passed','failed','conditional')),
  checklist_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  notes text NOT NULL DEFAULT '',
  inspected_by uuid,
  inspected_at timestamptz NOT NULL DEFAULT now(),
  CHECK (inspection_type <> 'cleaning' OR cleaning_occurrence_id IS NOT NULL)
);

CREATE TABLE public.customer_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_order_id uuid NOT NULL UNIQUE REFERENCES public.service_orders(id) ON DELETE RESTRICT,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comments text NOT NULL DEFAULT '',
  visibility text NOT NULL DEFAULT 'private' CHECK (visibility IN ('private','approved_public','hidden')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.fulfilment_legs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_order_id uuid NOT NULL REFERENCES public.service_orders(id) ON DELETE RESTRICT,
  leg_type text NOT NULL CHECK (leg_type IN ('collection','delivery','branch_dropoff','branch_pickup','onsite_arrival','onsite_departure')),
  status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','scheduled','assigned','en_route','arrived','handed_over','completed','failed','rescheduled','cancelled')),
  address_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  branch_id uuid REFERENCES public.branches(id) ON DELETE RESTRICT,
  zone_id uuid REFERENCES public.service_zones(id) ON DELETE RESTRICT,
  scheduled_start timestamptz,
  scheduled_end timestamptz,
  assigned_staff_id uuid,
  proof_type text CHECK (proof_type IS NULL OR proof_type IN ('otp','signature','staff_handover','photo','other')),
  proof_reference text,
  exception_code text,
  exception_notes text NOT NULL DEFAULT '',
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (scheduled_end IS NULL OR scheduled_start IS NULL OR scheduled_end > scheduled_start)
);
CREATE INDEX fulfilment_legs_dispatch_idx ON public.fulfilment_legs(status, scheduled_start);

CREATE TABLE public.staff_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_subject text UNIQUE,
  display_name text NOT NULL,
  email text,
  phone text,
  employment_type text NOT NULL DEFAULT 'employee' CHECK (employment_type IN ('employee','contractor','partner')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive','suspended')),
  skills text[] NOT NULL DEFAULT '{}',
  branch_id uuid REFERENCES public.branches(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.bookings
  ADD CONSTRAINT bookings_created_by_staff_fk
  FOREIGN KEY (created_by_staff_id) REFERENCES public.staff_profiles(id) ON DELETE RESTRICT;

ALTER TABLE public.service_readiness_checks
  ADD CONSTRAINT service_readiness_checks_checked_by_fk
  FOREIGN KEY (checked_by) REFERENCES public.staff_profiles(id) ON DELETE RESTRICT;
ALTER TABLE public.service_publication_events
  ADD CONSTRAINT service_publication_events_actor_fk
  FOREIGN KEY (actor_id) REFERENCES public.staff_profiles(id) ON DELETE RESTRICT;

ALTER TABLE public.service_category_events
  ADD CONSTRAINT service_category_events_actor_fk
  FOREIGN KEY (actor_id) REFERENCES public.staff_profiles(id) ON DELETE RESTRICT;

ALTER TABLE public.service_readiness_events
  ADD CONSTRAINT service_readiness_events_actor_fk
  FOREIGN KEY (actor_id) REFERENCES public.staff_profiles(id) ON DELETE RESTRICT;

CREATE TABLE public.equipment_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  equipment_id uuid NOT NULL REFERENCES public.equipment_assets(id) ON DELETE RESTRICT,
  service_order_id uuid NOT NULL REFERENCES public.service_orders(id) ON DELETE RESTRICT,
  assigned_from timestamptz NOT NULL,
  assigned_until timestamptz,
  assigned_by uuid,
  CHECK (assigned_until IS NULL OR assigned_until > assigned_from)
);

CREATE TABLE public.consumable_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sku text NOT NULL UNIQUE,
  name text NOT NULL,
  unit text NOT NULL,
  reorder_level numeric(12,3) NOT NULL DEFAULT 0 CHECK (reorder_level >= 0),
  is_active boolean NOT NULL DEFAULT true
);

CREATE TABLE public.inventory_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  consumable_id uuid NOT NULL REFERENCES public.consumable_items(id) ON DELETE RESTRICT,
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  movement_type text NOT NULL CHECK (movement_type IN ('receipt','issue','adjustment','waste','transfer_in','transfer_out')),
  quantity numeric(12,3) NOT NULL CHECK (quantity > 0),
  reference_type text,
  reference_id uuid,
  recorded_by uuid,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  notes text NOT NULL DEFAULT ''
);

CREATE TABLE public.staff_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  is_system_role boolean NOT NULL DEFAULT false
);

CREATE TABLE public.staff_permissions (
  code text PRIMARY KEY,
  description text NOT NULL
);

CREATE TABLE public.staff_role_permissions (
  role_id uuid NOT NULL REFERENCES public.staff_roles(id) ON DELETE RESTRICT,
  permission_code text NOT NULL REFERENCES public.staff_permissions(code) ON DELETE RESTRICT,
  PRIMARY KEY (role_id, permission_code)
);

CREATE TABLE public.staff_user_roles (
  staff_id uuid NOT NULL REFERENCES public.staff_profiles(id) ON DELETE RESTRICT,
  role_id uuid NOT NULL REFERENCES public.staff_roles(id) ON DELETE RESTRICT,
  branch_id uuid REFERENCES public.branches(id) ON DELETE RESTRICT,
  granted_by uuid,
  granted_at timestamptz NOT NULL DEFAULT now(),
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  UNIQUE NULLS NOT DISTINCT (staff_id, role_id, branch_id)
);

INSERT INTO public.staff_roles(code, name, description, is_system_role) VALUES
  ('SUPER_ADMIN','Super Administrator','Full platform governance and emergency controls',true),
  ('BUSINESS_ADMIN','Business Administrator','Business configuration and service rollout',true),
  ('OPERATIONS_MANAGER','Operations Manager','Cross-branch operational oversight',true),
  ('BRANCH_MANAGER','Branch Manager','Branch-scoped operations and readiness',true),
  ('LAUNDRY_SUPERVISOR','Laundry Supervisor','Laundry processing and quality oversight',true),
  ('CLEANING_SUPERVISOR','Cleaning Supervisor','Cleaning teams, checklists and quality oversight',true),
  ('CUSTOMER_SUPPORT','Customer Support','Customer bookings and service support',true),
  ('FINANCE_OFFICER','Finance Officer','Financial review, invoices and refunds',true),
  ('CASHIER','Cashier','Payment recording and receipts',true),
  ('DRIVER','Driver / Fulfilment','Assigned collection and delivery tasks',true),
  ('LAUNDRY_OPERATOR','Laundry Operator','Assigned laundry processing tasks',true),
  ('CLEANING_STAFF','Cleaning Staff','Assigned cleaning jobs and checklists',true),
  ('CUSTOMER','Customer','Own customer profile, quotes and bookings',true)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.staff_permissions(code, description) VALUES
  ('service.rollout.read','View service rollout configuration'),
  ('service.rollout.activate','Publish, pause and activate public services'),
  ('service.catalogue.manage','Create and maintain service catalogue definitions'),
  ('service.readiness.manage','Record service readiness and evidence'),
  ('pricing.manage','Manage price books and price rules'),
  ('branch.manage','Manage branch configuration'),
  ('zone.manage','Manage service zones and coverage'),
  ('booking.read.all','View all bookings'),
  ('booking.read.branch','View bookings within assigned branch'),
  ('booking.manage','Manage bookings and customer approvals'),
  ('laundry.manage','Manage laundry jobs and processing'),
  ('cleaning.manage','Manage cleaning jobs and checklists'),
  ('fulfilment.manage','Manage collection and delivery operations'),
  ('staff.manage','Manage staff and team assignments'),
  ('finance.read','View financial records'),
  ('finance.manage','Manage invoices, payments and refunds'),
  ('customer.support','Manage customer support and complaints'),
  ('reports.read','View operational reports'),
  ('audit.read','View audit and publication history'),
  ('customer.self.read','Read own customer records'),
  ('customer.self.manage','Manage own profile and bookings')
ON CONFLICT (code) DO NOTHING;

-- Explicit least-privilege role mappings. Branch scoping is enforced by the application service.
INSERT INTO public.staff_role_permissions(role_id, permission_code)
SELECT r.id, p.code FROM public.staff_roles r CROSS JOIN public.staff_permissions p
WHERE r.code = 'SUPER_ADMIN'
ON CONFLICT DO NOTHING;
INSERT INTO public.staff_role_permissions(role_id, permission_code)
SELECT r.id, p.code FROM public.staff_roles r JOIN public.staff_permissions p
  ON p.code IN ('service.rollout.read','service.rollout.activate','service.catalogue.manage','service.readiness.manage','pricing.manage','branch.manage','zone.manage','booking.read.all','booking.manage','laundry.manage','cleaning.manage','fulfilment.manage','staff.manage','finance.read','finance.manage','customer.support','reports.read','audit.read')
WHERE r.code = 'BUSINESS_ADMIN'
ON CONFLICT DO NOTHING;
INSERT INTO public.staff_role_permissions(role_id, permission_code)
SELECT r.id, p.code FROM public.staff_roles r JOIN public.staff_permissions p
  ON p.code IN ('service.rollout.read','service.readiness.manage','booking.read.all','booking.manage','laundry.manage','cleaning.manage','fulfilment.manage','staff.manage','customer.support','reports.read')
WHERE r.code = 'OPERATIONS_MANAGER'
ON CONFLICT DO NOTHING;
INSERT INTO public.staff_role_permissions(role_id, permission_code)
SELECT r.id, p.code FROM public.staff_roles r JOIN public.staff_permissions p
  ON p.code IN ('service.rollout.read','service.readiness.manage','booking.read.branch','booking.manage','laundry.manage','cleaning.manage','fulfilment.manage','staff.manage','customer.support','reports.read')
WHERE r.code = 'BRANCH_MANAGER'
ON CONFLICT DO NOTHING;
INSERT INTO public.staff_role_permissions(role_id, permission_code)
SELECT r.id, p.code FROM public.staff_roles r JOIN public.staff_permissions p
  ON p.code IN ('booking.read.branch','laundry.manage','reports.read')
WHERE r.code = 'LAUNDRY_SUPERVISOR'
ON CONFLICT DO NOTHING;
INSERT INTO public.staff_role_permissions(role_id, permission_code)
SELECT r.id, p.code FROM public.staff_roles r JOIN public.staff_permissions p
  ON p.code IN ('booking.read.branch','cleaning.manage','reports.read')
WHERE r.code = 'CLEANING_SUPERVISOR'
ON CONFLICT DO NOTHING;
INSERT INTO public.staff_role_permissions(role_id, permission_code)
SELECT r.id, p.code FROM public.staff_roles r JOIN public.staff_permissions p
  ON p.code IN ('booking.read.branch','booking.manage','customer.support')
WHERE r.code = 'CUSTOMER_SUPPORT'
ON CONFLICT DO NOTHING;
INSERT INTO public.staff_role_permissions(role_id, permission_code)
SELECT r.id, p.code FROM public.staff_roles r JOIN public.staff_permissions p
  ON p.code IN ('finance.read','finance.manage','reports.read')
WHERE r.code = 'FINANCE_OFFICER'
ON CONFLICT DO NOTHING;
INSERT INTO public.staff_role_permissions(role_id, permission_code)
SELECT r.id, p.code FROM public.staff_roles r JOIN public.staff_permissions p
  ON p.code IN ('finance.read')
WHERE r.code = 'CASHIER'
ON CONFLICT DO NOTHING;
INSERT INTO public.staff_role_permissions(role_id, permission_code)
SELECT r.id, p.code FROM public.staff_roles r JOIN public.staff_permissions p
  ON p.code IN ('fulfilment.manage')
WHERE r.code = 'DRIVER'
ON CONFLICT DO NOTHING;
INSERT INTO public.staff_role_permissions(role_id, permission_code)
SELECT r.id, p.code FROM public.staff_roles r JOIN public.staff_permissions p
  ON p.code IN ('laundry.manage')
WHERE r.code = 'LAUNDRY_OPERATOR'
ON CONFLICT DO NOTHING;
INSERT INTO public.staff_role_permissions(role_id, permission_code)
SELECT r.id, p.code FROM public.staff_roles r JOIN public.staff_permissions p
  ON p.code IN ('cleaning.manage')
WHERE r.code = 'CLEANING_STAFF'
ON CONFLICT DO NOTHING;
INSERT INTO public.staff_role_permissions(role_id, permission_code)
SELECT r.id, p.code FROM public.staff_roles r JOIN public.staff_permissions p
  ON p.code IN ('customer.self.read','customer.self.manage')
WHERE r.code = 'CUSTOMER'
ON CONFLICT DO NOTHING;

ALTER TABLE public.fulfilment_legs
  ADD CONSTRAINT fulfilment_legs_assigned_staff_fk
  FOREIGN KEY (assigned_staff_id) REFERENCES public.staff_profiles(id) ON DELETE RESTRICT;

ALTER TABLE public.cleaning_checklist_responses
  ADD CONSTRAINT cleaning_checklist_responses_completed_by_fk
  FOREIGN KEY (completed_by) REFERENCES public.staff_profiles(id) ON DELETE RESTRICT;
ALTER TABLE public.quality_inspections
  ADD CONSTRAINT quality_inspections_inspected_by_fk
  FOREIGN KEY (inspected_by) REFERENCES public.staff_profiles(id) ON DELETE RESTRICT;
ALTER TABLE public.inventory_movements
  ADD CONSTRAINT inventory_movements_recorded_by_fk
  FOREIGN KEY (recorded_by) REFERENCES public.staff_profiles(id) ON DELETE RESTRICT;

CREATE TABLE public.teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  team_type text NOT NULL CHECK (team_type IN ('laundry','cleaning','fulfilment','mixed')),
  branch_id uuid REFERENCES public.branches(id) ON DELETE RESTRICT,
  is_active boolean NOT NULL DEFAULT true
);

CREATE TABLE public.team_members (
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE RESTRICT,
  staff_id uuid NOT NULL REFERENCES public.staff_profiles(id) ON DELETE RESTRICT,
  active_from date NOT NULL DEFAULT current_date,
  active_until date,
  PRIMARY KEY (team_id, staff_id, active_from),
  CHECK (active_until IS NULL OR active_until >= active_from)
);

CREATE TABLE public.service_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_order_id uuid NOT NULL REFERENCES public.service_orders(id) ON DELETE RESTRICT,
  staff_id uuid REFERENCES public.staff_profiles(id) ON DELETE RESTRICT,
  team_id uuid REFERENCES public.teams(id) ON DELETE RESTRICT,
  assignment_type text NOT NULL CHECK (assignment_type IN ('operator','supervisor','driver','cleaning_team','quality_control')),
  assigned_by uuid,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'assigned' CHECK (status IN ('assigned','accepted','declined','completed','cancelled')),
  CHECK (staff_id IS NOT NULL OR team_id IS NOT NULL)
);

CREATE TABLE public.invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number text NOT NULL UNIQUE,
  service_order_id uuid NOT NULL REFERENCES public.service_orders(id) ON DELETE RESTRICT,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  currency char(3) NOT NULL DEFAULT 'KES',
  subtotal numeric(14,2) NOT NULL CHECK (subtotal >= 0),
  fees numeric(14,2) NOT NULL DEFAULT 0 CHECK (fees >= 0),
  tax numeric(14,2) NOT NULL DEFAULT 0 CHECK (tax >= 0),
  total numeric(14,2) NOT NULL CHECK (total >= 0),
  status text NOT NULL DEFAULT 'issued' CHECK (status IN ('draft','issued','part_paid','paid','void','refunded')),
  issued_at timestamptz NOT NULL DEFAULT now(),
  due_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_order_id uuid NOT NULL REFERENCES public.service_orders(id) ON DELETE RESTRICT,
  invoice_id uuid REFERENCES public.invoices(id) ON DELETE RESTRICT,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  provider text NOT NULL DEFAULT 'manual',
  provider_reference text,
  idempotency_key text NOT NULL UNIQUE,
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  currency char(3) NOT NULL DEFAULT 'KES',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','authorized','succeeded','failed','reversed','refunded')),
  received_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_reference)
);

CREATE TABLE public.refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id uuid NOT NULL REFERENCES public.payments(id) ON DELETE RESTRICT,
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','approved','processing','succeeded','failed','rejected')),
  provider_reference text,
  requested_by uuid,
  approved_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid REFERENCES public.customers(id) ON DELETE RESTRICT,
  staff_id uuid REFERENCES public.staff_profiles(id) ON DELETE RESTRICT,
  channel text NOT NULL CHECK (channel IN ('in_app','email','sms','whatsapp')),
  template_code text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sending','sent','delivered','failed','cancelled')),
  provider_reference text,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (customer_id IS NOT NULL OR staff_id IS NOT NULL)
);

CREATE TABLE public.audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_type text NOT NULL CHECK (actor_type IN ('staff','customer','system','integration')),
  actor_reference text,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  before_state jsonb,
  after_state jsonb,
  reason text NOT NULL DEFAULT '',
  correlation_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_events_entity_idx ON public.audit_events(entity_type, entity_id, created_at DESC);

CREATE TABLE public.complaints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_order_id uuid NOT NULL REFERENCES public.service_orders(id) ON DELETE RESTRICT,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  category text NOT NULL,
  description text NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','investigating','awaiting_customer','resolved','rejected','reopened')),
  resolution text NOT NULL DEFAULT '',
  resolved_by uuid,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.rework_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_order_id uuid NOT NULL REFERENCES public.service_orders(id) ON DELETE RESTRICT,
  complaint_id uuid REFERENCES public.complaints(id) ON DELETE RESTRICT,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','assigned','in_progress','quality_check','completed','cancelled')),
  assigned_to uuid REFERENCES public.staff_profiles(id) ON DELETE RESTRICT,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.mgt_guard_initial_status()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  expected_initial text;
BEGIN
  expected_initial := CASE TG_TABLE_NAME
    WHEN 'bookings' THEN CASE WHEN NEW.status IN ('draft','requested') THEN NEW.status ELSE NULL END
    WHEN 'service_orders' THEN 'accepted'
    WHEN 'laundry_jobs' THEN 'intake'
    WHEN 'cleaning_jobs' THEN 'assessment'
    WHEN 'cleaning_occurrences' THEN 'scheduled'
    WHEN 'fulfilment_legs' THEN 'requested'
    ELSE NULL END;
  IF expected_initial IS NULL OR NEW.status <> expected_initial THEN
    RAISE EXCEPTION 'Invalid initial status for %: %', TG_TABLE_NAME, NEW.status USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER bookings_initial_status BEFORE INSERT ON public.bookings FOR EACH ROW EXECUTE FUNCTION public.mgt_guard_initial_status();
CREATE TRIGGER service_orders_initial_status BEFORE INSERT ON public.service_orders FOR EACH ROW EXECUTE FUNCTION public.mgt_guard_initial_status();
CREATE TRIGGER laundry_jobs_initial_status BEFORE INSERT ON public.laundry_jobs FOR EACH ROW EXECUTE FUNCTION public.mgt_guard_initial_status();
CREATE TRIGGER cleaning_jobs_initial_status BEFORE INSERT ON public.cleaning_jobs FOR EACH ROW EXECUTE FUNCTION public.mgt_guard_initial_status();
CREATE TRIGGER cleaning_occurrences_initial_status BEFORE INSERT ON public.cleaning_occurrences FOR EACH ROW EXECUTE FUNCTION public.mgt_guard_initial_status();
CREATE TRIGGER fulfilment_legs_initial_status BEFORE INSERT ON public.fulfilment_legs FOR EACH ROW EXECUTE FUNCTION public.mgt_guard_initial_status();

CREATE OR REPLACE FUNCTION public.mgt_guard_status_transition()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  allowed_next text[];
BEGIN
  IF OLD.status IS NOT DISTINCT FROM NEW.status THEN RETURN NEW; END IF;
  CASE TG_TABLE_NAME
    WHEN 'bookings' THEN
      allowed_next := CASE OLD.status
        WHEN 'draft' THEN ARRAY['requested','cancelled']
        WHEN 'requested' THEN ARRAY['assessment','quote_issued','confirmed','declined','cancelled']
        WHEN 'assessment' THEN ARRAY['quote_issued','awaiting_approval','declined','cancelled']
        WHEN 'quote_issued' THEN ARRAY['awaiting_approval','confirmed','declined','cancelled']
        WHEN 'awaiting_approval' THEN ARRAY['confirmed','declined','cancelled']
        WHEN 'confirmed' THEN ARRAY['in_service','cancelled','no_show']
        WHEN 'in_service' THEN ARRAY['fulfilled','cancelled']
        WHEN 'fulfilled' THEN ARRAY['closed']
        ELSE ARRAY[]::text[] END;
    WHEN 'service_orders' THEN
      allowed_next := CASE OLD.status
        WHEN 'accepted' THEN ARRAY['scheduled','on_hold','cancelled']
        WHEN 'scheduled' THEN ARRAY['in_progress','on_hold','cancelled']
        WHEN 'in_progress' THEN ARRAY['quality_check','on_hold','rework','completed']
        WHEN 'quality_check' THEN ARRAY['ready','rework','in_progress','on_hold']
        WHEN 'ready' THEN ARRAY['completed','rework']
        WHEN 'rework' THEN ARRAY['in_progress','quality_check','completed']
        WHEN 'on_hold' THEN ARRAY['scheduled','in_progress','cancelled']
        ELSE ARRAY[]::text[] END;
    WHEN 'laundry_jobs' THEN
      allowed_next := CASE OLD.status
        WHEN 'intake' THEN ARRAY['inspection','on_hold']
        WHEN 'inspection' THEN ARRAY['awaiting_approval','sorting','on_hold']
        WHEN 'awaiting_approval' THEN ARRAY['sorting','on_hold']
        WHEN 'sorting' THEN ARRAY['washing','treatment','on_hold']
        WHEN 'washing' THEN ARRAY['treatment','drying','on_hold']
        WHEN 'treatment' THEN ARRAY['washing','drying','on_hold']
        WHEN 'drying' THEN ARRAY['finishing','quality_check','on_hold']
        WHEN 'finishing' THEN ARRAY['quality_check','on_hold']
        WHEN 'quality_check' THEN ARRAY['packaging','rework','on_hold']
        WHEN 'rework' THEN ARRAY['washing','treatment','finishing','quality_check']
        WHEN 'packaging' THEN ARRAY['ready']
        WHEN 'ready' THEN ARRAY['released']
        WHEN 'released' THEN ARRAY['closed']
        WHEN 'on_hold' THEN ARRAY['inspection','sorting','washing','quality_check']
        ELSE ARRAY[]::text[] END;
    WHEN 'cleaning_jobs' THEN
      allowed_next := CASE OLD.status
        WHEN 'assessment' THEN ARRAY['quoted','awaiting_approval','on_hold']
        WHEN 'quoted' THEN ARRAY['awaiting_approval','scheduled','on_hold']
        WHEN 'awaiting_approval' THEN ARRAY['scheduled','on_hold']
        WHEN 'scheduled' THEN ARRAY['assigned','on_hold']
        WHEN 'assigned' THEN ARRAY['in_progress','on_hold']
        WHEN 'in_progress' THEN ARRAY['quality_check','on_hold']
        WHEN 'quality_check' THEN ARRAY['completed','rework','in_progress']
        WHEN 'rework' THEN ARRAY['in_progress','quality_check']
        WHEN 'completed' THEN ARRAY['closed','rework']
        WHEN 'on_hold' THEN ARRAY['scheduled','assigned','in_progress']
        ELSE ARRAY[]::text[] END;
    WHEN 'cleaning_occurrences' THEN
      allowed_next := CASE OLD.status
        WHEN 'scheduled' THEN ARRAY['assigned','cancelled','missed']
        WHEN 'assigned' THEN ARRAY['in_progress','cancelled','missed']
        WHEN 'in_progress' THEN ARRAY['quality_check','completed']
        WHEN 'quality_check' THEN ARRAY['completed','rework','in_progress']
        WHEN 'rework' THEN ARRAY['in_progress','quality_check']
        ELSE ARRAY[]::text[] END;
    WHEN 'fulfilment_legs' THEN
      allowed_next := CASE OLD.status
        WHEN 'requested' THEN ARRAY['scheduled','cancelled']
        WHEN 'scheduled' THEN ARRAY['assigned','rescheduled','cancelled']
        WHEN 'assigned' THEN ARRAY['en_route','rescheduled','cancelled']
        WHEN 'en_route' THEN ARRAY['arrived','failed']
        WHEN 'arrived' THEN ARRAY['handed_over','completed','failed']
        WHEN 'handed_over' THEN ARRAY['completed','failed']
        WHEN 'failed' THEN ARRAY['rescheduled','cancelled']
        WHEN 'rescheduled' THEN ARRAY['scheduled','cancelled']
        ELSE ARRAY[]::text[] END;
    ELSE
      RAISE EXCEPTION 'Status transition guard is not configured for table %', TG_TABLE_NAME;
  END CASE;
  IF NOT (NEW.status = ANY(allowed_next)) THEN
    RAISE EXCEPTION 'Invalid % status transition: % -> %', TG_TABLE_NAME, OLD.status, NEW.status USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER bookings_status_transition BEFORE UPDATE OF status ON public.bookings FOR EACH ROW EXECUTE FUNCTION public.mgt_guard_status_transition();
CREATE TRIGGER service_orders_status_transition BEFORE UPDATE OF status ON public.service_orders FOR EACH ROW EXECUTE FUNCTION public.mgt_guard_status_transition();
CREATE TRIGGER laundry_jobs_status_transition BEFORE UPDATE OF status ON public.laundry_jobs FOR EACH ROW EXECUTE FUNCTION public.mgt_guard_status_transition();
CREATE TRIGGER cleaning_jobs_status_transition BEFORE UPDATE OF status ON public.cleaning_jobs FOR EACH ROW EXECUTE FUNCTION public.mgt_guard_status_transition();
CREATE TRIGGER cleaning_occurrences_status_transition BEFORE UPDATE OF status ON public.cleaning_occurrences FOR EACH ROW EXECUTE FUNCTION public.mgt_guard_status_transition();
CREATE TRIGGER fulfilment_legs_status_transition BEFORE UPDATE OF status ON public.fulfilment_legs FOR EACH ROW EXECUTE FUNCTION public.mgt_guard_status_transition();

CREATE OR REPLACE FUNCTION public.mgt_prevent_audit_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Audit and publication history is append-only' USING ERRCODE = '55000';
END;
$$;
CREATE TRIGGER service_publication_events_immutable BEFORE UPDATE OR DELETE ON public.service_publication_events FOR EACH ROW EXECUTE FUNCTION public.mgt_prevent_audit_mutation();
CREATE TRIGGER audit_events_immutable BEFORE UPDATE OR DELETE ON public.audit_events FOR EACH ROW EXECUTE FUNCTION public.mgt_prevent_audit_mutation();

-- A public catalogue is derived from the canonical service and branch/zone availability.
CREATE VIEW public.public_service_catalogue AS
SELECT s.id AS service_id, s.code, s.name, s.description, s.service_family,
       s.customer_segment, s.fulfilment_modes, s.pricing_basis, s.quote_request_enabled, s.bookable, s.version
FROM public.services s
JOIN public.service_categories c ON c.id = s.category_id AND c.is_active = true
WHERE s.public_visible = true
  AND (s.bookable = true OR s.quote_request_enabled = true)
  AND s.paused = false
  AND s.implementation_status = 'verified'
  AND s.readiness_status = 'ready'
  AND (s.effective_from IS NULL OR s.effective_from <= now())
  AND (s.effective_until IS NULL OR s.effective_until > now())
  AND (
    EXISTS (SELECT 1 FROM public.branch_service_availability a JOIN public.branches b ON b.id = a.branch_id WHERE a.service_id = s.id AND a.is_enabled AND b.is_active)
    OR EXISTS (SELECT 1 FROM public.service_zone_availability z JOIN public.service_zones a ON a.id = z.zone_id WHERE z.service_id = s.id AND z.is_enabled AND a.is_active)
  );

CREATE VIEW public.public_service_categories AS
SELECT DISTINCT c.id AS category_id, c.code, c.name, c.description, c.service_family, c.sort_order
FROM public.service_categories c
JOIN public.public_service_catalogue s ON s.service_family = c.service_family
JOIN public.services svc ON svc.id = s.service_id AND svc.category_id = c.id
WHERE c.is_active = true
ORDER BY c.sort_order, c.name;

CREATE OR REPLACE FUNCTION public.mgt_guard_public_service_state()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  failed_required_checks integer;
BEGIN
  IF NEW.public_visible OR NEW.bookable OR NEW.quote_request_enabled THEN
    IF NEW.implementation_status <> 'verified' THEN
      RAISE EXCEPTION 'Service % cannot be published before implementation verification', NEW.code USING ERRCODE = '23514';
    END IF;
    IF NEW.readiness_status <> 'ready' OR NEW.paused THEN
      RAISE EXCEPTION 'Service % is not operationally ready for public publication', NEW.code USING ERRCODE = '23514';
    END IF;
    SELECT count(*) INTO failed_required_checks
    FROM public.service_readiness_checks c
    WHERE c.service_id = NEW.id AND c.is_required = true AND c.status <> 'passed';
    IF failed_required_checks > 0 THEN
      RAISE EXCEPTION 'Service % has % incomplete required readiness checks', NEW.code, failed_required_checks USING ERRCODE = '23514';
    END IF;
  END IF;
  IF (NEW.bookable OR NEW.quote_request_enabled) AND NOT NEW.public_visible THEN
    RAISE EXCEPTION 'A publicly bookable or quote-enabled service must be visible' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER services_guard_public_state
BEFORE INSERT OR UPDATE OF public_visible, quote_request_enabled, bookable, paused, implementation_status, readiness_status
ON public.services FOR EACH ROW EXECUTE FUNCTION public.mgt_guard_public_service_state();

CREATE OR REPLACE FUNCTION public.mgt_guard_public_quote_service()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  service_row public.services%ROWTYPE;
  category_active boolean;
BEGIN
  SELECT * INTO service_row FROM public.services WHERE id = NEW.service_id FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unknown service' USING ERRCODE = '23503'; END IF;
  SELECT c.is_active INTO category_active FROM public.service_categories c WHERE c.id = service_row.category_id;
  IF NEW.quote_channel = 'public' AND (
    category_active IS DISTINCT FROM true OR service_row.public_visible IS DISTINCT FROM true
    OR service_row.quote_request_enabled IS DISTINCT FROM true OR service_row.paused
    OR service_row.implementation_status <> 'verified' OR service_row.readiness_status <> 'ready'
    OR (service_row.effective_from IS NOT NULL AND service_row.effective_from > now())
    OR (service_row.effective_until IS NOT NULL AND service_row.effective_until <= now())
  ) THEN
    RAISE EXCEPTION 'Service is not currently available for public quote requests' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER quotes_guard_public_service
BEFORE INSERT OR UPDATE OF service_id, quote_channel ON public.quotes
FOR EACH ROW EXECUTE FUNCTION public.mgt_guard_public_quote_service();

CREATE OR REPLACE FUNCTION public.mgt_guard_booking_service()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  service_row public.services%ROWTYPE;
  availability_count integer;
  category_active boolean;
BEGIN
  SELECT * INTO service_row FROM public.services WHERE id = NEW.service_id FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unknown service' USING ERRCODE = '23503'; END IF;
  SELECT c.is_active INTO category_active FROM public.service_categories c WHERE c.id = service_row.category_id;
  IF NEW.booking_channel = 'public' AND (category_active IS DISTINCT FROM true OR service_row.public_visible IS DISTINCT FROM true OR service_row.bookable IS DISTINCT FROM true
     OR service_row.paused OR service_row.implementation_status <> 'verified'
     OR service_row.readiness_status <> 'ready'
     OR (service_row.effective_from IS NOT NULL AND service_row.effective_from > now())
     OR (service_row.effective_until IS NOT NULL AND service_row.effective_until <= now())) THEN
    RAISE EXCEPTION 'Service is not currently available for public booking' USING ERRCODE = '23514';
  END IF;
  IF NOT (NEW.fulfilment_mode = ANY(service_row.fulfilment_modes)) THEN
    RAISE EXCEPTION 'Selected fulfilment mode is not supported by this service' USING ERRCODE = '23514';
  END IF;
  IF NEW.fulfilment_mode = 'branch_dropoff' AND NEW.branch_id IS NULL THEN
    RAISE EXCEPTION 'A branch must be selected for branch drop-off' USING ERRCODE = '23514';
  END IF;
  IF NEW.fulfilment_mode IN ('collection_delivery','onsite') AND NEW.address_id IS NULL THEN
    RAISE EXCEPTION 'A service address is required for the selected fulfilment mode' USING ERRCODE = '23514';
  END IF;
  IF NEW.capacity_slot_id IS NOT NULL THEN
    SELECT count(*) INTO availability_count
    FROM public.service_capacity_slots c
    WHERE c.id = NEW.capacity_slot_id AND c.service_id = NEW.service_id
      AND c.fulfilment_mode = NEW.fulfilment_mode
      AND c.branch_id IS NOT DISTINCT FROM NEW.branch_id
      AND c.status = 'open'
      AND (NEW.requested_start IS NULL OR c.starts_at = NEW.requested_start)
      AND (NEW.requested_end IS NULL OR c.ends_at = NEW.requested_end);
    IF availability_count = 0 THEN
      RAISE EXCEPTION 'Selected service capacity slot is not valid for this booking' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF NEW.branch_id IS NOT NULL THEN
    SELECT count(*) INTO availability_count
    FROM public.branch_service_availability a
    JOIN public.branches b ON b.id = a.branch_id AND b.is_active
    WHERE a.branch_id = NEW.branch_id AND a.service_id = NEW.service_id
      AND a.fulfilment_mode = NEW.fulfilment_mode AND a.is_enabled;
    IF availability_count = 0 THEN
      RAISE EXCEPTION 'Service is not enabled for this branch and fulfilment mode' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF NEW.address_id IS NOT NULL AND NEW.fulfilment_mode IN ('collection_delivery','onsite') THEN
    SELECT count(*) INTO availability_count
    FROM public.customer_addresses a
    JOIN public.service_zone_availability z ON z.zone_id = a.zone_id
    JOIN public.service_zones sz ON sz.id = z.zone_id AND sz.is_active
    WHERE a.id = NEW.address_id AND a.customer_id = NEW.customer_id
      AND a.zone_id IS NOT NULL AND z.service_id = NEW.service_id
      AND z.fulfilment_mode = NEW.fulfilment_mode AND z.is_enabled;
    IF availability_count = 0 THEN
      RAISE EXCEPTION 'Service is not enabled for the selected address zone and fulfilment mode' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER bookings_guard_public_service
BEFORE INSERT OR UPDATE OF service_id, fulfilment_mode, branch_id, address_id, customer_id, booking_channel
ON public.bookings FOR EACH ROW EXECUTE FUNCTION public.mgt_guard_booking_service();

CREATE OR REPLACE FUNCTION public.mgt_record_service_category_event()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  actor_value uuid;
  reason_value text;
BEGIN
  IF OLD.is_active IS DISTINCT FROM NEW.is_active THEN
    actor_value := nullif(current_setting('mgt.actor_id', true), '')::uuid;
    reason_value := nullif(current_setting('mgt.change_reason', true), '');
    IF actor_value IS NULL OR reason_value IS NULL THEN
      RAISE EXCEPTION 'Service category publication changes require an authenticated actor and a recorded reason' USING ERRCODE = '42501';
    END IF;
    INSERT INTO public.service_category_events(category_id, actor_id, previous_state, new_state, reason)
    VALUES (NEW.id, actor_value, jsonb_build_object('is_active',OLD.is_active), jsonb_build_object('is_active',NEW.is_active), reason_value);
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER service_categories_publication_audit AFTER UPDATE OF is_active ON public.service_categories
FOR EACH ROW EXECUTE FUNCTION public.mgt_record_service_category_event();

CREATE TRIGGER service_category_events_immutable BEFORE UPDATE OR DELETE ON public.service_category_events
FOR EACH ROW EXECUTE FUNCTION public.mgt_prevent_audit_mutation();

CREATE OR REPLACE FUNCTION public.mgt_sync_service_readiness()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  actor_value uuid;
  reason_value text;
  target_service_id uuid;
  failed_required_checks integer;
  previous_snapshot jsonb;
  new_snapshot jsonb;
BEGIN
  actor_value := nullif(current_setting('mgt.actor_id', true), '')::uuid;
  reason_value := nullif(current_setting('mgt.change_reason', true), '');
  IF actor_value IS NULL OR reason_value IS NULL THEN
    RAISE EXCEPTION 'Readiness changes require an authenticated actor and a recorded reason' USING ERRCODE = '42501';
  END IF;
  target_service_id := NEW.service_id;
  IF TG_OP = 'INSERT' THEN
    previous_snapshot := '{}'::jsonb;
    new_snapshot := jsonb_build_object('status',NEW.status,'is_required',NEW.is_required,'evidence_reference',NEW.evidence_reference,'notes',NEW.notes);
  ELSE
    previous_snapshot := jsonb_build_object('status',OLD.status,'is_required',OLD.is_required,'evidence_reference',OLD.evidence_reference,'notes',OLD.notes);
    new_snapshot := jsonb_build_object('status',NEW.status,'is_required',NEW.is_required,'evidence_reference',NEW.evidence_reference,'notes',NEW.notes);
  END IF;
  INSERT INTO public.service_readiness_events(service_id, readiness_check_id, actor_id, previous_state, new_state, reason)
  VALUES (target_service_id, NEW.id, actor_value, previous_snapshot, new_snapshot, reason_value);

  SELECT count(*) INTO failed_required_checks FROM public.service_readiness_checks
  WHERE service_id = target_service_id AND is_required = true AND status <> 'passed';
  IF failed_required_checks > 0 THEN
    UPDATE public.services SET readiness_status = 'incomplete', public_visible = false,
      quote_request_enabled = false, bookable = false, paused = true, updated_at = now()
    WHERE id = target_service_id;
  ELSE
    UPDATE public.services SET readiness_status = CASE WHEN implementation_status = 'verified' THEN 'ready' ELSE 'incomplete' END,
      updated_at = now() WHERE id = target_service_id;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER service_readiness_sync AFTER INSERT OR UPDATE ON public.service_readiness_checks
FOR EACH ROW EXECUTE FUNCTION public.mgt_sync_service_readiness();

CREATE OR REPLACE FUNCTION public.mgt_prevent_readiness_check_delete()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Readiness checks cannot be deleted; supersede or update with an audited reason' USING ERRCODE = '55000';
END;
$$;
CREATE TRIGGER service_readiness_checks_no_delete BEFORE DELETE ON public.service_readiness_checks
FOR EACH ROW EXECUTE FUNCTION public.mgt_prevent_readiness_check_delete();
CREATE TRIGGER service_readiness_events_immutable BEFORE UPDATE OR DELETE ON public.service_readiness_events
FOR EACH ROW EXECUTE FUNCTION public.mgt_prevent_audit_mutation();

-- Record service publication changes, including emergency pauses; do not mutate existing orders.
CREATE OR REPLACE FUNCTION public.mgt_manage_booking_capacity()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  affected integer;
BEGIN
  IF OLD.capacity_reserved AND NEW.capacity_slot_id IS DISTINCT FROM OLD.capacity_slot_id THEN
    RAISE EXCEPTION 'A reserved booking cannot be moved to another capacity slot without releasing the original reservation' USING ERRCODE = '23514';
  END IF;
  IF NEW.status = 'confirmed' AND OLD.status IS DISTINCT FROM 'confirmed' THEN
    IF NEW.capacity_slot_id IS NULL THEN
      RAISE EXCEPTION 'A capacity slot is required before confirming a booking' USING ERRCODE = '23514';
    END IF;
    UPDATE public.service_capacity_slots
      SET reserved = reserved + 1
      WHERE id = NEW.capacity_slot_id AND service_id = NEW.service_id
        AND fulfilment_mode = NEW.fulfilment_mode
        AND branch_id IS NOT DISTINCT FROM NEW.branch_id
        AND status = 'open' AND reserved < capacity;
    GET DIAGNOSTICS affected = ROW_COUNT;
    IF affected <> 1 THEN
      RAISE EXCEPTION 'The selected service slot is full or no longer available' USING ERRCODE = '23514';
    END IF;
    NEW.capacity_reserved := true;
  ELSIF OLD.capacity_reserved AND (NEW.status IN ('in_service','cancelled','no_show')) THEN
    UPDATE public.service_capacity_slots
      SET reserved = reserved - 1
      WHERE id = OLD.capacity_slot_id AND reserved > 0;
    GET DIAGNOSTICS affected = ROW_COUNT;
    IF affected <> 1 THEN
      RAISE EXCEPTION 'Capacity reservation could not be safely released' USING ERRCODE = '23514';
    END IF;
    NEW.capacity_reserved := false;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER bookings_capacity_guard BEFORE UPDATE OF status, capacity_slot_id ON public.bookings
FOR EACH ROW EXECUTE FUNCTION public.mgt_manage_booking_capacity();

CREATE OR REPLACE FUNCTION public.mgt_record_service_publication_event()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  action_name text;
  actor_value uuid;
  reason_value text;
BEGIN
  actor_value := nullif(current_setting('mgt.actor_id', true), '')::uuid;
  reason_value := coalesce(nullif(current_setting('mgt.change_reason', true), ''), 'Service configuration updated');
  IF TG_OP = 'INSERT' THEN
    IF NEW.public_visible OR NEW.bookable THEN action_name := 'publish'; ELSE action_name := 'readiness_changed'; END IF;
    INSERT INTO public.service_publication_events(service_id, actor_id, action, previous_state, new_state, reason)
    VALUES (NEW.id, actor_value, action_name, '{}'::jsonb,
      jsonb_build_object('public_visible',NEW.public_visible,'quote_request_enabled',NEW.quote_request_enabled,'bookable',NEW.bookable,'paused',NEW.paused,'readiness_status',NEW.readiness_status),
      reason_value);
    RETURN NEW;
  END IF;
  IF OLD.public_visible IS DISTINCT FROM NEW.public_visible OR OLD.quote_request_enabled IS DISTINCT FROM NEW.quote_request_enabled OR OLD.bookable IS DISTINCT FROM NEW.bookable OR OLD.paused IS DISTINCT FROM NEW.paused
     OR OLD.readiness_status IS DISTINCT FROM NEW.readiness_status OR OLD.implementation_status IS DISTINCT FROM NEW.implementation_status THEN
    IF actor_value IS NULL OR nullif(current_setting('mgt.change_reason', true), '') IS NULL THEN
      RAISE EXCEPTION 'Service rollout/readiness changes require an authenticated actor and a recorded reason' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF OLD.public_visible IS DISTINCT FROM NEW.public_visible OR OLD.quote_request_enabled IS DISTINCT FROM NEW.quote_request_enabled OR OLD.bookable IS DISTINCT FROM NEW.bookable OR OLD.paused IS DISTINCT FROM NEW.paused THEN
    action_name := CASE
      WHEN NEW.paused THEN 'pause'
      WHEN NEW.public_visible = false THEN 'unpublish'
      WHEN OLD.quote_request_enabled = false AND NEW.quote_request_enabled = true THEN 'enable_quote_requests'
      WHEN OLD.quote_request_enabled = true AND NEW.quote_request_enabled = false THEN 'disable_quote_requests'
      WHEN OLD.bookable = false AND NEW.bookable = true THEN 'enable_booking'
      WHEN OLD.bookable = true AND NEW.bookable = false THEN 'disable_booking'
      ELSE 'publish' END;
    INSERT INTO public.service_publication_events(service_id, actor_id, action, previous_state, new_state, reason)
    VALUES (NEW.id, actor_value, action_name,
      jsonb_build_object('public_visible',OLD.public_visible,'quote_request_enabled',OLD.quote_request_enabled,'bookable',OLD.bookable,'paused',OLD.paused),
      jsonb_build_object('public_visible',NEW.public_visible,'quote_request_enabled',NEW.quote_request_enabled,'bookable',NEW.bookable,'paused',NEW.paused),
      reason_value);
  ELSIF OLD.readiness_status IS DISTINCT FROM NEW.readiness_status OR OLD.implementation_status IS DISTINCT FROM NEW.implementation_status THEN
    INSERT INTO public.service_publication_events(service_id, actor_id, action, previous_state, new_state, reason)
    VALUES (NEW.id, actor_value, 'readiness_changed',
      jsonb_build_object('implementation_status',OLD.implementation_status,'readiness_status',OLD.readiness_status),
      jsonb_build_object('implementation_status',NEW.implementation_status,'readiness_status',NEW.readiness_status),
      reason_value);
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER services_publication_audit
AFTER INSERT OR UPDATE ON public.services FOR EACH ROW EXECUTE FUNCTION public.mgt_record_service_publication_event();

-- Runtime access is limited to the business schema objects. Authentication and
-- permission enforcement must be provided by the trusted application service.
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.branches, public.service_zones, public.service_categories, public.services,
  public.service_variants, public.branch_service_availability, public.service_zone_availability,
  public.service_capacity_slots, public.equipment_assets, public.equipment_assignments,
  public.service_readiness_checks, public.price_books, public.price_rules, public.customers,
  public.customer_addresses, public.cleaning_contracts, public.quotes, public.quote_revisions, public.quote_approvals,
  public.scope_change_requests,
  public.bookings, public.booking_events, public.service_orders, public.laundry_jobs,
  public.laundry_items, public.laundry_batches, public.laundry_batch_items, public.cleaning_jobs,
  public.cleaning_recurring_schedules, public.cleaning_checklist_templates, public.cleaning_checklist_items,
  public.cleaning_occurrences, public.cleaning_checklist_responses, public.quality_inspections, public.customer_reviews,
  public.fulfilment_legs, public.staff_profiles, public.staff_roles, public.staff_permissions,
  public.staff_role_permissions, public.staff_user_roles, public.teams, public.team_members,
  public.service_assignments, public.consumable_items, public.inventory_movements, public.invoices, public.payments, public.refunds, public.notifications,
  public.complaints, public.rework_tasks
TO mgt_app;
GRANT SELECT, INSERT ON public.service_publication_events, public.service_category_events, public.service_readiness_events, public.audit_events TO mgt_app;
GRANT SELECT ON public.public_service_catalogue, public.public_service_categories TO mgt_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO mgt_app;
GRANT EXECUTE ON FUNCTION public.mgt_guard_public_service_state() TO mgt_app;
GRANT EXECUTE ON FUNCTION public.mgt_guard_booking_service() TO mgt_app;
GRANT EXECUTE ON FUNCTION public.mgt_manage_booking_capacity() TO mgt_app;
GRANT EXECUTE ON FUNCTION public.mgt_guard_public_quote_service() TO mgt_app;
GRANT EXECUTE ON FUNCTION public.mgt_record_service_publication_event() TO mgt_app;
GRANT EXECUTE ON FUNCTION public.mgt_record_service_category_event() TO mgt_app;
GRANT EXECUTE ON FUNCTION public.mgt_sync_service_readiness() TO mgt_app;
GRANT EXECUTE ON FUNCTION public.mgt_prevent_readiness_check_delete() TO mgt_app;
GRANT EXECUTE ON FUNCTION public.mgt_guard_service_order_family() TO mgt_app;
GRANT EXECUTE ON FUNCTION public.mgt_guard_typed_service_family() TO mgt_app;
GRANT EXECUTE ON FUNCTION public.mgt_guard_status_transition() TO mgt_app;
GRANT EXECUTE ON FUNCTION public.mgt_guard_initial_status() TO mgt_app;
GRANT EXECUTE ON FUNCTION public.mgt_prevent_audit_mutation() TO mgt_app;
GRANT EXECUTE ON FUNCTION public.mgt_record_booking_status_event() TO mgt_app;
REVOKE ALL ON public.system_metadata, public.schema_migrations FROM mgt_app;

COMMENT ON TABLE public.services IS 'Canonical MGT service catalogue; public availability is configuration-controlled and readiness-gated.';
COMMENT ON TABLE public.service_publication_events IS 'Append-only publication and rollout history; existing bookings and orders are retained when services are paused.';
COMMENT ON TABLE public.service_orders IS 'Canonical operational order reference shared by typed laundry and cleaning jobs.';
COMMENT ON TABLE public.fulfilment_legs IS 'Separate collection, delivery, branch handover and onsite movement lifecycle; not equivalent to service completion.';
COMMENT ON VIEW public.public_service_catalogue IS 'Public-safe service list; only verified, ready, visible and bookable services are exposed.';
