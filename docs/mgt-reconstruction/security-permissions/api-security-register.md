# API security register

Every route in `server/index.mjs`, with the identity and permission it requires, generated from the source after Phase 8 (`async function routes`). There are 83 route handlers. The line numbers are for commit `ae54289` and later.

## Request pipeline (applies to every route)

1. **Request id.** A UUID is returned as `x-request-id` and used as the audit `correlation_id`.
2. **Same-origin check** for state-changing methods (`assertSameOrigin`). Cross-origin POSTs are rejected (tested). The session cookie is `HttpOnly; SameSite=Strict`, plus `Secure` in production.
3. **Body limits.** JSON bodies are size-capped. Scope and snapshot JSON are capped at 16 KB and 12 KB.
4. **Session resolution.** `getActor` runs in `auth` context and requires `revoked_at IS NULL`, `expires_at > now()`, idle time below `MGT_SESSION_IDLE_MINUTES` and an active account. Roles and permissions are loaded from the canonical tables. A suspended account or revoked session is treated as anonymous, so protected routes answer 401.
5. **One transaction per request** (`withRequestContext`). It runs BEGIN, then sets the identity context (see `rls-policy-inventory.md`), then the handler, then COMMIT, then sends the response. On error it rolls back and clears any `set-cookie`.
6. **Error mapping.**
   - `HttpError` keeps its status.
   - SQLSTATE 42501 (RLS or privilege refusal) becomes 403 "This action is not permitted for your account." The detail goes to the server log only.
   - 23514 with a named constraint becomes a generic message.
   - Everything else becomes 500 with no internals.
   - All error bodies carry `request_id`.
7. **Denial audit.** Every 403, and every 401 where a cookie was presented, writes `security.access_denied` on a separate connection.

## Route register (generated)

"Identity / scope" is what the handler checks before doing any work: `customer` (customer session), `staff` (staff session), `global grant` (permission from an assignment with no branch), `branch` (an explicit branch match on the target), `signed in` (any session). "Permission-dependent behaviour" lists codes that widen or narrow results without refusing outright. In every non-public route, RLS applies underneath as well.

