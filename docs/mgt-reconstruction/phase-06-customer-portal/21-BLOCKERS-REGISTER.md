# 21 — Outstanding blockers register

Status: **IMPLEMENTED — RUNTIME VERIFICATION PENDING** (see [22-FINAL-ACCEPTANCE.md](22-FINAL-ACCEPTANCE.md)). Date: 2026-12-19 (Africa/Nairobi). Branch `main`, start `626ec06`.

| ID | Blocker / decision | Impact | Needed from |
|---|---|---|---|
| B1 | Migrations 0007, 0008, 0009 not applied to the persistent MGT database (none exists yet) | Runtime acceptance on the real database pending | Jimmy: go-ahead after a verified backup; deploy together with this API |
| B2 | No email/SMS/WhatsApp provider | Password reset links, verified email/phone changes and external notifications cannot be delivered; in-app works | Provider choice and credentials |
| B3 | No live payment provider (M-Pesa / Paystack not implemented) | Only the test (mock) flow exists; real payment entry is unavailable | Provider, credentials, callback/webhook security review, deployment approval |
| B4 | No cancellation-fee policy configured | Portal charges none and says so | Business policy, if any |
| B5 | No secure file storage | No photo/evidence attachments on complaints or tickets | Storage + scanning decision |
| D1 | Business accounts have one sign-in; no membership/role model | Per-member permissions from the prompt cannot be enforced | Decision whether to build multi-user business accounts (new feature) |
| D2 | Orders stay `accepted` while jobs progress (job vs order status split, earlier finding) | Portal reads job progress directly; order status may lag | Operations workflow decision |
| H1 | Reconstructed Git history (original Phase 1–4 commits missing) | verify:phase4/5 each fail one history check | Original repository, if it exists |
| O1 | Logo, contact details, legal text, domain (from Phase 5) | Public site and documents use placeholders | Jimmy |
| O2 | Old `.mgt-cp-*` styles from the previous portal remain in `src/styles.css` (unused) | None functional | Cleanup later |
