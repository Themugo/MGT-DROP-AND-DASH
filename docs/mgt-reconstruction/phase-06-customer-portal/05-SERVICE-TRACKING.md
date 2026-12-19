# 05 — Service tracking

Status: **IMPLEMENTED — RUNTIME VERIFICATION PENDING** (see [22-FINAL-ACCEPTANCE.md](22-FINAL-ACCEPTANCE.md)). Date: 2026-12-19 (Africa/Nairobi). Branch `main`, start `626ec06`.

Tracking shows **recorded events only**: `booking_events`, `service_order_events` and the new `service_progress_events`
(written by triggers whenever a laundry job, cleaning job or fulfilment leg changes status). Nothing is simulated, no ETA is
computed (`eta: null` with an explanation) and live location is reported as unavailable.

| Service | Stages shown when recorded |
|---|---|
| Laundry | Request received, Booking confirmed, Items received, Intake inspection, Awaiting your approval, Sorting and preparation, Washing, Stain or special treatment, Drying, Ironing and finishing, Quality control, Packaging, Ready, Handed over; legs: collection scheduled / driver on the way / items collected, branch drop-off, out for delivery, delivered |
| Residential cleaning | Assessment, Quotation prepared, Visit scheduled, Cleaning team assigned, Team dispatched, Team arrived, Cleaning in progress, Quality inspection, Service completed |
| Commercial cleaning | Same cleaning job record, with quotation/approval stages from the quote workflow |

The page separates: **current stage**, **what happens next** (next step on the canonical path), **progress history** (each row
with its recorded timestamp), **scheduled** appointments and leg windows, laundry **intake** (measured weight and item count,
projected from the job without staff notes) and collection/delivery legs. Rows created by the 0009 backfill are labelled
"stage recorded when detailed tracking started". Staff notes and internal reasons are never returned.

Evidence: API group `tracking` (6), incl. "Milestone timestamps equal the recorded database events"; browser checks for laundry
(weight 4.2 kg, scheduled pick-up, no internal note) and cleaning. Screenshot `desktop-1440-tracking-laundry.png`.
