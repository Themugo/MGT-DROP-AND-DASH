# Customer Support Implementation Report

## Domain distinction

The existing `complaints` table is a formal service-order complaint/rework domain. It does not provide a general customer conversation thread or support inbox. Phase 6 adds a normalized customer-support conversation model without replacing or duplicating the formal complaint table.

## Implemented

- Support ticket creation with category, subject, message and optional booking/service-order/invoice association. Invoice-only associations resolve and validate the owning service order and booking.
- Customer list/detail/reply routes scoped to the authenticated customer.
- Staff support inbox integrated into existing admin and operations workspaces.
- Staff detail, reply/internal-note and controlled status update endpoints.
- Status history, message history, audit records and customer/staff in-app notifications.
- Internal staff notes are hidden from customer message queries.
- Ticket reference consistency is checked in the API and constrained with composite foreign keys in migration 0006.
- Support messages and status events are append-only at database level.

## Ticket states

`open`, `assigned`, `in_progress`, `awaiting_customer`, `resolved`, `closed`. The server helper and a PostgreSQL status trigger enforce the same allowed transitions. Customer replies to `awaiting_customer` tickets return them to `in_progress`; customers cannot reopen closed/resolved tickets.

## Verification

Unit tests cover valid and invalid transitions. Phase 6 verifier checks ownership and append-only triggers. Live customer/staff conversation and branch authorization tests remain blocked.
