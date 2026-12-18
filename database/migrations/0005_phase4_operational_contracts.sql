-- Phase 4 additive operational contracts. No existing customer, booking or financial rows are rewritten.
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS idempotency_key text;
CREATE UNIQUE INDEX IF NOT EXISTS bookings_customer_idempotency_uq
  ON public.bookings(customer_id,idempotency_key) WHERE idempotency_key IS NOT NULL;

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS idempotency_key text,
  ADD COLUMN IF NOT EXISTS event_type text,
  ADD COLUMN IF NOT EXISTS event_id uuid,
  ADD COLUMN IF NOT EXISTS last_error text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
CREATE UNIQUE INDEX IF NOT EXISTS notifications_idempotency_key_uq
  ON public.notifications(idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS notifications_outbox_idx
  ON public.notifications(status,next_attempt_at,created_at)
  WHERE status IN ('queued','failed');

ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS provider_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS callback_received_at timestamptz,
  ADD COLUMN IF NOT EXISTS reversed_at timestamptz;
CREATE INDEX IF NOT EXISTS payments_invoice_status_idx
  ON public.payments(invoice_id,status,created_at);

CREATE TABLE IF NOT EXISTS public.payment_provider_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL,
  provider_event_id text NOT NULL,
  payment_id uuid REFERENCES public.payments(id) ON DELETE RESTRICT,
  event_type text NOT NULL,
  payload_hash text NOT NULL,
  processing_status text NOT NULL DEFAULT 'received'
    CHECK (processing_status IN ('received','processed','rejected')),
  rejection_reason text NOT NULL DEFAULT '',
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  UNIQUE(provider,provider_event_id)
);
CREATE INDEX IF NOT EXISTS payment_provider_events_payment_idx
  ON public.payment_provider_events(payment_id,received_at DESC);

CREATE TABLE IF NOT EXISTS public.service_order_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_order_id uuid NOT NULL REFERENCES public.service_orders(id) ON DELETE RESTRICT,
  from_status text,
  to_status text NOT NULL,
  actor_type text NOT NULL CHECK (actor_type IN ('staff','customer','system','integration')),
  actor_reference text,
  reason text NOT NULL DEFAULT '',
  event_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  idempotency_key text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS service_order_events_history_idx
  ON public.service_order_events(service_order_id,created_at);

CREATE INDEX IF NOT EXISTS service_assignments_order_status_idx
  ON public.service_assignments(service_order_id,status,assigned_at DESC);
CREATE INDEX IF NOT EXISTS fulfilment_legs_staff_schedule_idx
  ON public.fulfilment_legs(assigned_staff_id,scheduled_start,status);

COMMENT ON TABLE public.payment_provider_events IS 'Idempotent provider callback inbox; payloads are hashed and financial state changes are separately audited.';
COMMENT ON TABLE public.service_order_events IS 'Append-only service-order lifecycle history. Existing service_orders.status remains the canonical current state.';

CREATE OR REPLACE FUNCTION public.mgt_prevent_phase4_event_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Phase 4 event records are append-only' USING ERRCODE='42501';
END;
$$;
CREATE TRIGGER service_order_events_immutable
  BEFORE UPDATE OR DELETE ON public.service_order_events
  FOR EACH ROW EXECUTE FUNCTION public.mgt_prevent_phase4_event_mutation();

CREATE OR REPLACE FUNCTION public.mgt_guard_payment_transition()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE allowed_next text[];
BEGIN
  IF OLD.status IS NOT DISTINCT FROM NEW.status THEN RETURN NEW; END IF;
  allowed_next := CASE OLD.status
    WHEN 'pending' THEN ARRAY['authorized','succeeded','failed']
    WHEN 'authorized' THEN ARRAY['succeeded','failed']
    WHEN 'succeeded' THEN ARRAY['reversed','refunded']
    ELSE ARRAY[]::text[] END;
  IF NOT (NEW.status = ANY(allowed_next)) THEN
    RAISE EXCEPTION 'Invalid payment status transition: % -> %',OLD.status,NEW.status USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER payments_status_transition BEFORE UPDATE OF status ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.mgt_guard_payment_transition();

-- Allow a confirmed booking to transfer its reservation atomically during rescheduling.
CREATE OR REPLACE FUNCTION public.mgt_manage_booking_capacity()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE affected integer;
BEGIN
  IF OLD.capacity_reserved AND NEW.status IN ('in_service','cancelled','no_show') THEN
    UPDATE public.service_capacity_slots SET reserved=reserved-1
      WHERE id=OLD.capacity_slot_id AND reserved>0;
    GET DIAGNOSTICS affected=ROW_COUNT;
    IF affected<>1 THEN RAISE EXCEPTION 'Capacity reservation could not be safely released' USING ERRCODE='23514'; END IF;
    NEW.capacity_reserved:=false;
  ELSIF OLD.capacity_reserved AND NEW.capacity_slot_id IS DISTINCT FROM OLD.capacity_slot_id THEN
    UPDATE public.service_capacity_slots SET reserved=reserved-1
      WHERE id=OLD.capacity_slot_id AND reserved>0;
    GET DIAGNOSTICS affected=ROW_COUNT;
    IF affected<>1 THEN RAISE EXCEPTION 'Original capacity reservation could not be released' USING ERRCODE='23514'; END IF;
    UPDATE public.service_capacity_slots SET reserved=reserved+1
      WHERE id=NEW.capacity_slot_id AND service_id=NEW.service_id
        AND fulfilment_mode=NEW.fulfilment_mode
        AND branch_id IS NOT DISTINCT FROM NEW.branch_id
        AND status='open' AND starts_at>now() AND reserved<capacity;
    GET DIAGNOSTICS affected=ROW_COUNT;
    IF affected<>1 THEN RAISE EXCEPTION 'Replacement capacity slot is full or unavailable' USING ERRCODE='23514'; END IF;
    NEW.capacity_reserved:=true;
  ELSIF NEW.status='confirmed' AND OLD.status IS DISTINCT FROM 'confirmed' THEN
    IF NEW.capacity_slot_id IS NULL THEN RAISE EXCEPTION 'A capacity slot is required before confirming a booking' USING ERRCODE='23514'; END IF;
    UPDATE public.service_capacity_slots SET reserved=reserved+1
      WHERE id=NEW.capacity_slot_id AND service_id=NEW.service_id
        AND fulfilment_mode=NEW.fulfilment_mode
        AND branch_id IS NOT DISTINCT FROM NEW.branch_id
        AND status='open' AND starts_at>now() AND reserved<capacity;
    GET DIAGNOSTICS affected=ROW_COUNT;
    IF affected<>1 THEN RAISE EXCEPTION 'The selected service slot is full or no longer available' USING ERRCODE='23514'; END IF;
    NEW.capacity_reserved:=true;
  END IF;
  RETURN NEW;
END;
$$;
GRANT EXECUTE ON FUNCTION public.mgt_manage_booking_capacity() TO mgt_app;
GRANT SELECT,INSERT,UPDATE ON public.payment_provider_events TO mgt_app;
GRANT SELECT,INSERT ON public.service_order_events TO mgt_app;
GRANT EXECUTE ON FUNCTION public.mgt_prevent_phase4_event_mutation() TO mgt_app;
GRANT EXECUTE ON FUNCTION public.mgt_guard_payment_transition() TO mgt_app;
