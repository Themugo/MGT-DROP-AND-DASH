# 05 — Navigation and route map

Header (`src/public/SiteChrome.tsx`): Home · Laundry (dropdown) · Cleaning (dropdown) · Commercial · How It Works · Contact · Sign in / My account · **Book a Service**.

- Dropdowns open on click, expose `aria-expanded`, close on Escape (focus returns to the button), on outside click and on focus leaving. Menu items come from the API.
- Below 1080 px the navigation becomes a drawer with an "Open menu" / "Close menu" button; Escape closes it and page scroll is locked while open.
- Signed-in staff also see their workspace buttons (Administration, Branches, Operations), unchanged from Phase 8.

## Routes (`src/public/routes.ts`)
| Path | Page |
|---|---|
| `/` | Home |
| `/services` | All services with search and filters |
| `/laundry`, `/cleaning` | Family catalogues |
| `/residential`, `/commercial` | Segment catalogues |
| `/laundry/<slug>`, `/cleaning/<slug>` | Service detail |
| `/services/<slug>` | Legacy link, redirected (replace) to the canonical URL |
| `/pricing` | Pricing |
| `/how-it-works`, `/about`, `/contact` | Information |
| `/privacy`, `/terms` | Legal placeholders (report 20) |
| `/book`, `/book/<slug>`, `/book/<slug>?intent=quote` | Booking and quote flow |
| `/sign-in`, `/account` | Sign-in and customer account (noindex) |
| anything else (e.g. `/shop`, `/cart`) | Not found (noindex) |

Slugs are derived from the service name on the server (`publicServiceSlug`), e.g. "Wash & Fold" → `wash-and-fold`. Production hosting must serve `index.html` for these paths (SPA fallback) and proxy `/sitemap.xml` (report 20).
