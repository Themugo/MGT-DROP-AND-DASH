-- MGT Phase 5 (public website reconstruction): smallest additive content extension.
--
-- Why this migration exists (see docs/mgt-reconstruction/phase-05-website/18-DATABASE-CHANGE-REPORT.md):
--   * Service detail pages need administrator-managed public copy (summary, inclusions, customer
--     preparation, approved FAQs, an image reference). public.services only has a one-line
--     description, so without a field the content would have to be hard-coded in the frontend.
--   * The administrator must decide whether a service's active approved rates may be shown on the
--     public website as indicative "from" prices. No such control existed; the previous public site
--     deliberately published no prices, so the new control defaults to FALSE (opt-in, no silent
--     change of business policy).
--
-- Additive only: two columns with defaults, one CHECK, and the public catalogue view re-created with
-- the SAME filter and the SAME leading columns plus four appended columns. No row is updated,
-- deleted or rewritten. Historical migrations 0001-0007 are not modified. RLS on public.services
-- (0007 p_reference_read / p_staff_write) already covers the new columns.
--
-- Rollback: database/rollback/0008_public_website_content.rollback.sql (restores the 0002 view;
-- keeps the columns so administrator-entered content is never destroyed).

ALTER TABLE public.services
  ADD COLUMN IF NOT EXISTS public_content jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS public_price_visible boolean NOT NULL DEFAULT false;

ALTER TABLE public.services DROP CONSTRAINT IF EXISTS services_public_content_shape_chk;
ALTER TABLE public.services ADD CONSTRAINT services_public_content_shape_chk
  CHECK (jsonb_typeof(public_content) = 'object' AND octet_length(public_content::text) <= 24000);

COMMENT ON COLUMN public.services.public_content IS
  'Administrator-approved public website copy: summary, overview, inclusions[], preparation[], faqs[{question,answer}], image_url, image_alt. Validated by the API.';
COMMENT ON COLUMN public.services.public_price_visible IS
  'When true, active approved price rules for this service may be shown publicly as indicative starting prices. Default false.';

-- Same definition as 0002 (columns and filter unchanged); four columns appended at the end, which
-- CREATE OR REPLACE VIEW permits without dropping dependants (public_service_categories) or grants.
CREATE OR REPLACE VIEW public.public_service_catalogue AS
SELECT s.id AS service_id, s.code, s.name, s.description, s.service_family,
       s.customer_segment, s.fulfilment_modes, s.pricing_basis, s.quote_request_enabled, s.bookable, s.version,
       c.code AS category_code, c.name AS category_name, s.public_content, s.public_price_visible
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

COMMENT ON VIEW public.public_service_catalogue IS 'Public-safe service list; only verified, ready, visible and bookable services are exposed.';
