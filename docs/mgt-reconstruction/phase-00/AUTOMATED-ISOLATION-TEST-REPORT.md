# Automated Isolation Test Report

`scripts/verify-isolation.mjs` checks MGT root/package identity, active-source/configuration contamination, local secret file handling, independent migration structure, PostgreSQL version/loopback port identity and independent Git root. It scans active source/configuration rather than the donor provenance documentation.

`scripts/verify-foundation.mjs` checks required foundation files.

Results from the actual run are recorded in `PHASE-00-VERIFICATION-RESULTS.md` and updated before archive creation.
