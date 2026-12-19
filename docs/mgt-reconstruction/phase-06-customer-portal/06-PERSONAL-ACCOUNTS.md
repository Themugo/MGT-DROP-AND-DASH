# 06 — Personal account management

Status: **IMPLEMENTED — RUNTIME VERIFICATION PENDING** (see [22-FINAL-ACCEPTANCE.md](22-FINAL-ACCEPTANCE.md)). Date: 2026-12-19 (Africa/Nairobi). Branch `main`, start `626ec06`.

| Capability | Status |
|---|---|
| Name | Editable (`PUT /api/customer/profile`). Preferred name is derived from the first name; no separate column was added. |
| Email | Shown with verified/not-verified state. Change returns `409 verification_required`: there is no email provider, so a verified change workflow cannot run (blocker B2). |
| Phone | Same rule: change refused until verified delivery exists. |
| Notification preferences | email/sms/whatsapp saved; in-app is always on (service-critical, server refuses `in_app:false`). |
| Password change | Current password verified, 12+ characters, other sessions revoked, outstanding reset tokens consumed, rate limited. |
| Password reset | `POST /api/auth/password-reset/request` (generic 202 for known and unknown emails, 5/h per IP+email, 20/h per IP, only a SHA-256 hash stored, 60-minute expiry) and `…/confirm` (single use, revokes all sessions). The UI reads `?reset=` once and removes it from the address bar. **No email is sent**: in development the link is written to the API log only when `MGT_DEV_LOG_PASSWORD_RESET_LINKS=true` (blocker B2). |
| Sessions | List of active sessions (device label from user agent, no tokens), sign out one device, sign out all others. |
| Logout | Sidebar Sign Out → existing logout; the session is revoked server-side. |
| Account closure | `POST /api/customer/account/closure-request` opens one support ticket (duplicate open request → 409) with a retention notice; nothing is deleted. |

Evidence: API groups `account` and `security-account`; browser "Forgot password…", "Signing out…", "Business details…".
