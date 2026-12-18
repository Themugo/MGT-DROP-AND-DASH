# MGT Phase 2 — State Transition Matrix

**Status:** Proposed implementation baseline; database guards added in an unapplied migration. PostgreSQL execution tests remain blocked.

## Booking

| Current | Allowed next states |
|---|---|
| draft | requested, cancelled |
| requested | assessment, quote_issued, confirmed, declined, cancelled |
| assessment | quote_issued, awaiting_approval, declined, cancelled |
| quote_issued | awaiting_approval, confirmed, declined, cancelled |
| awaiting_approval | confirmed, declined, cancelled |
| confirmed | in_service, cancelled, no_show |
| in_service | fulfilled, cancelled |
| fulfilled | closed |
| closed / declined / cancelled / no_show | terminal in this baseline |

## Canonical service order

| Current | Allowed next states |
|---|---|
| accepted | scheduled, on_hold, cancelled |
| scheduled | in_progress, on_hold, cancelled |
| in_progress | quality_check, on_hold, rework, completed |
| quality_check | ready, rework, in_progress, on_hold |
| ready | completed, rework |
| rework | in_progress, quality_check, completed |
| on_hold | scheduled, in_progress, cancelled |

## Laundry job

| Current | Allowed next states |
|---|---|
| intake | inspection, on_hold |
| inspection | awaiting_approval, sorting, on_hold |
| awaiting_approval | sorting, on_hold |
| sorting | washing, treatment, on_hold |
| washing | treatment, drying, on_hold |
| treatment | washing, drying, on_hold |
| drying | finishing, quality_check, on_hold |
| finishing | quality_check, on_hold |
| quality_check | packaging, rework, on_hold |
| rework | washing, treatment, finishing, quality_check |
| packaging | ready |
| ready | released |
| released | closed |
| on_hold | inspection, sorting, washing, quality_check |

## Cleaning job

| Current | Allowed next states |
|---|---|
| assessment | quoted, awaiting_approval, on_hold |
| quoted | awaiting_approval, scheduled, on_hold |
| awaiting_approval | scheduled, on_hold |
| scheduled | assigned, on_hold |
| assigned | in_progress, on_hold |
| in_progress | quality_check, on_hold |
| quality_check | completed, rework, in_progress |
| rework | in_progress, quality_check |
| completed | closed, rework |
| on_hold | scheduled, assigned, in_progress |

## Cleaning occurrence

| Current | Allowed next states |
|---|---|
| scheduled | assigned, cancelled, missed |
| assigned | in_progress, cancelled, missed |
| in_progress | quality_check, completed |
| quality_check | completed, rework, in_progress |
| rework | in_progress, quality_check |

## Fulfilment leg

| Current | Allowed next states |
|---|---|
| requested | scheduled, cancelled |
| scheduled | assigned, rescheduled, cancelled |
| assigned | en_route, rescheduled, cancelled |
| en_route | arrived, failed |
| arrived | handed_over, completed, failed |
| handed_over | completed, failed |
| failed | rescheduled, cancelled |
| rescheduled | scheduled, cancelled |

## Cross-lifecycle invariants

- Booking confirmation does not imply service work has started.
- Service order completion does not imply delivery has succeeded.
- Fulfilment completion does not imply payment is settled.
- Quote approval applies to a specific immutable quote revision.
- A revised charge must preserve the prior estimate and approval record.
- A service pause prevents new public demand; existing orders remain accessible and continue under an explicit operational decision.
- Recurring cleaning schedules create distinct occurrences; historical occurrences are immutable snapshots.
- Terminal transitions and exception/rework paths must be explicitly tested before production.
