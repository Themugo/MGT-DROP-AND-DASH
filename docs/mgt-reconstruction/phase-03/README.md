# Phase 3 — Database Architecture

This directory records the source-level database reconciliation for MGT Drop & Dash.

- `PHASE-03-DATABASE-RECONCILIATION-REPORT.md` — schema inventory, decisions, security boundary, migration and blockers.
- `PHASE-03-FOREIGN-KEY-AND-CONTRACT-REGISTER.md` — added ownership relationships and existing database contracts.
- `PHASE-03-EXECUTION-RESULTS.md` — source-level test results and live verification status.

The additive migration is `database/migrations/0004_relational_integrity.sql`. Do not run it against any database except the explicitly authorised MGT PostgreSQL 17 target, and only after taking a verified backup and reviewing the migration ledger.
