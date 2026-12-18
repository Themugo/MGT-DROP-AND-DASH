-- MGT Phase 3: relational integrity and service-booking/financial ownership reconciliation.
-- Additive only. No customer, booking, invoice, payment, refund or audit rows are rewritten.
-- Constraints are validated; existing inconsistent data aborts this transactional migration.
-- No RLS is enabled: current runtime uses shared mgt_app and has no transaction-local DB principal.

-- Composite candidate keys make ownership part of the referenced identity.
CREATE UNIQUE INDEX IF NOT EXISTS customer_addresses_id_customer_uq ON public.customer_addresses(id, customer_id);
CREATE UNIQUE INDEX IF NOT EXISTS quotes_id_customer_service_uq ON public.quotes(id, customer_id, service_id);
CREATE UNIQUE INDEX IF NOT EXISTS bookings_id_customer_service_uq ON public.bookings(id, customer_id, service_id);
CREATE UNIQUE INDEX IF NOT EXISTS bookings_id_customer_uq ON public.bookings(id, customer_id);
CREATE UNIQUE INDEX IF NOT EXISTS service_orders_id_customer_uq ON public.service_orders(id, customer_id);
CREATE UNIQUE INDEX IF NOT EXISTS service_orders_booking_customer_uq ON public.service_orders(booking_id, customer_id);
CREATE UNIQUE INDEX IF NOT EXISTS invoices_id_customer_uq ON public.invoices(id, customer_id);
CREATE UNIQUE INDEX IF NOT EXISTS complaints_id_order_uq ON public.complaints(id, service_order_id);

-- A quote or booking cannot point at another customer's address.
ALTER TABLE public.quotes ADD CONSTRAINT quotes_address_customer_fk
  FOREIGN KEY (address_id, customer_id) REFERENCES public.customer_addresses(id, customer_id)
  ON DELETE RESTRICT NOT VALID;
ALTER TABLE public.bookings ADD CONSTRAINT bookings_address_customer_fk
  FOREIGN KEY (address_id, customer_id) REFERENCES public.customer_addresses(id, customer_id)
  ON DELETE RESTRICT NOT VALID;

-- A booking's quote must belong to the same customer and service.
ALTER TABLE public.bookings ADD CONSTRAINT bookings_quote_customer_service_fk
  FOREIGN KEY (quote_id, customer_id, service_id) REFERENCES public.quotes(id, customer_id, service_id)
  ON DELETE RESTRICT NOT VALID;

-- Service order and booking ownership must agree.
ALTER TABLE public.service_orders ADD CONSTRAINT service_orders_booking_customer_fk
  FOREIGN KEY (booking_id, customer_id) REFERENCES public.bookings(id, customer_id)
  ON DELETE RESTRICT NOT VALID;

-- Invoice and payment customer ownership must agree with their commercial order.
ALTER TABLE public.invoices ADD CONSTRAINT invoices_order_customer_fk
  FOREIGN KEY (service_order_id, customer_id) REFERENCES public.service_orders(id, customer_id)
  ON DELETE RESTRICT NOT VALID;
ALTER TABLE public.payments ADD CONSTRAINT payments_order_customer_fk
  FOREIGN KEY (service_order_id, customer_id) REFERENCES public.service_orders(id, customer_id)
  ON DELETE RESTRICT NOT VALID;
ALTER TABLE public.payments ADD CONSTRAINT payments_invoice_customer_fk
  FOREIGN KEY (invoice_id, customer_id) REFERENCES public.invoices(id, customer_id)
  ON DELETE RESTRICT NOT VALID;

-- Customer-facing feedback and complaints must reference the same customer's order.
ALTER TABLE public.customer_reviews ADD CONSTRAINT customer_reviews_order_customer_fk
  FOREIGN KEY (service_order_id, customer_id) REFERENCES public.service_orders(id, customer_id)
  ON DELETE RESTRICT NOT VALID;
ALTER TABLE public.complaints ADD CONSTRAINT complaints_order_customer_fk
  FOREIGN KEY (service_order_id, customer_id) REFERENCES public.service_orders(id, customer_id)
  ON DELETE RESTRICT NOT VALID;
ALTER TABLE public.rework_tasks ADD CONSTRAINT rework_tasks_complaint_order_fk
  FOREIGN KEY (complaint_id, service_order_id) REFERENCES public.complaints(id, service_order_id)
  ON DELETE RESTRICT NOT VALID;

-- Supporting indexes for foreign-key checks and common operational/financial lookups.
CREATE INDEX IF NOT EXISTS quotes_customer_created_idx ON public.quotes(customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS quote_revisions_quote_created_idx ON public.quote_revisions(quote_id, created_at DESC);
CREATE INDEX IF NOT EXISTS service_orders_customer_created_idx ON public.service_orders(customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS invoices_customer_issued_idx ON public.invoices(customer_id, issued_at DESC);
CREATE INDEX IF NOT EXISTS invoices_service_order_idx ON public.invoices(service_order_id);
CREATE INDEX IF NOT EXISTS payments_customer_created_idx ON public.payments(customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS payments_service_order_idx ON public.payments(service_order_id);
CREATE INDEX IF NOT EXISTS payments_invoice_idx ON public.payments(invoice_id) WHERE invoice_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS refunds_payment_created_idx ON public.refunds(payment_id, created_at DESC);
CREATE INDEX IF NOT EXISTS complaints_customer_created_idx ON public.complaints(customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS rework_tasks_order_status_idx ON public.rework_tasks(service_order_id, status);
CREATE INDEX IF NOT EXISTS booking_events_booking_created_idx ON public.booking_events(booking_id, created_at DESC);
CREATE INDEX IF NOT EXISTS fulfilment_legs_order_created_idx ON public.fulfilment_legs(service_order_id, created_at);

-- Validation failure aborts the migration; investigate rather than altering historical data.
ALTER TABLE public.quotes VALIDATE CONSTRAINT quotes_address_customer_fk;
ALTER TABLE public.bookings VALIDATE CONSTRAINT bookings_address_customer_fk;
ALTER TABLE public.bookings VALIDATE CONSTRAINT bookings_quote_customer_service_fk;
ALTER TABLE public.service_orders VALIDATE CONSTRAINT service_orders_booking_customer_fk;
ALTER TABLE public.invoices VALIDATE CONSTRAINT invoices_order_customer_fk;
ALTER TABLE public.payments VALIDATE CONSTRAINT payments_order_customer_fk;
ALTER TABLE public.payments VALIDATE CONSTRAINT payments_invoice_customer_fk;
ALTER TABLE public.customer_reviews VALIDATE CONSTRAINT customer_reviews_order_customer_fk;
ALTER TABLE public.complaints VALIDATE CONSTRAINT complaints_order_customer_fk;
ALTER TABLE public.rework_tasks VALIDATE CONSTRAINT rework_tasks_complaint_order_fk;

COMMENT ON CONSTRAINT bookings_quote_customer_service_fk ON public.bookings IS 'A booking only consumes a quote for the same customer and service.';
COMMENT ON CONSTRAINT service_orders_booking_customer_fk ON public.service_orders IS 'Service-order ownership matches the originating booking.';
COMMENT ON CONSTRAINT invoices_order_customer_fk ON public.invoices IS 'Invoice customer ownership matches its service order.';
COMMENT ON CONSTRAINT payments_invoice_customer_fk ON public.payments IS 'A payment cannot be linked to another customer invoice.';
