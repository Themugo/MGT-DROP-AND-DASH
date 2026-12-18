# Phase 6 Outstanding Issues Register

| ID | Priority | Issue | Status / next action |
|---|---|---|---|
| P6-01 | Critical | PostgreSQL 17/Docker unavailable | Restore authorized MGT runtime and verify DB identity/roles before migration |
| P6-02 | Critical | npm registry DNS unavailable; dependencies not installed | Restore registry access; install from project package metadata and generate controlled lockfile |
| P6-03 | Critical | Migration 0006 not applied/catalog checked | Backup and restore-test authorized database, inspect ledger, then apply migration once |
| P6-04 | Critical | Strict TS/Vite production build not passed | Install dependencies, run `npm run build`, correct genuine errors |
| P6-05 | High | API integration and customer-isolation tests not run | Run against isolated restored MGT test DB with two controlled customer identities |
| P6-06 | High | Browser/E2E screenshots not captured | Run Playwright/browser suite at 360/390/768/1024/1440 widths |
| P6-07 | High | Financial/customer reconciliation not performed | Compare protected table counts/totals before and after migration/tests |
| P6-08 | Medium | Email/phone verification and reset delivery unavailable | Configure approved outbound provider and separately implement verified identity workflow |
| P6-09 | Medium | Live payment adapters and provider refunds unavailable | Remain disabled pending provider onboarding and explicit approval |
| P6-10 | Medium | RLS absent | Preserve backend authorization; design DB principal/transaction context before any RLS rollout |
| P6-11 | Medium | Support branch-scope and unlinked ticket role matrix not live tested | Validate customer support, branch support and global admin scenarios |
| P6-12 | Low | Invoice PDF/document generation not present | Browser print remains the current customer representation |

No issue above is represented as passed by source compilation or unit tests.
