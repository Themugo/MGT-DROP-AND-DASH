# Frontend security report

**Principle: the browser never authorizes.** Hidden navigation and buttons are only a convenience. Every action is re-checked by the API (permission, branch and ownership) and by PostgreSQL RLS. The browser tests prove this by sending each hidden action directly from the page and observing 403.

Phase 8 did not redesign the Customer Portal or the Admin & Operations portal. The changes are limited to the API client, session-expiry handling and one permission-gated action.

## Changes

| File | Change |
|---|---|
| `src/lib/http.ts` (new) | One shared same-origin JSON client (`apiRequest`) for all portals. On **401** from any non-`/api/auth/*` endpoint it dispatches `mgt:session-expired` and throws `SESSION_EXPIRED_MESSAGE`. On **403** it shows the server's refusal plus a short request reference for support. Other errors keep the server's message. |
| `src/App.tsx`, `src/AdminOperationsPortal.tsx`, `src/CustomerPortal.tsx`, `src/CustomerSupportInbox.tsx` | Their four copies of the fetch helper now delegate to `apiRequest`. No component calls `fetch` directly (checked by `verify:phase8`). |
| `src/App.tsx` | Listens for `mgt:session-expired`. It clears the cached user, admin and customer data, returns protected pages to Home, and shows "Your session has ended. Please sign in again to continue." After sign-in it loads `/api/auth/me` to get the canonical roles and **permission codes**. |
| `src/AdminOperationsPortal.tsx` | "Approve request" on refunds is offered only when the user holds `refund.approve` **and** `finance.manage`, the same codes the API enforces. It has a tooltip explaining maker-checker. The unused role-array check `canFinanceManage` was removed. |

The other role-based tab visibility (`canBookings`, `canFinance` and so on) was kept as it was. It only decides which tabs are shown, and each tab's data comes from an API that enforces permissions.

## Defect found and fixed by the browser tests

The first browser run showed that the login response carries roles but not permission codes. Users who signed in through the form, including legitimate finance approvers, therefore did not see "Approve request" until they reloaded the page. The fix (commit `20ebf45`) loads `/api/auth/me` after sign-in. The same run unified the session-expiry message so the shell's message and the failed call's message match.

## Browser tests

`tests/security/phase8-browser.e2e.mjs` runs headless Google Chrome through playwright-core against `vite preview` (the production build) and the live API on the disposable database. All 5 checks passed in the final run ([`evidence/browser/results.json`](evidence/browser/results.json), [`evidence/browser/browser-run.txt`](evidence/browser/browser-run.txt)).

| Check | Result | Screenshot |
|---|---|---|
| An anonymous visitor opening `/account` lands on the public site, and the API answers 401 | PASS | `01-anonymous-account.png` |
| A customer sees no Operations or Administration navigation. `GET /api/admin/finance`, `GET /api/admin/bookings` and `POST /api/admin/refunds/:id/approve` sent from the page all return 403. After the session is revoked server-side, the next portal action clears the portal and shows the session-ended message. | PASS | `02-customer-portal.png`, `03-customer-session-revoked.png` |
| A cashier is not offered "Approve request" or Administration, and a direct approval POST gets 403 with a request id | PASS | `04-cashier-finance.png` |
| A finance officer who clicks "Approve request" on their own refund sees the maker-checker refusal with a reference, and the refund stays `requested` in the database. After the idle timeout, a reload shows Sign in and no Operations. | PASS | `05-finance-maker-checker.png`, `06-finance-idle-timeout.png` |
| The refusals were audited as `security.access_denied` with correlation ids | PASS | — |

Screenshots show synthetic data only.

## Other observations

- The session cookie is `HttpOnly` and `SameSite=Strict`, and `Secure` when `NODE_ENV=production`. JavaScript cannot read the token.
- The report CSV is assembled in the browser from data the user is already allowed to see. Only the export audit runs on the server (R-05).
- In `02-customer-portal.png`, the two buttons in the customer hero render with no visible label in headless Chrome. This is cosmetic and pre-existing: Phase 8 did not touch that markup. It is not a security issue and was not investigated.
- The static and strict TypeScript build passes (`tsc -b` and `vite build`).
