# 06 — Service catalogue

- Source: `GET /api/public/services`, which reads only the `public_service_catalogue` view (verified, ready, visible, not paused, with branch or zone coverage). The frontend has **no** hard-coded service list or price.
- Pages: `/services`, `/laundry`, `/cleaning`, `/residential`, `/commercial`. Search (name, description, summary, category) and chips for family and segment. Cleaning is grouped by category when no filter is set.
- Each card: illustration or admin image, name, summary, segment, price tag (report 8), View Details, and Book Service or Request a Quote depending on what the service allows.

## Verified on the disposable database
- 13 published services listed; laundry 7, cleaning 6, three cleaning groups.
- `LND-ST` (published then paused) and `CLN-PC` (never verified or published) do not appear in the public API, catalogue pages or sitemap; their direct detail and booking URLs show "This service isn’t available" (noindex).
- Filters: all 13 → businesses 10 → business cleaning 3; search "office" returns Office Cleaning.
