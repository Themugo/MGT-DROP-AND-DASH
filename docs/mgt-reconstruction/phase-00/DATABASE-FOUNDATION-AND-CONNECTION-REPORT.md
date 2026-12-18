# Database Foundation and Connection Report

**Configured target:** PostgreSQL 17, database `mgt_drop_dash`, role `mgt_app`, loopback port `55432`.

Created an isolated Docker Compose service, dedicated named volume, local-only port binding, healthcheck, bootstrap migration ledger and first MGT metadata migration. The Compose service requires `MGT_DB_PASSWORD` from the local `.env` file. The Node migration runner validates database name, role and host before running SQL; it checks SHA-256 checksums of already-applied migrations and refuses modified migration history.

**Runtime status: BLOCKED.** Docker and `psql` were not installed in the execution environment. No PostgreSQL process was started and no database connection was made. Therefore no live schema or migration execution is claimed.
