# 10 — Financial reconciliation

Status: **IMPLEMENTED — RUNTIME VERIFICATION PENDING** (see [22-FINAL-ACCEPTANCE.md](22-FINAL-ACCEPTANCE.md)). Date: 2026-12-19 (Africa/Nairobi). Branch `main`, start `626ec06`.

| Rule | Where enforced | Verified by |
|---|---|---|
| Balance = total − succeeded payments, never negative | SQL in overview, invoice list, invoice detail and invoice document | API "Invoice list: authoritative totals…" (480.00 paid → 0.00; open 480.00) |
| Void / refunded / draft invoices owe nothing | same SQL | API "Void invoices carry no outstanding balance" |
| Pending payments do not reduce the balance | same SQL (status='succeeded' only) | API "Payment detail and receipt only for confirmed payments" |
| Overdue = balance > 0 and due date passed | invoice list SQL | list check |
| Frontend never computes authoritative money | UI only formats server strings; the Payments summary sums the server's per-invoice balances for display | `verify-phase6`: "portal does not hard-code prices" |
| Customers cannot mark paid / change totals / edit payments | API has no such routes; RLS and grants deny direct writes | API "Customer cannot mark invoices paid, change totals or payment records" |
| Prices come from admin configuration | Fixtures set rates through `/api/admin/pricing/*`; the portal displays stored totals | browser fixture uses an admin price book (150/kg) |

Jimmy confirmed (2026-12-19) that prices are set by admin and operations in the admin configuration. The portal never hard-codes a price.
