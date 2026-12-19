# 17 — Test results

All runtime tests ran on 2026-12-19 against a **disposable** PostgreSQL 17 database (Docker `postgres:17-alpine`, fresh volume `mgt_p5_disposable_pgdata`, marker `disposable_security_test_target='true'`), the real API (`server/index.mjs`) and the production build served by `vite preview`, in headless Chrome. All identities use `@security-test.invalid`; all rates and content are synthetic. Raw output is in `evidence/`.

## Source and unit
| Check | Before | After |
|---|---|---|
| verify:isolation | 9/9 | 9/9 |
| verify:foundation | 20/20 | 20/20 |
| verify:phase2 | pass | pass |
| verify:phase3 | 18/18 | 18/18 |
| verify:phase4 | 31/32 | 31/32 (same pre-existing history check) |
| verify:phase5 | 13/14 | 13/14 (same pre-existing history check) |
| **verify:phase5-website** (new) | — | **17/17** |
| verify:phase6 | 22/22 | 22/22 |
| verify:admin-operations | 29/29 | 29/29 |
| verify:phase8 | 25/25 | 25/25 |
| npm test | 16/16 | **21/21** (5 new public-site tests) |
| tsc + vite build | OK | OK |

### Verifier updates (documented, intent kept)
- `verify-phase4.mjs`: the booking UI check also reads `src/public/BookingFlow.tsx` (the form moved there).
- `verify-phase5.mjs`: reads `src/public/` instead of the removed `PublicWebsite.tsx`; checks the new routes, responsive drawer and SEO; "no Phase 5 migration" became "0008 is additive only".
- `verify-phase8-security.mjs`: allows migrations after 0007, still requires 0007 as the seventh and only Phase 8 migration (its checksum check is unchanged).

## Functional and security (API)
`tests/phase5/public-website.integration.mjs`: **27/27** — published-only catalogue, paused/unpublished hidden, no internal fields, price visibility, 12 price lines equal the DB, sitemap, admin content permissions and audit, unsafe image URLs refused, server-side price (KES 600.00 with client price 1.00 ignored), minimum charge, idempotency, ownership, coverage, quote gating.

## Browser
`tests/phase5/website-browser.e2e.mjs`: **20/20** — homepage sections, metadata, dropdown, navigation, catalogues, hidden services, filters, detail page, pricing, legacy redirect, 404 for `/shop` and `/cart`, sitemap and robots, booking journey with inline registration (booking number shown and found in the account), quote journey, validation, no overflow at 8 widths × 6 pages, mobile drawer, keyboard, alt text and single h1, no console errors.

Defects found and fixed during the run: nested form blocked inline sign-in; dropdown closed immediately on desktop (hover and click both toggled); missing favicon caused a console 404. Test expectations were also corrected for CSS-uppercased labels and search matching more than one service.

## Regression
| Suite | Result |
|---|---|
| Phase 8 security integration (`tests/security/phase8-security.integration.mjs`) | **123/123** |
| Phase 8 browser security (`tests/security/phase8-browser.e2e.mjs`) | **5/5** |

The Phase 8 browser test's selectors were updated because "Sign in" and "My account" are now links and anonymous `/account` shows the sign-in page instead of redirecting to `/`. Every security assertion is unchanged (no portal for anonymous users, API 401/403, revoked session clears the portal, cashier cannot approve refunds, maker-checker, idle timeout).

The Phase 5 seed now also enables quotes on `LND-WF`, because the Phase 8 suite reuses it as its quote fixture; the Phase 5 "quotes not enabled" check moved to `LND-WI`.

## Not executed
- Tests against Jimmy's persistent database (not migrated; needs approval).
- Screen-reader pass and automated axe audit.
- Real devices (only Chrome device widths).
