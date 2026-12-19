# Phase 6 — Customer portal

Status: **IMPLEMENTED — RUNTIME VERIFICATION PENDING** (see [22-FINAL-ACCEPTANCE.md](22-FINAL-ACCEPTANCE.md)). Date: 2026-12-19 (Africa/Nairobi). Branch `main`, start `626ec06`.

This folder is the Phase 6 execution record for the MGT Drop & Dash customer portal. It extends the Phase 5 archive
(`MGT-DROP-AND-DASH-PHASE-05-EXECUTION-2026-12-19.zip`, SHA-256 `13d6816af94893cb15230e459c1a4d29e134b81d77e9401369a44e56c1f8004e`).
The earlier, partial customer-portal pass recorded in `docs/mgt-reconstruction/phase-06/` is kept unchanged; this folder supersedes it.

| # | Report |
|---|---|
| 01 | [Baseline audit](01-BASELINE-AUDIT.md) |
| 02 | [Portal architecture](02-PORTAL-ARCHITECTURE.md) |
| 03 | [Dashboard](03-DASHBOARD.md) |
| 04 | [Booking management](04-BOOKING-MANAGEMENT.md) |
| 05 | [Service tracking](05-SERVICE-TRACKING.md) |
| 06 | [Personal accounts](06-PERSONAL-ACCOUNTS.md) |
| 07 | [Business accounts](07-BUSINESS-ACCOUNTS.md) |
| 08 | [Addresses](08-ADDRESSES.md) |
| 09 | [Invoices and payment history](09-INVOICES-AND-PAYMENTS.md) |
| 10 | [Financial reconciliation](10-FINANCIAL-RECONCILIATION.md) |
| 11 | [Support centre](11-SUPPORT-CENTRE.md) |
| 12 | [Complaints and rework](12-COMPLAINTS-AND-REWORK.md) |
| 13 | [Notifications](13-NOTIFICATIONS.md) |
| 14 | [API contracts](14-API-CONTRACTS.md) |
| 15 | [Database migration 0009](15-DATABASE-MIGRATION.md) |
| 16 | [Security and privacy](16-SECURITY-AND-PRIVACY.md) |
| 17 | [Automated tests](17-AUTOMATED-TESTS.md) |
| 18 | [Browser and responsive tests](18-BROWSER-AND-RESPONSIVE.md) |
| 19 | [Regression](19-REGRESSION.md) |
| 20 | [Git change log](20-GIT-CHANGE-LOG.md) |
| 21 | [Blockers register](21-BLOCKERS-REGISTER.md) |
| 22 | [Final acceptance](22-FINAL-ACCEPTANCE.md) |

Evidence: `evidence/phase6-api.json` (67 API/security checks), `evidence/phase6-browser.json` (26 browser checks),
`evidence/logs/` (every suite and verifier run in the final regression) and `evidence/screenshots/` (35 screenshots).

## How to re-run (disposable database only)

```
npm run build && npx vite preview            # web on 127.0.0.1:4174, proxies /api to 4179
MGT_ENABLE_MOCK_PAYMENTS=true MGT_DEV_LOG_PASSWORD_RESET_LINKS=true node server/index.mjs > $MGT_API_LOG
npm run test:website:seed                    # Phase 5 seed: LND-WF, CLN-RD, CLN-OF, zone P5-TEST-N
npm run test:portal                          # API + security suite (67)
MGT_PLAYWRIGHT_CORE=... npm run test:portal:browser   # Chrome, 8 widths (26)
npm run verify:phase6
```
Both suites refuse to run unless `system_metadata.disposable_security_test_target='true'`. They create `P6CP-*` / `P6UI-*`
fixtures, never delete rows, and retire their branch, price book and slots at the end.
