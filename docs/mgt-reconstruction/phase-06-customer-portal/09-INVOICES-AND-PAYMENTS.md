# 09 — Invoices and payment history

Status: **IMPLEMENTED — RUNTIME VERIFICATION PENDING** (see [22-FINAL-ACCEPTANCE.md](22-FINAL-ACCEPTANCE.md)). Date: 2026-12-19 (Africa/Nairobi). Branch `main`, start `626ec06`.

* **Invoices**: list excludes drafts; shows number, booking, service, issue and due dates, total, server balance, overdue flag and
  status. Detail shows subtotal, fees, tax, total, paid, balance due, payments and refunds. Invoices have no line-item table in the
  schema; the breakdown shown is the stored subtotal/fees/tax (no invented lines).
* **Documents**: owner-checked HTML invoice, receipt (only for succeeded/refunded payments), quotation (not drafts) and booking
  confirmation, served with `no-store`, `default-src 'none'` CSP and an audit event. No public links; printable from the browser.
* **Payments**: amount, provider label, invoice/order, dates, status and provider reference. No metadata, idempotency key, card
  or bank data is returned. Statuses are the implemented ones: pending, authorized, succeeded, failed, reversed, refunded.
* **Refunds**: amount, status, reference and the payment they belong to. Customers cannot create or approve refunds (maker-checker from 0007).
* **Paying**: only the existing mock adapter exists. The pay button appears only when `MGT_ENABLE_MOCK_PAYMENTS=true` outside
  production and is labelled as a test with no real money. The page then shows "waiting for confirmation" and the invoice
  becomes paid only after the signed callback is processed. No live provider (M-Pesa, Paystack) exists or was activated (blocker B3).

Evidence: API group `finance` (6); browser "Invoice payment never shows success before the backend confirms it" and
"Owner-only documents open as HTML". Screenshot `desktop-1440-invoice-paid.png`.
