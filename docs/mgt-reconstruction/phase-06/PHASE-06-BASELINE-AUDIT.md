# Phase 6 Baseline Audit

## Source checkpoint

- Runtime-acceptance archive SHA-256: `de04bdbac1e1e2b0bbc2414c6fa5f3a0467209f4f49619b1f544f8fdc97edb9a`.
- Phase 5 archive SHA-256: `00b351227c2d04002d317e8cfafd362fed2d0cdc1dcc06dfa0608d9dcdee037d` (matched).
- Both ZIP archives passed integrity checks.
- Starting branch: `main`.
- Starting full HEAD: `61661c2f0ca544b86b79a176f1c329ae466cf234`.
- Starting tree: clean.
- No Git remote configured.

## Existing customer capabilities found

The Phase 4 backend already contained customer registration/login/logout, `/api/auth/me`, customer profile GET/PUT, address GET/POST, quotation GET/POST and decision, pricing preview, booking GET/POST, cancellation and capacity-aware rescheduling, invoice list, payment initiation and in-app notifications. The Phase 5 public website already linked service requests to those workflows.

The original customer account screen rendered request forms and basic booking/quote/address/invoice/notification lists together. It did not provide dedicated record detail/tracking, invoice detail/payment/refund history, notification read state, full address edit/default operations, password change or a support conversation workflow.

## Existing database domain

Canonical tables reused: `customers`, `auth_users`, `auth_sessions`, `customer_addresses`, `quotes`, `quote_revisions`, `quote_approvals`, `bookings`, `booking_events`, `service_orders`, `service_order_events`, `fulfilment_legs`, `invoices`, `payments`, `refunds`, `notifications`, `audit_events` and `complaints`.

The existing `complaints` table represents formal service-order complaints and is not a general customer conversation model. Phase 6 adds a support ticket/message model for customer assistance; it does not replace the formal complaints or rework domain.

## Migration preservation

Migrations 0001–0005 were byte-compared with the preserved Phase 5 archive and are unchanged. Phase 6 adds `0006_customer_portal.sql`. It remains pending until the authorized database identity and backup/restore prerequisites can be established.

## Environment

Node `v22.16.0`; npm `10.9.2`. No Docker executable/daemon, PostgreSQL client/server or local project `node_modules` were available. No MGT `.env` was present in the working copy. No live database was contacted.
