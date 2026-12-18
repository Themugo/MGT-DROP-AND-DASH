# MGT Phase 2 — Domain Relationship Diagram

**Status:** Proposed model; reflects the current source migration draft, not a live database inspection.

```mermaid
erDiagram
  CUSTOMERS ||--o{ CUSTOMER_ADDRESSES : has
  CUSTOMERS ||--o{ QUOTES : requests
  CUSTOMERS ||--o{ BOOKINGS : makes
  CUSTOMERS ||--o{ SERVICE_ORDERS : owns
  SERVICE_CATEGORIES ||--o{ SERVICES : groups
  SERVICES ||--o{ SERVICE_VARIANTS : offers
  SERVICES ||--o{ PRICE_RULES : priced_by
  PRICE_BOOKS ||--o{ PRICE_RULES : contains
  SERVICES ||--o{ SERVICE_READINESS_CHECKS : gated_by
  SERVICES ||--o{ BRANCH_SERVICE_AVAILABILITY : enabled_at
  SERVICES ||--o{ SERVICE_ZONE_AVAILABILITY : covered_in
  SERVICES ||--o{ BOOKINGS : selected_for
  QUOTES ||--o{ QUOTE_REVISIONS : versions
  QUOTES ||--o{ QUOTE_APPROVALS : approved_by
  BOOKINGS ||--o| SERVICE_ORDERS : converts_to
  SERVICE_ORDERS ||--o| LAUNDRY_JOBS : typed_as
  SERVICE_ORDERS ||--o| CLEANING_JOBS : typed_as
  LAUNDRY_JOBS ||--o{ LAUNDRY_ITEMS : contains
  LAUNDRY_ITEMS }o--o{ LAUNDRY_BATCHES : processed_in
  CLEANING_JOBS ||--o{ CLEANING_OCCURRENCES : schedules
  CLEANING_CHECKLIST_TEMPLATES ||--o{ CLEANING_CHECKLIST_ITEMS : defines
  CLEANING_OCCURRENCES ||--o{ CLEANING_CHECKLIST_RESPONSES : records
  SERVICE_ORDERS ||--o{ FULFILMENT_LEGS : moves_through
  SERVICE_ORDERS ||--o{ SERVICE_ASSIGNMENTS : staffed_by
  SERVICE_ORDERS ||--o{ INVOICES : billed_by
  SERVICE_ORDERS ||--o{ PAYMENTS : paid_by
  PAYMENTS ||--o{ REFUNDS : reversed_by
  SERVICE_ORDERS ||--o{ QUALITY_INSPECTIONS : inspected_by
  SERVICE_ORDERS ||--o{ COMPLAINTS : may_receive
  COMPLAINTS ||--o{ REWORK_TASKS : may_create
  STAFF_PROFILES ||--o{ STAFF_USER_ROLES : assigned
  STAFF_ROLES ||--o{ STAFF_USER_ROLES : grants
  STAFF_ROLES ||--o{ STAFF_ROLE_PERMISSIONS : contains
  STAFF_PERMISSIONS ||--o{ STAFF_ROLE_PERMISSIONS : maps
  TEAMS ||--o{ TEAM_MEMBERS : includes
  STAFF_PROFILES ||--o{ TEAM_MEMBERS : joins
```

## Relationship invariants

- A booking converts to at most one canonical service order.
- Each service order is typed as laundry or cleaning and receives its matching operational job.
- Collection, delivery, branch handover and onsite movement are separate fulfilment legs.
- A quote can have multiple immutable revisions and approvals refer to a specific revision.
- Payment, refund, invoice, service completion and fulfilment completion are independent states.
- Branch/zone availability is separate from global service publication.
- Staff roles can be scoped to a branch; enforcement belongs in the authenticated API.
- Audit and publication events are append-only.
