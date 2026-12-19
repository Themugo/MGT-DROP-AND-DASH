# 16 — API integration

| Endpoint | Change | Used by |
|---|---|---|
| `GET /api/public/services` | Extended: `slug`, `content`, `availability` per mode (branches, zones), `available_modes`, `quote_bases`, `prices_public`, `pricing[]` | All public pages |
| `GET /api/public/branches`, `/api/public/zones` | Unchanged | Contact, footer, booking |
| `GET /api/public/capacity-slots` | Unchanged | Booking slot choice |
| `GET /api/public/sitemap.xml` | **New** | `/sitemap.xml` |
| `POST /api/auth/register`, `/login`, `GET /api/auth/me` | Unchanged | Inline sign-in |
| `GET/POST /api/customer/addresses` | Unchanged | Booking address step |
| `POST /api/customer/pricing/preview` | Unchanged | Price step |
| `POST /api/customer/bookings` | Unchanged | Send booking |
| `POST /api/customer/quotes` | Unchanged | Send quote |
| `GET /api/admin/services` | Adds `public_content`, `public_price_visible` | Admin |
| `PATCH /api/admin/services/:id/public-content` | **New** | Admin content editor |

Helpers: `server/lib/public-site.mjs` (slug and content validation, unit tested). No second booking, pricing or catalogue engine was added.