| Method | Path | Identity / scope | Required permission | Permission-dependent behaviour | Source line |
|---|---|---|---|---|---|
| GET | `/api/health` | public | — | — | 365 |
| POST | `/api/auth/register` | public | — | — | 370 |
| POST | `/api/auth/login` | public | — | — | 390 |
| POST | `/api/customer/password` | customer | — | — | 417 |
| POST | `/api/auth/logout` | public | — | — | 434 |
| GET | `/api/auth/me` | public | — | — | 443 |
| GET | `/api/public/capacity-slots` | public | — | — | 449 |
| GET | `/api/public/branches` | public | — | — | 463 |
| GET | `/api/public/zones` | public | — | — | 474 |
| GET | `/api/public/services` | public | — | — | 479 |
| GET | `/api/customer/overview` | customer | — | — | 485 |
| GET | `/api/customer/profile` | customer | — | — | 504 |
| PUT | `/api/customer/profile` | customer | — | — | 509 |
| GET | `/api/customer/addresses` | customer | — | — | 525 |
| POST | `/api/customer/addresses` | customer | — | — | 530 |
| PUT | `/api/customer/addresses/:id` | customer | — | — | 547 |
| POST | `/api/customer/addresses/:id/default` | customer | — | — | 566 |
| GET | `/api/customer/bookings/:id[/tracking]` | customer | — | — | 581 |
| GET | `/api/customer/invoices/:id` | customer | — | — | 613 |
| GET | `/api/customer/payment-capabilities` | customer | — | — | 629 |
| GET | `/api/customer/payments` | customer | — | — | 635 |
| GET | `/api/customer/support` | customer | — | — | 651 |
| POST | `/api/customer/support` | customer | — | — | 658 |
| GET/POST | `/api/customer/support/:id[/messages]` | customer | — | — | 683 |
| GET | `/api/ops/support` | staff | customer.support | — | 712 |
| GET/PATCH/POST | `/api/ops/support/:id[/messages|status]` | staff, branch | customer.support | — | 724 |
| GET | `/api/customer/quotes` | customer | — | — | 769 |
| POST | `/api/customer/quotes` | customer | — | — | 775 |
| GET | `/api/customer/quotes/:id` | customer | — | — | 815 |
| POST | `/api/customer/quotes/:id/decision` | customer | — | — | 832 |
| POST | `/api/admin/quotes/:id/revision` | staff, branch | booking.manage | — | 853 |
| POST | `/api/customer/pricing/preview` | customer | — | — | 878 |
| GET | `/api/customer/bookings` | signed in | — | booking.read.all, booking.read.branch | 894 |
| POST | `/api/customer/bookings/:id/reschedule` | customer | — | — | 916 |
| POST | `/api/customer/bookings/:id/cancel` | customer | — | — | 939 |
| POST | `/api/customer/bookings` | customer | — | — | 955 |
| GET | `/api/admin/quotes` | staff | booking.manage | booking.read.all | 1022 |
| GET | `/api/admin/bookings` | staff | — | booking.read.all, booking.read.branch | 1032 |
| POST | `/api/admin/bookings/:id/confirm` | staff, branch | booking.manage | — | 1049 |
| GET | `/api/admin/services` | staff | service.rollout.read | — | 1098 |
| PATCH | `/api/admin/services/:id/readiness` | global grant | service.readiness.manage | — | 1108 |
| PATCH | `/api/admin/services/:id/implementation` | global grant | service.catalogue.manage | — | 1126 |
| GET | `/api/admin/branches` | global grant | branch.manage | — | 1145 |
| POST | `/api/admin/branches` | global grant | branch.manage | — | 1150 |
| PATCH | `/api/admin/branches/:id` | global grant | branch.manage | — | 1162 |
| GET/PUT | `/api/admin/branches/:id/services` | global grant | branch.manage | — | 1175 |
| PATCH | `/api/admin/services/:id/rollout` | global grant | service.rollout.activate | — | 1198 |
| GET | `/api/admin/pricing` | global grant | pricing.manage | — | 1234 |
| POST | `/api/admin/pricing/books` | global grant | pricing.manage | — | 1242 |
| POST | `/api/admin/pricing/rules` | global grant | pricing.manage | — | 1255 |
| POST | `/api/admin/pricing/books/:id/activate` | global grant | pricing.manage | — | 1273 |
| GET | `/api/admin/capacity-slots` | staff | booking.manage | booking.read.all | 1290 |
| POST | `/api/admin/capacity-slots` | staff, branch | booking.manage | booking.read.all | 1299 |
| GET | `/api/admin/zones` | global grant | zone.manage | — | 1322 |
| POST | `/api/admin/zones` | global grant | zone.manage | — | 1327 |
| PATCH | `/api/admin/zones/:id` | global grant | zone.manage | — | 1338 |
| GET/PUT | `/api/admin/zones/:id/services` | global grant | zone.manage | — | 1350 |
| GET | `/api/admin/overview` | staff | reports.read | — | 1373 |
| GET | `/api/ops/dashboard` | staff | — | booking.read.all, booking.read.branch, cleaning.manage, finance.read, laundry.manage, reports.read, staff.manage | 1386 |
| GET | `/api/ops/my-assignments` | staff, branch | — | booking.read.all | 1457 |
| GET | `/api/ops/workforce` | staff | staff.manage | — | 1472 |
| POST | `/api/admin/reports/export-audit` | staff | finance.read, reports.read | — | 1487 |
| GET | `/api/admin/reports` | staff | reports.read | finance.read | 1500 |
| GET | `/api/ops/queue` | staff, branch | — | booking.read.all, cleaning.manage, fulfilment.manage, laundry.manage, staff.manage | 1547 |
| GET | `/api/customer/notifications` | customer | — | — | 1570 |
| POST | `/api/customer/notifications/:id/read` | customer | — | — | 1578 |
| GET | `/api/ops/notifications` | staff | — | — | 1585 |
| GET | `/api/customer/invoices` | customer | — | — | 1590 |
| POST | `/api/admin/notifications/dispatch` | global grant | staff.manage | — | 1599 |
| POST | `/api/ops/orders/assign` | staff, branch | staff.manage | — | 1614 |
| PATCH | `/api/ops/assignments/:id/:action` | staff, branch | staff.manage | — | 1653 |
| GET | `/api/ops/cleaning/:id/checklist` | staff, branch | cleaning.manage | staff.manage | 1677 |
| POST | `/api/ops/orders/:id/quality` | staff, branch | — | — | 1693 |
| PATCH | `/api/ops/orders/:id/status` | staff, branch | — | booking.manage, staff.manage | 1767 |
| POST | `/api/admin/invoices` | staff | finance.manage | — | 1806 |
| POST | `/api/customer/payments` | customer | — | — | 1823 |
| GET | `/api/admin/finance` | staff | finance.read | — | 1845 |
| POST | `/api/admin/payments/:id/refunds` | staff | finance.manage | — | 1857 |
| POST | `/api/admin/refunds/:id/approve` | staff | finance.manage, refund.approve | — | 1875 |
| POST | `/api/integrations/payments/mock/callback` | public | — | — | 1892 |
| PATCH | `/api/ops/:family/:id/status` | staff | — | booking.read.all, staff.manage | 1925 |
| POST | `/api/ops/fulfilment/:id/assign` | staff, branch | fulfilment.manage, staff.manage | — | 1959 |

