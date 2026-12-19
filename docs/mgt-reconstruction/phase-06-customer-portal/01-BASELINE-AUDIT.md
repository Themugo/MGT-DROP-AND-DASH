# 01 — Phase 6 baseline audit

Status: **IMPLEMENTED — RUNTIME VERIFICATION PENDING** (see [22-FINAL-ACCEPTANCE.md](22-FINAL-ACCEPTANCE.md)). Date: 2026-12-19 (Africa/Nairobi). Branch `main`, start `626ec06`.

## Archive and repository
| Item | Result |
|---|---|
| Archive | `/mnt/project-files/drop-and-dash/phase-05/MGT-DROP-AND-DASH-PHASE-05-EXECUTION-2026-12-19.zip` |
| SHA-256 | `13d6816af94893cb15230e459c1a4d29e134b81d77e9401369a44e56c1f8004e` (matches the Phase 5 delivery note and the copy Jimmy attached) |
| Integrity | `unzip -t` clean |
| Branch / HEAD | `main` / `626ec06` "docs: Phase 5 git change log and final acceptance"; working tree clean |
| History | Reconstructed history from `7ade744`; original Phase 1–4 commits are not present (known, see 21) |
| Phase 8 security | Present: migrations 0007 (RLS on 65 tables, grants lockdown, maker-checker refunds) and 0008 (public content). Kept intact. |

## What already existed (reused, not duplicated)
| Area | Existing structure | Finding |
|---|---|---|
| Identity | `auth_users` (one per customer) → `customers` (`customer_type` individual/business, `business_name`) | Reused. No business membership table exists. |
| Sessions | `auth_sessions` (hashed token, idle timeout, revocation); `auth_password_reset_tokens` table | Session handling reused. Reset table existed with **no endpoints** → added. |
| Addresses | `customer_addresses` (jsonb `address`, `zone_id`, `is_default`) | Reused; no delete/archive → added `archived_at`. |
| Bookings | `bookings` + `booking_events`, Phase 4 engine, capacity slots, `bookings.status` CHECK of 12 canonical states | Reused for list/detail/modify/cancel. |
| Orders / jobs | `service_orders`, `laundry_jobs`, `cleaning_jobs`, `fulfilment_legs`, `service_order_events` | Customers cannot read job rows (staff notes); job stage history existed only in the system audit trail → added `service_progress_events`. |
| Quotes | `quotes`, `quote_revisions`, `quote_approvals` | Reused (approve / decline / request change). |
| Finance | `invoices`, `payments` (mock provider only), `refunds` (maker-checker) | Reused; no second ledger. |
| Support | 0006: `support_tickets`, `support_messages` (`is_internal`), `support_ticket_events`, staff inbox | Reused and extended. |
| Complaints | `complaints`, `rework_tasks`, `customer_reviews` tables existed with **no API or UI** | Wired up (API, RLS, UI). |
| Notifications | `notifications` (in-app, idempotency key, `read_at`) | Reused; added read-all, filters, more templates. |
| Frontend | `src/CustomerPortal.tsx`: single 157-line tab page; booking flow in `src/public/` | Replaced by a sidebar/drawer portal of 9 sections (the booking flow is reused, not duplicated). |

## Gaps found and how they were closed
1. Real laundry/cleaning milestones not visible to customers → `service_progress_events` written by triggers (0009).
2. No password reset, no session list → endpoints + UI.
3. No business registration path in the UI → personal/business choice at sign-up; `billing_details` on `customers`.
4. Complaints, rework and reviews not exposed → API, RLS policies, customer and staff UI.
5. No booking modification → `PATCH /api/customer/bookings/:id`, gated by server capabilities.
6. No documents → owner-checked HTML invoice, receipt, quotation and booking confirmation.
7. Old portal showed raw status codes and filtered client-side → canonical filters and paging server-side.
