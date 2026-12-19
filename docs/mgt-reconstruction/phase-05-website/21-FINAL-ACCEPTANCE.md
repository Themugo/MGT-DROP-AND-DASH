# 21 — Final acceptance

## Classification: **IMPLEMENTED — RUNTIME VERIFICATION PENDING**

The public website, catalogue, detail pages, pricing presentation, booking and quote flows, SEO, accessibility work and admin content control are implemented and fully tested on a disposable PostgreSQL 17 database with synthetic data. It is not "COMPLETE — VERIFIED" because it has not run against MGT's own database and configuration:

1. Migrations 0007 (Phase 8) and 0008 (this phase) are not applied to the persistent `mgt_drop_dash` database. Applying them needs Jimmy's go-ahead after a backup.
2. The real catalogue, rates, branches, zones and service content are not configured; all evidence uses synthetic data.
3. The domain, contact details, logo and legal text are not yet provided (report 20).

## Requirement summary
| Area | Status | Evidence |
|---|---|---|
| Baseline audit | Done | 01 |
| Shop removal | No shop existed; guarded against | 02 |
| Homepage A–I with required copy | Done | 03, browser 20/20 |
| Navy/teal design, original illustrations | Done | 04, screenshots |
| Navigation with dropdowns and mobile drawer | Done | 05, browser |
| Backend-driven catalogue, filters, search | Done | 06, API 27/27 |
| Service detail pages | Done | 07 |
| Pricing from authoritative backend only | Done | 08 |
| Booking and quote via existing APIs | Done | 09, 10 |
| Admin control of content and price visibility | Done | 11 |
| SEO: metadata, JSON-LD, sitemap, robots | Done (domain pending) | 12 |
| Accessibility | Done (no screen-reader/axe pass) | 13 |
| Responsive at 8 widths | Done, 0 px overflow | 14 |
| Security and Phase 8 intact | Done | 15, Phase 8 123/123 and 5/5 |
| Regression | All verifiers at baseline or better | 17 |
| Database change | 0008, additive, with rollback | 18 |

## Safety statements
- No Topline project, database, credentials, environment, history or domain was used (`verify:isolation` 9/9).
- Jimmy's persistent database and its volume were not touched. No destructive Docker command was run. No migration was deleted or edited.
- No unexecuted test is reported as passed. No contact details, ratings, reviews, testimonials or availability were invented.

## To reach COMPLETE — VERIFIED
1. Back up the persistent database, then apply 0007 and 0008 and deploy this API with them.
2. Enter the real services, rates (and choose which may be public), branches, zones and content.
3. Set `MGT_PUBLIC_SITE_URL` / `VITE_PUBLIC_SITE_URL`, provide logo, contact details and approved legal text.
4. Re-run `npm run test:website` and `npm run test:website:browser` against that environment (with a disposable copy for the security suites).
