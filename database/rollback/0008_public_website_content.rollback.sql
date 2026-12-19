-- MGT Phase 5 rollback for 0008_public_website_content.sql
--
-- RUN ONLY: as mgt_migrator, after a verified backup, with explicit authorization, and together
-- with reverting server/index.mjs to a build that does not select the appended view columns.
--
-- NON-DESTRUCTIVE BY DESIGN: services.public_content and services.public_price_visible are KEPT
-- (they hold administrator-entered content). Only the public catalogue view is restored to its
-- 0002 definition, and the ledger row is removed so the migration can be re-applied.

BEGIN;
DO $$
BEGIN
  IF current_user <> 'mgt_migrator' THEN
    RAISE EXCEPTION 'REFUSED: run the 0008 rollback as mgt_migrator (current_user=%)', current_user;
  END IF;
END $$;

-- A view cannot drop columns through CREATE OR REPLACE; dependants are re-created in order.
DROP VIEW public.public_service_categories;
DROP VIEW public.public_service_catalogue;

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

GRANT SELECT ON public.public_service_catalogue, public.public_service_categories TO mgt_app;
COMMENT ON VIEW public.public_service_catalogue IS 'Public-safe service list; only verified, ready, visible and bookable services are exposed.';

DELETE FROM public.schema_migrations WHERE version = '0008_public_website_content.sql';
COMMIT;
