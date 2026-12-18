# Phase 5 — Public website reconstruction

Phase 5 replaces the former shop-style public experience with the MGT Drop & Dash Laundry service-business website.

## Scope implemented

- Public homepage and service-business positioning.
- Laundry and cleaning catalogue sections sourced from `/api/public/services`.
- Individual service detail routes at `/services/:service-code-slug`.
- Public pricing guidance at `/pricing`.
- Customer journey explainer at `/how-it-works`.
- Contact and service enquiry guidance at `/contact`.
- Booking and quotation calls to action connected to existing customer portal workflows.
- Responsive navigation, page metadata, robots policy and accessibility foundations.

## Important publication rule

The public website intentionally displays only rows returned by the existing `public_service_catalogue` view. The Phase 2 catalogue contains 15 canonical service definitions, but a service is not exposed merely because it exists in the database. Existing publication, implementation verification, readiness, effective dates, branch/zone coverage and paused-state controls remain authoritative. The admin service catalogue continues to hold all canonical entries.

## Pricing rule

The public website does not invent prices. It explains the pricing bases configured for a published service. Authenticated customers continue to use the Phase 4 server-side price preview endpoint, and quotation-based work continues through the existing quotation workflow. No separate price calculator or public rate table was introduced.

## Dependencies and status

Phase 4 remains partially implemented and blocked on live PostgreSQL, full dependency installation/build and browser/runtime verification. Phase 5 source work is therefore a sequencing exception. The public UI can be source-checked, but the booking, pricing, database and browser journeys cannot be certified end-to-end until Phase 4 runtime acceptance is completed.
