# MGT local database

- Engine: PostgreSQL 17.
- Database: `mgt_drop_dash`.
- Application role: `mgt_app`.
- Local host port: `55432`, bound to loopback only.
- Persistent volume: `mgt_drop_dash_postgres_data`.

The database is a fresh MGT-only foundation. No donor schema, migrations, records, credentials, or Supabase project configuration are imported.

## Start

1. Copy `.env.example` to `.env`.
2. Set `MGT_DB_PASSWORD` in `.env` to a strong local-only password.
3. Set `DATABASE_URL=postgresql://mgt_app:<same-password>@127.0.0.1:55432/mgt_drop_dash`.
4. Run `docker compose up -d db`.
5. Run `npm run db:migrate`.

The migration runner rejects database names other than `mgt_drop_dash` and hosts other than loopback or the isolated Compose service `db`. Do not widen this allowlist for convenience.

The current environment did not have Docker or `psql` installed, so actual PostgreSQL startup and connectivity remain BLOCKED until Docker/PostgreSQL is available locally.
