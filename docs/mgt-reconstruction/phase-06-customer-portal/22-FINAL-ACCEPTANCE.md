# 22 — Final Phase 6 acceptance report

## Classification: IMPLEMENTED — RUNTIME VERIFICATION PENDING

The customer portal is implemented end to end. It is connected to the existing identity, booking, operations, finance, support
and notification records, and it is verified on a disposable PostgreSQL 17 database with the real API and real Chrome.
It is not **COMPLETE — VERIFIED** for three reasons:

1. Migrations 0007–0009 have not been applied to the persistent MGT database. No live MGT database exists yet (B1).
2. There is no email or SMS provider, so password-reset links and external notifications are not delivered (B2).
3. There is no live payment provider. Only the test payment flow exists (B3).

It is not classed as **NOT APPROVED** because no critical security, financial, ownership or data-integrity defect is open.

| Area | Requirement | Evidence | Verdict |
|---|---|---|---|
| Authentication | Existing identity, sessions, reset | API account and security-account groups (15), browser reset and sign-out | Met (reset delivery pending B2) |
| Dashboard | Real customer data | API dashboard group, browser check 1 | Met |
| Bookings | List, filter, detail, modify, cancel | API bookings group (10), browser checks 3–6 | Met |
| Tracking | Recorded operational events | API tracking group (6), browser checks 7–8 | Met |
| Account | Personal account management | 06 | Met (email and phone changes need verification, B2) |
| Business accounts | Membership and permissions | 07 | Partial: business profile and billing are met; multi-user membership does not exist (D1) |
| Addresses | Persistent, validated, archived instead of deleted | API addresses group, browser address check | Met |
| Quotations | Existing workflow | Browser quote approval, API isolation | Met |
| Invoices | Authoritative records | API finance group | Met |
| Payments | Accurate history, no premature success | Browser payment check | Met (live provider pending B3) |
| Refunds | Existing refund information | API refund check | Met |
| Support | Persistent tickets and conversation | API support group, browser support check | Met (attachments pending B5) |
| Complaints | Linked and auditable | API complaint checks, browser complaint and staff checks | Met |
| Notifications | Persistent, scoped, de-duplicated | API notification checks, browser notification check | Met (external channels pending B2) |
| Documents | Owner-only access | API documents check, browser documents check | Met |
| Security | Server-side ownership | 16: 12 of 12 attacks refused; security suite 123/123 | Met |
| Mobile | Responsive at 8 widths | 18: no overflow at 360–1920 px; drawer tested | Met |
| Regression | Previous phases preserved | 19: all suites pass except 2 history checks that were already failing | Met |
| Testing | Actual results documented | `evidence/*.json`, `evidence/logs/` | Met |
| Git | Traceable checkpoint | 20 | Met (history is reconstructed, H1) |
| Packaging | Verified archive | Delivery note next to the archive (SHA-256) | Met |

## Test totals (final run)

| Suite | Result |
|---|---|
| Phase 6 API, ownership and security tests | 67 passed |
| Phase 6 browser tests | 26 passed |
| Phase 8 security tests | 123 passed |
| Phase 8 browser tests | 5 passed |
| Phase 5 website API tests | 27 passed |
| Phase 5 website browser tests | 20 passed |
| Unit tests | 27 passed |
| Source verifiers | All pass, except 1 pre-existing history check each in Phase 4 and Phase 5 |

**Overall: 295 runtime checks passed and 0 failed. Blocked tests: none.** The checks for delivery by external providers were
not written, because those providers do not exist (B2, B3).

## Status of integrations

| Integration | Status |
|---|---|
| Payments | Test (mock) adapter only. It needs a signed callback and is disabled in production. No live provider was activated. |
| Notifications | In-app notifications are live and de-duplicated. Email, SMS and WhatsApp are not configured. Customer preferences are stored. |
| Database | Verified on a disposable PostgreSQL 17 database (127.0.0.1:55432, `mgt_drop_dash`, roles `mgt_migrator` and `mgt_app`). The persistent volume was not touched. |
| Topline | No Topline project, credential, code or database was used. |

## Next steps to reach COMPLETE — VERIFIED

1. Back up the persistent database.
2. Apply 0007, 0008 and 0009.
3. Deploy this API.
4. Rerun the following suites against that environment:
   - `test:security`
   - `test:portal`
   - `test:portal:browser`
   - the Phase 5 suites
5. Connect an email or SMS provider and a live payment provider. Each needs a security review and explicit approval before it is used.
