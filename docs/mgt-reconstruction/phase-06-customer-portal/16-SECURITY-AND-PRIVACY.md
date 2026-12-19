# 16 — Security and privacy verification

Status: **IMPLEMENTED — RUNTIME VERIFICATION PENDING** (see [22-FINAL-ACCEPTANCE.md](22-FINAL-ACCEPTANCE.md)). Date: 2026-12-19 (Africa/Nairobi). Branch `main`, start `626ec06`.

The 12 attacks required by the prompt, all executed against the running API on the disposable database:

| # | Attempt | Result | Check |
|---|---|---|---|
| 1 | Read another customer's booking | 404 | isolation "B cannot read A's booking, tracking or cancellation preview"; browser "Another customer cannot open this customer's booking by URL" |
| 2 | Read another customer's invoice | 404 | "B cannot read A's invoice, payment or documents" |
| 3 | Read another customer's payment | 404 | same |
| 4 | Read another customer's ticket / post into it | 404 | "B cannot read A's support ticket or post into it" |
| 5 | Change another customer's address | 404, row unchanged | "B cannot change, default or remove A's address" |
| 6 | Modify / cancel / complain with a guessed id | 404, unchanged | "B cannot modify, cancel or complain about A's booking…" |
| 7 | Approve another customer's quote | 404, status unchanged | "B cannot approve A's quotation" |
| 8 | Download another customer's document | 404; anonymous 401 | finance documents check |
| 9 | Manipulate payment status | refused; only signed callbacks change payments | "Customer cannot mark invoices paid, change totals or payment records" |
| 10 | Change account permissions / type | refused (column guard, no route) | "Customer cannot change account permissions or impersonate staff", "…cannot change their own account type" |
| 11 | Unauthorised business changes | personal account 409 | "Personal account cannot set business details" |
| 12 | Reach admin / staff endpoints | 403 | "Customers cannot reach staff or admin endpoints" |

Also verified: RLS at the database role level (`mgt_app` with a customer context sees only its own progress, complaint history and
reviews); anonymous requests to every new endpoint refused; cross-origin state change refused; no password hashes, token hashes,
reset tokens or session tokens in any response; internal staff notes never returned (support and tracking); internal priority
hidden (now also on ticket creation); documents `no-store` + CSP + HTML-escaped (a stored `<script>` is rendered as text);
reset token removed from the address bar on arrival. Phase 8 security suite 123/123 and Phase 8 browser 5/5 still pass.

Not applicable / not built: file uploads (none accepted), CSRF tokens (same-site cookie + origin check, unchanged from Phase 8).
