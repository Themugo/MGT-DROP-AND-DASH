# Database Identity and Backup Report

**Status: BLOCKED — no database connection.**

Expected identity from the project guard: PostgreSQL 17; database `mgt_drop_dash`; host `127.0.0.1`; published port `55432`; migration identity `mgt_migrator`; runtime identity `mgt_app`. `scripts/db-target.mjs` enforces the migration URL, exact database/host/port/role, non-superuser/non-privileged migration role, PostgreSQL major version 17 and private/loopback server address.

No listener was available at `127.0.0.1:55432`; no PostgreSQL tools or Docker daemon exist in this environment. Therefore database name, owner, roles, server version, migration ledger, schema, records and table counts could not be read. No backup or restore test was possible. No migration or database write was attempted. No empty database was created as a substitute.

Customer, booking, quote, invoice, payment, refund, notification, audit, staff, service and pricing record counts/totals are **not observed**, not zero.
