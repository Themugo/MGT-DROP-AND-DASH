# Payment Integration Register

- Existing `invoices`, `payments` and `refunds` are reused; no second financial ledger was created.
- Invoice generation uses the approved service-order total and is idempotent at the application layer.
- Customer payment initiation verifies invoice ownership, payable state, outstanding balance and idempotency key.
- Mock payment adapter is available only when `MGT_ENABLE_MOCK_PAYMENTS=true` and `NODE_ENV` is not `production`.
- Callback verification requires `MGT_PAYMENT_WEBHOOK_SECRET` and a valid `x-mgt-signature` HMAC-SHA256 over the raw request body.
- Callback inbox enforces unique `(provider, provider_event_id)` and rejects reuse of an event ID with a different payload hash.
- Callback processing checks payment amount and currency, provider reference uniqueness and permitted payment state transitions.
- Payment settlement and invoice status are updated in the same transaction; audit and notification outbox records are included.
- Refund requests are amount-capped and can be approved. Provider execution is not implemented and approval response explicitly reports `provider_execution_not_configured`.
- No live M-Pesa, card, bank or other provider is configured or certified. No credentials were created or assumed.

Local mock testing requires an operator-generated random `MGT_PAYMENT_WEBHOOK_SECRET` and explicit `MGT_ENABLE_MOCK_PAYMENTS=true` in a non-production environment. Neither secret is included in the repository. Production mock payments are always refused.
