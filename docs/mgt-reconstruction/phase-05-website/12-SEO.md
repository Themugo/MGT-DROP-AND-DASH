# 12 — SEO

- **Per-page metadata** (`src/public/seo.ts`): title, description, robots, Open Graph, Twitter card and canonical URL on every route. Account, sign-in, booking and not-found pages are `noindex`.
- **Structured data**: `Organization` (name only) on all pages; `Service` with provider and area served (from active zones) on detail pages. No ratings, reviews, phone, email, address or social profiles are included because none are verified.
- **Sitemap**: `GET /api/public/sitemap.xml`, served as `/sitemap.xml`. Static public pages plus published services only. Hidden and paused services are excluded.
- **robots.txt**: generated at build time by a Vite plugin: allow `/`, disallow `/account` and `/api/`. The `Sitemap:` line is added only when `MGT_PUBLIC_SITE_URL` is a valid URL.
- **Canonical host**: `VITE_PUBLIC_SITE_URL` (frontend) and `MGT_PUBLIC_SITE_URL` (API). Neither is set yet because the domain is not decided (report 20); the current origin is used meanwhile.
