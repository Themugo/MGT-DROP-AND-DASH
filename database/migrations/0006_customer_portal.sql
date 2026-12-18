-- MGT Phase 6: customer portal support and read-state contracts.
-- Additive only. Existing customer, booking, service-order and financial records remain authoritative.

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS read_at timestamptz;
CREATE INDEX IF NOT EXISTS notifications_customer_unread_idx
  ON public.notifications(customer_id, created_at DESC)
  WHERE channel='in_app' AND read_at IS NULL;

CREATE TABLE IF NOT EXISTS public.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_number text NOT NULL UNIQUE,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  booking_id uuid,
  service_order_id uuid,
  invoice_id uuid,
  category text NOT NULL CHECK (category IN ('booking','rescheduling','cancellation','laundry_service','cleaning_service','payment_invoice','refund','fulfilment','account_access','general')),
  subject text NOT NULL CHECK (length(trim(subject)) BETWEEN 3 AND 180),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','assigned','in_progress','awaiting_customer','resolved','closed')),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high')),
  assigned_staff_id uuid REFERENCES public.staff_profiles(id) ON DELETE RESTRICT,
  resolved_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (service_order_id IS NULL OR booking_id IS NOT NULL),
  CHECK (invoice_id IS NULL OR service_order_id IS NOT NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS auth_users_id_customer_uq
  ON public.auth_users(id, customer_id);
CREATE UNIQUE INDEX IF NOT EXISTS support_tickets_id_customer_uq
  ON public.support_tickets(id, customer_id);
CREATE UNIQUE INDEX IF NOT EXISTS service_orders_id_booking_customer_uq
  ON public.service_orders(id, booking_id, customer_id);
CREATE UNIQUE INDEX IF NOT EXISTS invoices_id_order_customer_uq
  ON public.invoices(id, service_order_id, customer_id);

CREATE INDEX IF NOT EXISTS support_tickets_customer_created_idx
  ON public.support_tickets(customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS support_tickets_status_updated_idx
  ON public.support_tickets(status, updated_at DESC);

ALTER TABLE public.support_tickets
  ADD CONSTRAINT support_ticket_booking_customer_fk
    FOREIGN KEY (booking_id, customer_id)
    REFERENCES public.bookings(id, customer_id) ON DELETE RESTRICT NOT VALID,
  ADD CONSTRAINT support_ticket_order_customer_fk
    FOREIGN KEY (service_order_id, customer_id)
    REFERENCES public.service_orders(id, customer_id) ON DELETE RESTRICT NOT VALID,
  ADD CONSTRAINT support_ticket_invoice_customer_fk
    FOREIGN KEY (invoice_id, customer_id)
    REFERENCES public.invoices(id, customer_id) ON DELETE RESTRICT NOT VALID;

ALTER TABLE public.support_tickets
  ADD CONSTRAINT support_ticket_order_booking_customer_fk
    FOREIGN KEY (service_order_id, booking_id, customer_id)
    REFERENCES public.service_orders(id, booking_id, customer_id) ON DELETE RESTRICT NOT VALID,
  ADD CONSTRAINT support_ticket_invoice_order_customer_fk
    FOREIGN KEY (invoice_id, service_order_id, customer_id)
    REFERENCES public.invoices(id, service_order_id, customer_id) ON DELETE RESTRICT NOT VALID;

ALTER TABLE public.support_tickets VALIDATE CONSTRAINT support_ticket_booking_customer_fk;
ALTER TABLE public.support_tickets VALIDATE CONSTRAINT support_ticket_order_customer_fk;
ALTER TABLE public.support_tickets VALIDATE CONSTRAINT support_ticket_invoice_customer_fk;
ALTER TABLE public.support_tickets VALIDATE CONSTRAINT support_ticket_order_booking_customer_fk;
ALTER TABLE public.support_tickets VALIDATE CONSTRAINT support_ticket_invoice_order_customer_fk;

CREATE OR REPLACE FUNCTION public.mgt_guard_support_ticket_transition()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE allowed_next text[];
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    NEW.updated_at := now();
    RETURN NEW;
  END IF;
  allowed_next := CASE OLD.status
    WHEN 'open' THEN ARRAY['assigned','in_progress','awaiting_customer','closed']
    WHEN 'assigned' THEN ARRAY['in_progress','awaiting_customer','resolved','closed']
    WHEN 'in_progress' THEN ARRAY['awaiting_customer','resolved','closed','assigned']
    WHEN 'awaiting_customer' THEN ARRAY['in_progress','resolved','closed']
    WHEN 'resolved' THEN ARRAY['open','closed']
    ELSE ARRAY[]::text[]
  END;
  IF NOT (NEW.status = ANY(allowed_next)) THEN
    RAISE EXCEPTION 'Invalid support ticket transition: % -> %', OLD.status, NEW.status USING ERRCODE='23514';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
CREATE TRIGGER support_ticket_status_guard
  BEFORE UPDATE OF status ON public.support_tickets
  FOR EACH ROW EXECUTE FUNCTION public.mgt_guard_support_ticket_transition();

CREATE TABLE IF NOT EXISTS public.support_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES public.support_tickets(id) ON DELETE RESTRICT,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  author_type text NOT NULL CHECK (author_type IN ('customer','staff','system')),
  author_user_id uuid REFERENCES public.auth_users(id) ON DELETE RESTRICT,
  author_staff_id uuid REFERENCES public.staff_profiles(id) ON DELETE RESTRICT,
  body text NOT NULL CHECK (length(trim(body)) BETWEEN 1 AND 8000),
  is_internal boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (ticket_id,customer_id) REFERENCES public.support_tickets(id,customer_id) ON DELETE RESTRICT,
  FOREIGN KEY (author_user_id,customer_id) REFERENCES public.auth_users(id,customer_id) ON DELETE RESTRICT,
  CHECK (
    (author_type='customer' AND author_user_id IS NOT NULL AND author_staff_id IS NULL AND is_internal=false) OR
    (author_type='staff' AND author_user_id IS NULL AND author_staff_id IS NOT NULL) OR
    (author_type='system' AND author_user_id IS NULL AND author_staff_id IS NULL)
  )
);
CREATE INDEX IF NOT EXISTS support_messages_ticket_created_idx
  ON public.support_messages(ticket_id, created_at);

CREATE TABLE IF NOT EXISTS public.support_ticket_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES public.support_tickets(id) ON DELETE RESTRICT,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  from_status text,
  to_status text NOT NULL CHECK (to_status IN ('open','assigned','in_progress','awaiting_customer','resolved','closed')),
  actor_type text NOT NULL CHECK (actor_type IN ('customer','staff','system')),
  actor_user_id uuid REFERENCES public.auth_users(id) ON DELETE RESTRICT,
  actor_staff_id uuid REFERENCES public.staff_profiles(id) ON DELETE RESTRICT,
  reason text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (ticket_id,customer_id) REFERENCES public.support_tickets(id,customer_id) ON DELETE RESTRICT,
  FOREIGN KEY (actor_user_id,customer_id) REFERENCES public.auth_users(id,customer_id) ON DELETE RESTRICT,
  CHECK (
    (actor_type='customer' AND actor_user_id IS NOT NULL AND actor_staff_id IS NULL) OR
    (actor_type='staff' AND actor_user_id IS NULL AND actor_staff_id IS NOT NULL) OR
    (actor_type='system' AND actor_user_id IS NULL AND actor_staff_id IS NULL)
  )
);
CREATE INDEX IF NOT EXISTS support_ticket_events_history_idx
  ON public.support_ticket_events(ticket_id, created_at);

CREATE OR REPLACE FUNCTION public.mgt_prevent_support_history_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Support messages and ticket events are append-only' USING ERRCODE='42501';
END;
$$;
CREATE TRIGGER support_messages_immutable
  BEFORE UPDATE OR DELETE ON public.support_messages
  FOR EACH ROW EXECUTE FUNCTION public.mgt_prevent_support_history_mutation();
CREATE TRIGGER support_ticket_events_immutable
  BEFORE UPDATE OR DELETE ON public.support_ticket_events
  FOR EACH ROW EXECUTE FUNCTION public.mgt_prevent_support_history_mutation();

GRANT SELECT, INSERT, UPDATE ON public.support_tickets TO mgt_app;
GRANT SELECT, INSERT ON public.support_messages, public.support_ticket_events TO mgt_app;
GRANT SELECT, UPDATE ON public.notifications TO mgt_app;
GRANT EXECUTE ON FUNCTION public.mgt_prevent_support_history_mutation() TO mgt_app;
GRANT EXECUTE ON FUNCTION public.mgt_guard_support_ticket_transition() TO mgt_app;
