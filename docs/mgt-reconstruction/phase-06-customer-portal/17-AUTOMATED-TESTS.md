# 17 — Automated testing report

Status: **IMPLEMENTED — RUNTIME VERIFICATION PENDING** (see [22-FINAL-ACCEPTANCE.md](22-FINAL-ACCEPTANCE.md)). Date: 2026-12-19 (Africa/Nairobi). Branch `main`, start `626ec06`.

## Phase 6 API, ownership and security suite — `tests/phase6/customer-portal.integration.mjs`
Run `P6CP-MXUBZWC9`: **67 passed, 0 failed**, executed against the live API and PostgreSQL 17 (disposable).

| # | Group | Check | Result | Detail |
|---|---|---|---|---|
| 1 | setup | synthetic branch, staff, pricing and capacity created | PASS | branch 37dfb8f0-fc3c-449e-8819-2be05b8ce580 |
| 2 | account | Personal and business customers register with the existing identity model | PASS | customers table only (no second identity store) |
| 3 | account | Business registration without a business name is refused | PASS | HTTP 400 |
| 4 | account | Logout ends the session and login works again | PASS | ok |
| 5 | account | Profile shows identity and security facts without secrets | PASS | no hashes or tokens |
| 6 | account | Profile update persists; preferences validated; in-app cannot be disabled | PASS | persisted |
| 7 | account | Verified contact changes (email, phone) are not changed without verification | PASS | both 409 |
| 8 | account | Business details: business account can save billing details; KRA PIN validated | PASS | P051234567X |
| 9 | account | Personal account cannot set business details | PASS | HTTP 409 |
| 10 | account | Customer cannot change their own account type (database column guard) | PASS | 42501 |
| 11 | addresses | Kenyan address with county, estate, building, floor and landmark is stored | PASS | stored |
| 12 | addresses | Irrelevant fields are optional; invalid premises type refused | PASS | validated |
| 13 | addresses | Edit and set default address persist | PASS | one default |
| 14 | addresses | Unused address can be removed (archived, row kept, default moves) | PASS | archived |
| 15 | security-account | Password change verifies the current password and revokes other sessions | PASS | revoked |
| 16 | security-account | Session list shows the current device only with no tokens; revoke-others and revoke work | PASS | 2 sessions |
| 17 | security-account | Another customer cannot revoke my session | PASS | HTTP 404 |
| 18 | security-account | Password reset: generic response for known and unknown emails | PASS | identical |
| 19 | security-account | Password reset: token works once, expires sessions, and is never stored in clear | PASS | single use |
| 20 | security-account | Password reset requests are rate limited | PASS | HTTP 429 |
| 21 | bookings | Bookings created through the existing booking engine | PASS | 6 for A |
| 22 | bookings | Booking list: canonical filters, counts and pagination | PASS | 6 total |
| 23 | bookings | Booking detail returns server-decided actions and documents | PASS | actions ok |
| 24 | bookings | Modify instructions on an eligible booking (persisted, audited, timeline event) | PASS | ok |
| 25 | bookings | Address change refused for a drop-off booking; allowed for an on-site booking with an owned address | PASS | rules applied |
| 26 | bookings | Customer cannot alter financial or status fields through modification | PASS | server price kept (480.00) |
| 27 | bookings | Cancellation preview explains implications without fabricating fees | PASS | eligible, no fee |
| 28 | bookings | Cancelling a requested booking persists, keeps the record and notifies once | PASS | cancelled once |
| 29 | bookings | Cancelling a confirmed booking closes its unstarted service order and releases capacity | PASS | order cancelled, slot released |
| 30 | bookings | Booking with a recorded payment must be cancelled through support (refund assessed by finance) | PASS | routed to support |
| 31 | tracking | Laundry tracking shows recorded operational milestones in order, with weight | PASS | 13 milestones |
| 32 | tracking | Milestone timestamps equal the recorded database events | PASS | 2026-12-19T11:26:06.429Z |
| 33 | tracking | Fulfilment (collection/delivery) stages and schedule appear; scheduled vs recorded distinguished | PASS | scheduled separate |
| 34 | tracking | Residential cleaning tracking: team assigned, in progress, quality inspection | PASS | 12 milestones |
| 35 | tracking | Commercial cleaning tracking uses its own job record | PASS | commercial |
| 36 | tracking | Laundry customer notifications for real milestones (no duplicates) | PASS | [{"template_code":"booking_confirmed","c":4},{"template_code":"laundry_washing","c":1}] |
| 37 | finance | Invoice list: authoritative totals, paid and outstanding computed by the server | PASS | KES 480.00 outstanding |
| 38 | finance | Void invoices carry no outstanding balance | PASS | void excluded |
| 39 | finance | Payment detail and receipt only for confirmed payments; no provider metadata | PASS | receipt gated on success |
| 40 | finance | Invoice, quote and booking documents are owner-only and escape stored text | PASS | owner only |
| 41 | finance | Refund information is visible and linked to its payment; customer cannot raise or approve refunds | PASS | read-only |
| 42 | finance | Customer cannot mark invoices paid, change totals or payment records | PASS | all refused |
| 43 | support | Support ticket with new categories; customer never sees internal priority | PASS | MGT-SUP-MXUBZZIK-7610A7 |
| 44 | support | Staff response is delivered; internal notes stay hidden; customer reply persists | PASS | thread ok |
| 45 | support | Complaint needs a started service; with one it is linked, prioritised by the server and auditable | PASS | priority high (server rule) |
| 46 | support | Rework cannot be requested before the service is ready; allowed after; never auto-approved | PASS | pending assessment |
| 47 | support | Staff decisions: explanation required; rework opened only with operational authority; history kept | PASS | resolved with rework |
| 48 | support | Customer cannot change complaint status or resolution directly | PASS | 0 rows |
| 49 | support | Account closure request recorded once with retention notice | PASS | request only |
| 50 | notifications | Notifications are scoped, linkable and can be marked read (single and all) | PASS | 33 notifications |
| 51 | notifications | Complaint status change notified the customer | PASS | 2 |
| 52 | dashboard | Overview counts come from records (cancelled not active) with greeting and upcoming services | PASS | 5 active |
| 53 | dashboard | Recent activity is the customer's own, newest first, with links | PASS | 25 items |
| 54 | dashboard | Business account sees its own business name in the overview | PASS | P6CP-MXUBZWC9 Offices Kenya Ltd |
| 55 | dashboard | Completed service can be reviewed once; not before completion | PASS | one review |
| 56 | isolation | B cannot read A's booking, tracking or cancellation preview | PASS | 404 |
| 57 | isolation | B cannot read A's invoice, payment or documents | PASS | 404 |
| 58 | isolation | B cannot read A's support ticket or post into it | PASS | 404 |
| 59 | isolation | B cannot change, default or remove A's address | PASS | 404 |
| 60 | isolation | B cannot modify, cancel or complain about A's booking with a guessed id | PASS | refused |
| 61 | isolation | B cannot approve A's quotation | PASS | B refused, A declined |
| 62 | isolation | Customers cannot reach staff or admin endpoints | PASS | 403 |
| 63 | isolation | Customer cannot change account permissions or impersonate staff | PASS | 42501/42501 |
| 64 | isolation | RLS: customer context sees only own progress, complaint history and reviews | PASS | isolated, append-only |
| 65 | isolation | Anonymous requests to every new endpoint are refused | PASS | 401 |
| 66 | isolation | Cross-origin state change refused | PASS | HTTP 403 |
| 67 | teardown | synthetic branch, price book and slots retired (rows kept) | PASS | retired |

## Unit tests — `npm test`
27/27 passed (`tests/*.test.mjs`, including 6 new tests for capabilities, labels, Kenyan addresses, billing details and document escaping).

## Source verifier — `npm run verify:phase6`
31/31 passed. The 22 original checks keep their intent; two regexes were updated because the support list query gained a join and
the portal was split into `src/portal/*`; 9 checks were added for 0009 and the new rules (see 20).
