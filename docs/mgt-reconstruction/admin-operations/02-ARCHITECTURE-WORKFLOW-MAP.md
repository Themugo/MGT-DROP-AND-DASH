# Architecture and Workflow Map

The existing single MGT backend and PostgreSQL schema remain authoritative.

- Public website and customer portal remain separate from staff routes.
- Admin page embeds the new Admin & Operations workspace before existing service rollout and branch configuration screens.
- Operations page embeds the same workspace with role-filtered sections and retains the support inbox.
- Frontend navigation is a convenience layer; backend permissions and branch checks remain authoritative.

Canonical flows:

`booking -> capacity reservation -> service_order -> laundry_job | cleaning_job -> service_assignment -> fulfilment_legs -> invoice/payment/refund`

No second booking engine, customer table, service-order engine or financial ledger was created.
