# Customer Account and Security Report

## Implemented

- Reuses existing registration, login, logout and HttpOnly session cookie.
- Customer profile display name and phone updates are scoped to the authenticated customer.
- Phone and email are read-only until verified change workflows are configured; backend rejects unverified phone changes.
- Communication preferences (`email`, `sms`, `whatsapp`, `in_app`) are stored in the existing `customers.communication_preferences` JSONB field after strict boolean/key validation.
- Email is read-only in the portal because an email-change verification flow/provider is not configured.
- Address list, creation, editing, default-address selection and address ownership are implemented. Address edits are rejected when an address is already referenced by a booking or quotation; customers must create a new address to preserve historical records.
- Password change verifies the current password, applies existing scrypt password hashing, updates password-change time and revokes all other active sessions while retaining the current session.
- Logout clears customer portal state and ends the current session.

## Not implemented / deferred

Password reset by email, email/phone verification and external contact delivery require an approved outbound provider. No such provider is configured. No alternative identity provider or customer identity table was introduced.

## Verification

Source verifier checks password-session revocation and ownership-scoped profile/address routes. Unit tests cover customer-facing tracking/notification helpers. Live authentication and cross-customer tests remain blocked by unavailable PostgreSQL/runtime dependencies.