### Notes on rows the generator cannot fully express

- `POST /api/ops/orders/:id/quality`: `requireStaff`, then the family permission (`laundry.manage` or `cleaning.manage`), a supervisor or manager role allow-list, and a branch match inside the handler.
- `POST /api/admin/payments/:id/refunds`: a branch match through `ensureFinanceBranchAccess`, skipped only for global `finance.manage`, plus the RLS branch chain.
- `GET /api/customer/bookings`: customers get their own bookings. Staff get the branch-filtered list only with `booking.read.*`.
- `PATCH /api/ops/:family/:id/status`: the family permission, the assignee rule and the transition trigger.
- Public routes:
  - `/api/health` reports the database name, role and version only.
  - The `/api/public/*` routes are reference data.
  - `/api/auth/register` is rate limited (20 per hour per IP).
  - `/api/auth/login` is rate limited, constant-work, and audits failures.
  - `/api/auth/logout` revokes and audits.
  - `/api/auth/me` returns identity, roles and permission codes for the current session only.
  - `/api/integrations/payments/mock/callback` requires an HMAC signature and is gated by environment (see `financial-security-report.md`).

## Phase 8 API corrections

| Id | Route | Before | After |
|---|---|---|---|
| B-05 | `GET /api/admin/bookings` | 500 for anonymous, revoked or suspended sessions | `requireStaff` gives 401/403 |
| B-04 | `POST /api/admin/refunds/:id/approve` | finance.manage only; self-approval allowed | refund.approve, maker-checker, atomic state change, audit with branch |
| — | `POST /api/admin/payments/:id/refunds` | JS float comparison | SQL numeric; `requested_by` required |
| B-09 | `POST /api/customer/payments` | duplicate pending payments | open payment reused; outstanding amount computed in SQL |
| B-14 | `GET /api/ops/support` | branch filter in JS after LIMIT | branch filter in SQL |
| B-13 | `POST /api/auth/login` | timing difference for unknown accounts; failures not audited | dummy-hash scrypt; `auth.login_failed` |
| B-11 | `POST /api/auth/logout` | not audited | `auth.logout` |
| B-10 | all authenticated routes | no idle timeout | idle timeout (default 720 minutes) |
| B-16 | `POST /api/auth/register`, `POST /api/customer/password` | no rate limit | 20/hour/IP; 8 per 15 minutes |
| — | `GET /api/auth/me` | identity and roles | adds effective and global permission codes and the idle timeout |
| B-15 | error handler | constraint names leaked | generic message + `request_id`; denials audited |

## Evidence

The API checks in the post-change suite all pass: customer-isolation 18, staff-rbac 11, branch-isolation 15, financial 17, session 7, audit 10 and workflow-regression 5 ([`evidence/phase8-security-run.txt`](evidence/phase8-security-run.txt)).
