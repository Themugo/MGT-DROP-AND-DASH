# 02 — Customer portal architecture

Status: **IMPLEMENTED — RUNTIME VERIFICATION PENDING** (see [22-FINAL-ACCEPTANCE.md](22-FINAL-ACCEPTANCE.md)). Date: 2026-12-19 (Africa/Nairobi). Branch `main`, start `626ec06`.

## Routes
The portal lives at `/account` (existing route, App.tsx). Sections use hash routes so deep links survive reloads:

| Hash | Section | Component |
|---|---|---|
| `#/overview` | Overview | `src/portal/Overview.tsx` |
| `#/bookings`, `#/bookings/<id>`, `#/bookings/?status=<s>` | My Bookings | `Bookings.tsx` |
| `#/tracking`, `#/tracking/<bookingId>` | Track Services | `Tracking.tsx` |
| `#/quotes`, `#/quotes/<id>` | Quotations | `Quotes.tsx` |
| `#/payments`, `#/payments/invoice.<id>`, `#/payments/payment.<id>` | Invoices & Payments | `Payments.tsx` |
| `#/addresses` | Addresses | `Addresses.tsx` |
| `#/support`, `#/support/new`, `#/support/complaint`, `#/support/<ticketId>` | Support Centre | `Support.tsx` |
| `#/notifications` | Notifications | `Notifications.tsx` |
| `#/account` | My Account | `Account.tsx` |
| Sign Out | calls the existing `/api/auth/logout` | `CustomerPortal.tsx` |

`src/CustomerPortal.tsx` is the shell: desktop sidebar (≥1024 px), a top bar with a slide-in drawer below 1024 px, badge counts
(unread notifications, quotes awaiting decision, unpaid invoices) from `GET /api/customer/overview`. Its props are unchanged, so
`App.tsx` integration (book a service, book an approved quote, sign out) is untouched.

## Shared building blocks
`src/portal/lib.ts` (API helpers over the Phase 8 `apiRequest`, types, Nairobi-time formatting, status wording) and
`src/portal/ui.tsx`: `StatusBadge` (icon + text + tone, never colour alone), `PageHead`, `Empty`, `Loading`, `ErrorBox`, `Notice`,
accessible `Dialog` (focus in, Tab trap, Escape, focus returns), `Timeline`, `Stat`, `Pager`, `DocLink`, and hooks
`useResource` (never shows a previous record while a new one loads) and `useAction`. Styles: `src/portal/portal.css` using the
Phase 5 tokens (navy `#0d2b45`, teal `#22b8b1`, teal text `#0a6f6c`).

## Trust model
The browser decides nothing. Every list, figure and button comes from the API; actions such as cancel, modify and reschedule are
shown from the server's `actions` capabilities and re-checked by the API, and then by PostgreSQL RLS (0007/0009) and status triggers.
The customer id is always taken from the session, never from the request.
