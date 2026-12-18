# MGT Backend, API, Service and RPC Inventory

MGT currently has no application backend server or business API layer.

| Category | Count |
|---|---:|
| HTTP API routes / API clients | 0 / 0 |
| Business services / repositories | 0 / 0 |
| RPC functions | 0 |
| Scheduled jobs / background workers | 0 / 0 |
| Webhooks / provider adapters | 0 / 0 |
| Authentication endpoints / storage operations | 0 / 0 |
| Migration runner | 1 |
| Verification scripts | 2 |

## Existing scripts
- `scripts/migrate.mjs`: PostgreSQL migration utility using `pg`; not a business API.
- `scripts/verify-isolation.mjs`: static project-boundary verification.
- `scripts/verify-foundation.mjs`: required-file presence verification.

There is no HTTP server framework, API routing layer, auth/session service, authorization middleware, customer/booking/payment service, notification service, worker or file-storage service. No Supabase client or external integration is configured.

The migration runner checks database name, URL hostname and username, then verifies database and role after connecting. It does not explicitly enforce port 55432 or connected server address. It reads `DATABASE_URL` from `process.env` and does not load `.env` itself.
