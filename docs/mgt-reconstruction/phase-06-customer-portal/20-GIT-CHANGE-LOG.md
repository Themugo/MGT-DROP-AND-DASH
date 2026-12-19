# 20 — Git change log

Status: **IMPLEMENTED — RUNTIME VERIFICATION PENDING**. Branch `main`. Start commit `626ec06` (Phase 5 HEAD). The documentation commit that adds this folder is the end commit; its hash is recorded in the delivery note next to the archive (a commit cannot contain its own hash).

## Commits

| Commit | Message |
|---|---|
| `8eda079` | db: add additive migration 0009 for customer portal tracking, complaints, booking edits and business details |
| `befa4bd` | api: complete customer portal endpoints for tracking, booking changes, documents, sessions, password reset, complaints and rework |
| `d5d589a` | api: count started jobs as services in progress; hide internal priority on support create |
| `6e0bded` | portal: sidebar and drawer customer portal with bookings, tracking, quotations, payments, addresses, support, notifications and account |
| `7947e50` | auth: forgot-password and reset flow, business account registration |
| `3242665` | tests: Phase 6 portal browser suite at 8 widths; verify-phase6 reads the split portal and checks 0009 |
| `b657188` | portal: quick actions, account type, prompt empty states; drawer contrast fix |
| `964adea` | staff: complaint and rework decision panel in the support workspace |
| (end) | docs: Phase 6 customer portal reports and evidence |

## Files (626ec06..964adea)

| Status | File |
|---|---|
| Added | `database/migrations/0009_customer_portal_completion.sql` |
| Added | `database/rollback/0009_customer_portal_completion.rollback.sql` |
| Modified | `package.json` |
| Modified | `scripts/verify-phase6.mjs` |
| Modified | `server/index.mjs` |
| Modified | `server/lib/customer-portal.mjs` |
| Modified | `src/App.tsx` |
| Modified | `src/CustomerPortal.tsx` |
| Added | `src/StaffComplaintsPanel.tsx` |
| Added | `src/portal/Account.tsx` |
| Added | `src/portal/Addresses.tsx` |
| Added | `src/portal/Bookings.tsx` |
| Added | `src/portal/Notifications.tsx` |
| Added | `src/portal/Overview.tsx` |
| Added | `src/portal/Payments.tsx` |
| Added | `src/portal/Quotes.tsx` |
| Added | `src/portal/Support.tsx` |
| Added | `src/portal/Tracking.tsx` |
| Added | `src/portal/lib.ts` |
| Added | `src/portal/portal.css` |
| Added | `src/portal/ui.tsx` |
| Modified | `src/public/AuthPanel.tsx` |
| Modified | `src/public/site.css` |
| Modified | `src/styles.css` |
| Modified | `tests/customer-portal.test.mjs` |
| Added | `tests/phase6/customer-portal.integration.mjs` |
| Added | `tests/phase6/portal-browser.e2e.mjs` |

Removed files: none. Migrations added: `0009_customer_portal_completion.sql` (plus its rollback script). Historical migrations 0001–0008: unchanged.

## Diff size

```
 27 files changed, 3722 insertions(+), 242 deletions(-)
```

## Verifier changes (intent preserved)

- `scripts/verify-phase6.mjs`: reads `src/CustomerPortal.tsx` plus `src/portal/*`; the support-list ownership regex now matches the query with its booking join; the section check names the ten sidebar entries; the notification-link check targets `linkFor`. Nine checks added for 0009, capabilities, documents, password reset, payment wording and hard-coded prices.
- No other verifier was changed. `CustomerPortal.tsx` imports `apiRequest` directly so the unchanged Phase 8 check still applies.
