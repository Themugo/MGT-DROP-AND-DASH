# 08 — Address management

Status: **IMPLEMENTED — RUNTIME VERIFICATION PENDING** (see [22-FINAL-ACCEPTANCE.md](22-FINAL-ACCEPTANCE.md)). Date: 2026-12-19 (Africa/Nairobi). Branch `main`, start `626ec06`.

Kenyan address contract (`kenyanAddress()` in `server/lib/customer-portal.mjs`), stored in the existing `address` jsonb:
required `line1`, `area` (estate/neighbourhood), `city` (town); optional `county`, `street`, `building`, `floor_unit`,
`landmark`, `phone`, `premises_type` (residential/commercial). The pre-Phase 6 keys are unchanged, so older readers still work.

* Add, edit, set default, choose service zone, access instructions.
* Editing an address used by any booking or quote is refused (historical records keep their address); the UI says so and suggests adding a new one.
* "Remove" archives (`archived_at`), never deletes. Refused while an active booking or quote depends on it; the default moves to another address.
* Archived addresses cannot be used for new bookings, quotes or booking changes.

Evidence: API group `addresses` (4) and isolation check "B cannot change, default or remove A's address"; browser
"Address form takes Kenyan fields; removing archives" (row kept with `archived_at`).
