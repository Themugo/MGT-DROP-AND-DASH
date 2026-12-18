# Public route register

| Route | Purpose | Data / action |
|---|---|---|
| `/` | Public homepage | Published catalogue summary from `/api/public/services` |
| `/services` | Laundry and cleaning catalogue | `/api/public/services` |
| `/services/:service-code-slug` | Individual service detail | Resolve slug against published service records; no hidden/unpublished lookup |
| `/pricing` | Pricing method explanation | Existing pricing bases from public service records; authoritative calculation remains authenticated |
| `/how-it-works` | Customer journey | Describes existing request and account flow |
| `/contact` | Enquiry entry point | Directs service-specific enquiries to existing quote/booking workflows |
| `/account` | Customer portal | Existing customer APIs and authentication |

The routes use the existing SPA entry point. Production hosting must provide history fallback for these paths. No host-specific rewrite was committed because the deployment provider/domain is not configured in this project baseline.
