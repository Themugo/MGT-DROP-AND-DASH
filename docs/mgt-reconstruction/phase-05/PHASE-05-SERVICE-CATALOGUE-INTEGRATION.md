# Service catalogue integration

The public catalogue is not duplicated in TypeScript. `PublicWebsite` receives the `publicServices` array populated from `GET /api/public/services` and separates the returned rows by `service_family`.

The authoritative Phase 2 seed contains 15 service definitions:

**Laundry:** Wash & Fold; Wash & Iron; Iron Only; Dry Cleaning; Duvets & Bulky Bedding; Stain & Special Treatment; Delicate & Hand Wash; Commercial Laundry.

**Cleaning:** Residential Standard Cleaning; Residential Deep Cleaning; Move-in / Move-out Cleaning; Office Cleaning; Commercial Premises Cleaning; Post-construction Cleaning; Upholstery, Carpet & Mattress Cleaning.

These are canonical database entries, not 15 hardcoded public cards. The public database view exposes only services that have been published, are verified and ready, are within effective dates, are not paused, and have active branch or zone coverage. Services not returned by that view remain absent from public catalogue/detail routes and cannot be made bookable by frontend manipulation.

Service detail slugs are derived from the canonical service `code`. A direct request for a code that is not in the published API response shows a not-currently-published state.
