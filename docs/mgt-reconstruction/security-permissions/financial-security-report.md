# Financial security report

Scope: invoices, payments, payment provider callbacks, refunds, financial reports and exports.

**Live M-Pesa, card or bank processing is NOT active, and Phase 8 did not activate it.** The only provider is `mock`. It is reachable only when `NODE_ENV !== 'production'` **and** `MGT_ENABLE_MOCK_PAYMENTS=true` (`server/index.mjs`, payment-capabilities and payment-initiation handlers). Otherwise initiation answers 503 "No approved payment provider is configured". The static verifier (`verify:phase8`) also asserts that no live provider endpoint (Safaricom/Daraja, Stripe, Paystack) is referenced.

## Controls

### API (server/index.mjs)

| Control | Implementation |
|---|---|
| Invoice issue | `POST /api/admin/invoices` requires finance.manage, and the order must be visible under RLS. |
| Payment initiation | The customer must own the invoice. An open `pending` or `authorized` payment for the same invoice is **reused** (B-09). The outstanding amount is computed in PostgreSQL numeric. A paid invoice is refused. |
| Provider callback | HMAC-SHA256 over the raw body with `MGT_PAYMENT_WEBHOOK_SECRET`. A missing or forged signature is rejected. Amount and currency must match the payment. `(provider, provider_event_id)` is unique, so a duplicate is idempotent and a replay with an altered payload is rejected. Runs in the `integration` context, which can read and write only `payment_provider_events` and the payment it settles. |
| Refund request | finance.manage, plus a branch match unless finance.manage is global (`ensureFinanceBranchAccess`). Only a `succeeded` payment can be refunded. The refundable balance is computed in SQL numeric and counts every requested, approved, processing or succeeded refund. `requested_by` = the acting staff id. |
| Refund approval | finance.manage **and** refund.approve. `approved_by ≠ requested_by`, otherwise 403 `maker_checker_violation`. The update is atomic, `WHERE id=$2 AND status='requested'`, so a duplicate approval gets 409. Audited with the actor's roles, branch and correlation id. Approval does **not** move money: provider execution of refunds remains a separate, unimplemented step. |
| Reports | Finance sections are included only with finance.read. Branch staff are limited to their branches. Export requires finance.read when finance is included, and is audited (`report.exported`). |
| Customer payload | Provider metadata and raw payloads are not exposed to customers (tested). |

### Database (migration 0007)

| Trigger or constraint | Guarantee |
|---|---|
| `invoices_integrity_guard` (`mgt_guard_invoice_integrity`) | After issue, subtotal, fees, tax, total, currency, owner, order, number and issue time are immutable. A void invoice cannot be reopened. |
| `payments_integrity_guard` (`mgt_guard_payment_integrity`) | Amount, currency, owner, order, invoice, provider, idempotency key, and a provider reference once set, are immutable. State transitions are still governed by the pre-existing `mgt_guard_payment_transition`. |
| `refunds_integrity_guard` (`mgt_guard_refund_integrity`) | Amount, payment and requester are immutable. A new refund must start as `requested`. Transitions: requested→approved or rejected; approved→processing or failed; processing→succeeded or failed. Approval requires an approver other than the requester. Active refunds may never exceed the captured amount, checked under `FOR UPDATE` on the payment, **in every context including system**. |
| `refunds_approver_differs_chk` (NOT VALID) | Approver ≠ requester for all new and updated rows. It is NOT VALID so that historical rows are not re-validated; no historical row is rewritten. |
| `payment_provider_events_integrity_guard` | The callback inbox is append-only apart from `processing_status`, `processed_at` and `rejection_reason`. Only those three columns are granted for UPDATE. |
| Grants | `mgt_app` cannot DELETE or TRUNCATE any financial row. |
| RLS | A customer sees only their own invoices, payments and refunds. Staff see financial rows only through the branch chain. A customer context cannot insert a succeeded payment or mark an invoice paid. |

## Evidence (post-change, disposable DB, all PASS)

`financial` group (17 checks):
- forged and unsigned callbacks rejected;
- duplicate pending initiation reuses the open payment;
- manipulated callback amount and altered currency rejected;
- valid callback settles, a duplicate is idempotent, and a replay with an altered payload is rejected;
- a second success event cannot double-settle;
- a paid invoice cannot be paid again;
- an over-refund is rejected;
- maker-checker: the requester cannot approve their own refund;
- previous refunds count toward the balance;
- a cashier cannot approve;
- an independent approver can approve once, and a duplicate approval is rejected;
- unauthorised export refused;
- reports without finance.read have no finance section;
- unauthorised invoice creation refused;
- the customer payment payload hides provider metadata.

Database checks:
- a staff context cannot rewrite a settled payment amount or change invoice money columns;
- the database rejects an over-refund even from system context;
- the self-approval UPDATE is refused by the database.

Browser: a cashier is not offered "Approve request", and a direct POST from the page gets 403. A finance officer who clicks "Approve request" on their own request sees the maker-checker refusal with a reference id, and the refund stays `requested` (screenshots `evidence/browser/04-*.png`, `05-*.png`).

## Residual

See `outstanding-security-risks.md`:
- R-03: refund execution is not connected to a provider.
- R-04: the mock provider must stay disabled in production.
- R-05: the report CSV is generated client-side.
