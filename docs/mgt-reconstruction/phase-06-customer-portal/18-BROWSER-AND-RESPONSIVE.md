# 18 — Browser and responsive testing

Status: **IMPLEMENTED — RUNTIME VERIFICATION PENDING** (see [22-FINAL-ACCEPTANCE.md](22-FINAL-ACCEPTANCE.md)). Date: 2026-12-19 (Africa/Nairobi). Branch `main`, start `626ec06`.

Real Google Chrome (headless, playwright-core) against the production build (`vite preview`) and the live API.
Suite `tests/phase6/portal-browser.e2e.mjs`, run `P6UI-MXUCG4CX`: **26 passed, 0 failed**.
Widths: 360, 390, 430, 768, 1024, 1366, 1440, 1920 px. Every section (and a booking detail) is loaded at every width and checked for
horizontal overflow and error banners.

| # | Check | Result | Detail |
|---|---|---|---|
| 1 | fixture: branch, staff, admin pricing, slots and a business customer with real records | PASS | P6UI-MXUCG4CX, 4 bookings, invoice MGT-INV-MXUCG5BB-931DB8, quote MGT-Q-MXUCG5GL-545D41 |
| 2 | Customer signs in and lands on the portal overview with real figures | PASS | quote callout, KES 600.00 outstanding (admin price 150/kg x 4 kg), 4 active, 2 in progress |
| 3 | Desktop sidebar lists all ten destinations and marks the current page | PASS | sidebar ok |
| 4 | Bookings list filters by canonical status and paginates from the API | PASS | requested 1, cancelled 0 |
| 5 | Cancelling shows the server preview, then records the cancellation | PASS | cancelled in DB, badge updated |
| 6 | Booking instructions can be changed when the server allows it | PASS | saved |
| 7 | Dialogs close with Escape and return focus | PASS | ok |
| 8 | Laundry tracking shows recorded stages, weight and the scheduled pick-up only | PASS | current stage Ironing and finishing, next Quality control |
| 9 | Cleaning tracking shows the team stages | PASS | team assigned, in progress |
| 10 | Quotation approval asks for confirmation and then offers booking | PASS | approved |
| 11 | Invoice payment never shows success before the backend confirms it | PASS | pending until signed callback, then paid with receipt |
| 12 | Owner-only documents open as HTML | PASS | invoice document |
| 13 | Address form takes Kenyan fields; removing archives | PASS | added then archived (row kept) |
| 14 | Support conversation shows staff replies but never internal notes; reply works | PASS | reply recorded |
| 15 | Complaint form creates a linked complaint and opens its conversation | PASS | complaint + ticket linked |
| 16 | Support staff review the complaint in the staff workspace; the customer sees the outcome | PASS | note required, then resolved and shown to the customer |
| 17 | Notifications: unread badge, open related record, mark all read | PASS | all read |
| 18 | Business details validate the KRA PIN on the server and save | PASS | invalid refused, valid stored uppercased |
| 19 | All nine sections render at 8 widths without horizontal overflow | PASS | 8 widths × 10 views |
| 20 | Below 1024px the sidebar becomes a drawer: opens, traps Escape, navigates and closes | PASS | 390 and 768 |
| 21 | Tables become labelled cards on phones | PASS | data-label shown |
| 22 | Another customer cannot open this customer's booking by URL | PASS | not found, nothing leaked |
| 23 | Business registration from the sign-in page requires a business name | PASS | field shown |
| 24 | Forgot password gives a generic answer; reset link sets a new password once | PASS | reset and signed in with the new password |
| 25 | Signing out from the sidebar ends the session | PASS | session ended |
| 26 | No unexpected browser console errors | PASS | none |

## Defects found by these runs and fixed
* Screen-reader-only text inside scrolling tables widened the page at 1024 px (absolute elements escape the scroll box) → scroll containers are positioned.
* Table "card" layout split sub-lines into the label column on phones → label is now an absolutely placed caption.
* Switching between two records of the same kind briefly showed the previous record → `useResource` drops data when the path changes.
* Drawer links were low-contrast (inherited site link colour) → nav colours scoped to the portal.
* "Services in progress" showed 0 while laundry was being washed → overview also counts accepted orders whose job has started.
* "Branch branch" duplication in the booking detail; duplicate "Laundry · Laundry" category.

## Accessibility
Status badges carry an icon and text; dialogs trap focus, close on Escape and return focus (tested); the drawer is a modal dialog
with `aria-expanded`/`aria-controls`, Escape closes it and focus returns to the menu button (tested); tap targets ≥ 44 px (tested
on the menu button); form fields have labels; tables have captions and labelled cells on phones; `aria-current` marks the active
section; reduced-motion respected.

Screenshots: `evidence/screenshots/` — per width `w<width>-overview|bookings|booking-detail.png`, drawers at 390/768,
desktop overview, bookings, tracking, cancel dialog, paid invoice, complaint, account, staff complaints panel, business sign-up at 390.
