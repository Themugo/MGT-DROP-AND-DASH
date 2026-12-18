# Database Migration Governance

1. All MGT migrations live in `database/migrations/` and use ordered names `NNNN_description.sql`.
2. Applied migrations are immutable. Corrections require a new migration.
3. The migration ledger stores filename, SHA-256 checksum and application timestamp.
4. The runner rejects database names other than `mgt_drop_dash`, roles other than `mgt_app`, and hosts outside the local allowlist.
5. Never run MGT migrations against Topline or any unrelated database.
6. Destructive migrations require explicit review and a verified backup, even in later environments.
7. Seed data must be synthetic and clearly labelled.
8. Schema design for laundry/cleaning is deferred to the architecture phase; no copied donor schema is authoritative.
