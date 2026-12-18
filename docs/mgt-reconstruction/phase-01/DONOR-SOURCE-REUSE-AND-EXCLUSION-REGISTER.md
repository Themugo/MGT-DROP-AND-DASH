# Donor Source Reuse and Exclusion Register

## Provenance
The Topline donor ZIP and original Topline ZIP both match their recorded SHA-256 values. Donor extraction was performed in a sibling reference directory, not inside MGT. Donor audit records 92 page files, 96 TSX component files, 14 hooks, 72 frontend library modules, 190 active SQL migrations and 16 Edge Function directories. These figures describe Topline, not MGT.

## MGT files and disposition
| MGT file | Treatment |
|---|---|
| `src/lib/format.ts` | KEEP; MGT-local formatting helpers; source comment says generic patterns adapted |
| `src/App.tsx`, `src/main.tsx` | KEEP foundation; adapt UI later |
| `src/styles.css` | ADAPT later; foundation-only style, not final identity |
| `scripts/migrate.mjs` | KEEP and harden |

## Candidate donor patterns
- Generic UI primitives: ADAPT only after accessibility, dependency, license and styling review.
- Forms/validation: ADAPT into MGT-owned schemas.
- API/error handling: ADAPT after removing Supabase/Topline coupling.
- Financial calculations: DEFER pending MGT service pricing, variable weight and refund rules.
- Audit logging and notifications: ADAPT against MGT-owned event, consent and credential boundaries.
- Auth/RBAC: DEFER; redesign for MGT roles and local DB security.

## Exclusions
Never import Topline Supabase configuration, credentials, `.env`, production records, SQL migrations, schema, Git history, deployment configuration or flooring/product/construction workflows. No donor module was copied during Phase 1.
