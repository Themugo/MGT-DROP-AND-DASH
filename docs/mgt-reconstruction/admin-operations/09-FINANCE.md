# Finance and Payment Oversight

The portal reuses `/api/admin/finance` and the canonical invoices, payments and refunds. It displays invoice, payment and refund records and exposes approval only to roles intended to manage finance. Refund approval remains an approval record; it does not execute a provider refund.

Reports aggregate successful payments by currency, date, service and branch, and outstanding receivables by currency. Currencies are never combined. Invoice reports exclude void invoices from receivable totals.

Live M-Pesa, bank and card processing remain unconfigured. Mock payments remain test-only. No new ledger was created.
