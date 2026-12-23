# MGT Phase 8 — execution report (2026-12-23)

## Verdict: PARTIALLY COMPLETE — not production-ready

## Baseline
- Commit: `0cffe31` on `main`, as reported by the owner. This working copy was assembled from supplied archives and has not been compared byte for byte; run `git diff --stat 0cffe31` after extraction.
- Phase 7: unverified; gate waived by the owner. No Phase 7 checkpoint, tag or branch in the history output supplied.
- Migrations 0001–0009: identical (ignoring line endings) to the Phase 06 archive. None changed or added.
- Hero fix: not found on the baseline (marker absent at `0cffe31`). Included as one CSS override block in `src/public/site.css`; the hero component is unchanged.

## Changes
| Finding | Correction |
|---|---|
| Behind a proxy, every user shared one address for rate limits | `MGT_TRUST_PROXY=true` uses the proxy-appended forwarded address |
| No per-address cap on failed sign-ins | 50 per 15 minutes per non-loopback address |
| Full rate-limit reset when a map passed 50,000 keys | Oldest keys dropped |
| Malformed cookie or `Origin: null` caused a server error | Ignored cookie / refused origin |
| `/api/health` disclosed database, role and version | Status only when `NODE_ENV=production` |
| Mock payment callback reachable in production | 404 unless `MGT_ALLOW_MOCK_PAYMENTS=true` |
| API bound to 127.0.0.1 only | `MGT_API_HOST` (default unchanged) |
| No single-page-app fallback configured for Vercel | `vercel.json` rewrites and basic headers |

## Status by area
| Area | Status | Evidence or blocker |
|---|---|---|
| Unit tests | PASS | 32/32, 0 skipped |
| Source verifiers | PARTIAL | Admin 29/29, foundation 20/20, website 18/18, Phase 6 31/31, security 25/25, Phase 3 18/18, Phase 2 and migration target pass, isolation passes in a correctly named Git copy. Phase 4 31/32 and Phase 5 13/14: historical migration baseline cannot be verified in the available history |
| Public pages in a browser | PARTIAL | 14 routes at 3 widths with a mocked API: no overflow, blank page or script error |
| Production build | PARTIAL | Owner built the baseline successfully; this tree not yet built |
| Dependencies | PARTIAL | Owner's `npm ci` reported 0 vulnerabilities for the baseline lockfile (unchanged) |
| Server changes at runtime | BLOCKED | No database or server dependencies here; syntax check and helper unit tests only |
| Database, row-level security, data isolation | BLOCKED | Needs an MGT development PostgreSQL |
| Booking, laundry, cleaning, dispatch, reporting, admin flows | BLOCKED | Needs the database and running API |
| Payments | BLOCKED | Only a mock provider exists. Source shows signature, replay, amount and currency checks; not run |
| Email, SMS, password-reset delivery | BLOCKED | No provider configured; reset links cannot reach customers |
| Backup and restore | BLOCKED | Earlier evidence is from a disposable database only |
| File uploads | NOT VERIFIED | Not audited in this pass |
| Performance | NOT VERIFIED | Not measured |
| Full documentation set (20 items) | PARTIAL | Only this report was added |
| Deployment of API and database | BLOCKED | No hosting configured; needs authorisation |
| Git checkpoint | BLOCKED | Owner must commit |

## Open risks
- Rate limits are held in memory: they reset on restart and are not shared between instances.
- The sitemap derives an `http://` address from the Host header unless `MGT_PUBLIC_SITE_URL` is set. Set it.
- No statement timeout or graceful shutdown on the API.

## Environment variables added
`MGT_TRUST_PROXY` (only behind a proxy that appends X-Forwarded-For), `MGT_API_HOST`, `MGT_ALLOW_MOCK_PAYMENTS` (never for real customers).

## Before go-live
1. `npm ci && npm test && npm run build`
2. On a development database: `npm run db:migrate`, then the suites under `tests/phase5`, `tests/phase6` and `tests/security`.
3. Back up, then restore into a scratch database and compare.
4. Host the API behind HTTPS with `NODE_ENV=production`, and route `/api` and `/sitemap.xml` to it. Add those rewrites to `vercel.json` once the API address exists.
