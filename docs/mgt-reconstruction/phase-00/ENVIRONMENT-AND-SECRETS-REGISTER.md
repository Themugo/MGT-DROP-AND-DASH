# Environment and Secrets Register

- `.env.example` contains placeholders and local connection shape only.
- `.env` is ignored by Git and is not included in the foundation ZIP.
- `MGT_DB_PASSWORD` is required by Docker Compose; choose a unique local-only password.
- `DATABASE_URL` must point to local MGT PostgreSQL and use role `mgt_app`.
- No Supabase URL/key, production payment key, messaging credential, storage credential or Topline secret is configured.
- No live external service is connected in Phase 0.
