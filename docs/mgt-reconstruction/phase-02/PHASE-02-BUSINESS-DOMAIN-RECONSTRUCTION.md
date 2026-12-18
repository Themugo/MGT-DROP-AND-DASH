# MGT DROP & DASH LAUNDRY — Phase 2 Business-Domain Reconstruction

**Status:** Domain baseline and source-level technical design in progress — dual-segment cleaning, both laundry fulfilment modes and administrator-controlled rollout approved; commercial and operating decisions remain pending
**Date:** 2026-12-12
**Scope:** Service catalogue, pricing rules, booking rules, laundry and cleaning lifecycles, collection and delivery operations.
**Implementation boundary:** A source-level PostgreSQL migration draft and a non-persistent React design preview now exist. The migration has NOT been applied to a live database; no authenticated backend/API or real service workflows are connected. No live database connection, production integration or Phase 1 acceptance is claimed.

## 1. Governing principles

**Owner decisions recorded 2026-12-12:** MGT will build for both residential and office/commercial cleaning, and support both laundry collection/delivery and physical branch drop-off. The complete planned service capability set and both laundry fulfilment modes should be built now, while public rollout is controlled through administrator configuration without requiring code changes. This does not approve specific prices, tax treatment, operating zones, service-level promises, staffing model or specialist capabilities.

1. MGT is an independent, local-first laundry and cleaning operations platform. It must not depend on Topline Flooring code, data, credentials, database, Supabase project, deployment or business rules.
2. Treat laundry processing and cleaning jobs as distinct operational domains. They may share customers, service catalogue, pricing, bookings, financial records, staff identity, communications and fulfilment coordination.
3. A customer booking is not the same thing as a service order, operational job, payment, invoice, pickup task or delivery task. Keep their lifecycles separate and link them through stable business references.
4. Price estimates must be distinguishable from confirmed charges. Never silently charge for a changed weight, quantity, scope or add-on.
5. Preserve a complete audit trail for customer approvals, price changes, item condition, custody handoffs, staff actions, quality checks, exceptions and refunds.
6. Service definitions, price rules, minimums, increments, add-ons, availability, cancellation windows and operational policies must be configurable and versioned rather than hard-coded into screens.
7. Currency display defaults to KES in the existing MGT utility. Actual price amounts, taxes and fees remain unapproved until the owner supplies a price list and tax policy.
8. Do not promise a service until its operational capability, equipment, staff skills, supplies and service area are enabled.
9. Build planned service capabilities and workflows in advance; use governed administrator configuration for staged public rollout, not code edits or ad hoc feature hiding.

## 2. Proposed service catalogue

The catalogue is the complete planned capability structure, not a claim that every service must be publicly offered on day one. Build the service definitions and their required operational workflows now; keep each category/service/variant configurable for internal readiness, public visibility and bookability. Each service should carry: category, code, customer-facing name, description, fulfilment mode, price unit, minimum charge/quantity where applicable, turnaround estimate, available locations/zones, required capabilities, add-ons, active dates and availability status.

### 2.1 Laundry services

| Proposed service | Price basis | Intake and processing controls | Launch status |
|---|---|---|---|
| Wash & fold | Weight (kg), with configurable minimum and increments | Weigh at intake; count bags/items where useful; sort by colour/fabric/care; wash, dry, fold, inspect and pack | Candidate core service |
| Wash & iron | Weight or defined garment groups; select one basis per price rule | Record care instructions; wash/dry; iron; inspect; pack | Candidate core service |
| Iron only | Per garment/item, with garment-specific rates | Count and identify each item; record condition and special instructions; press and inspect | Candidate core service |
| Dry cleaning | Per garment/item and garment class | Accept only supported fabrics/items; tag each item; record condition; route to approved specialist process | Optional; capability and supplier approval required |
| Duvets, blankets and bulky bedding | Per piece, with size/type variants | Record item type, size, condition and care label; apply bulky-item capacity rules | Optional; confirm equipment and capacity |
| Stain or specialist treatment | Per item or approved add-on | Record stain location/type and treatment request; disclose limitations; obtain approval where risk or surcharge applies | Add-on; treatment capability required |
| Delicate/hand-wash care | Per item or weight by approved class | Separate handling, care instructions, explicit customer acknowledgement and specialist QC | Optional; capability required |

Do not introduce footwear, leather, curtains, rugs or other specialist work into the active catalogue until MGT confirms capability, equipment, risk handling and pricing.

### 2.2 Cleaning services

**Owner-approved launch scope (2026-12-12):** MGT will launch with both residential and office/commercial cleaning. This is a deliberate demand-led market-entry decision, not a commitment to activate every specialist service. Residential and commercial offers must be separately scoped, priced and scheduled where their requirements differ. Actual package definitions, staffing, equipment, service zones and operating capacity remain to be confirmed.

| Proposed service | Price basis | Scope and execution controls | Launch status |
|---|---|---|---|
| Residential standard cleaning | Fixed package, room count, area or quoted scope | Property type, rooms/areas, inclusions/exclusions, access notes, checklist and team assignment | Approved launch segment; package details pending |
| Residential deep cleaning | Area/room package or site quotation | Detailed scope, condition assessment, time estimate, specialist supplies and supervisor QA | Approved launch segment; exact package and capability pending |
| Move-in / move-out cleaning | Property/area package or quotation | Empty/occupied status, property condition, fixtures, exclusions, before/after evidence and customer sign-off | Optional package |
| Office / commercial cleaning | Site quotation, area, visit package or recurring contract | Site survey, operating hours, access/security requirements, checklist, team and recurring schedule | Approved launch segment; exact offer and capacity pending |
| Post-construction / handover cleaning | Site assessment and quotation | Debris/surface risk assessment, PPE/equipment capability, exclusions, staged QA and completion evidence | Optional; specialist capability required |
| Upholstery / carpet / mattress cleaning | Per seat/item/area or quotation | Material identification, condition, stain notes, method suitability and drying expectations | Optional; equipment required |

Cleaning service variants should define explicit inclusions, exclusions, customer-preparation instructions, access requirements, consumables and what constitutes completion. Do not market a package with ambiguous scope.

### 2.3 Catalogue rules

**Owner-approved rollout decision (2026-12-12):** MGT must build both laundry and cleaning capabilities fully, including residential and office/commercial cleaning, and both laundry collection/delivery and branch drop-off modes, rather than postponing entire service lines or fulfilment modes until a later development cycle. Public launch is staged through the administrator configuration area. An authorised administrator should be able to activate a service/category tab and make the configured offer available on the public site without a code change or redeployment. The same configuration must be enforced by the backend/API and booking/quote workflows—not merely by hiding the public tab.

Use separate, explicit controls for:

- **Build/readiness state:** planned, implemented, internally tested, operationally ready.
- **Public visibility:** hidden or visible in the public catalogue/navigation.
- **Bookability:** unavailable, quote-request only, or accepting bookings, as appropriate to the service.
- **Operational scope:** enabled branches/zones, schedules, capacity, staff skills, equipment, supplies and any specialist approvals. For laundry, collection/delivery and branch drop-off are distinct fulfilment modes with independent availability and capacity.

A service or fulfilment mode may be implemented and tested while remaining hidden and unavailable to customers. Collection/delivery and branch drop-off must be independently configurable by service, branch and zone so MGT can open one mode or location without exposing every other mode or location. Public activation must be blocked until required readiness checks pass, including an approved service description and scope, applicable price/quote policy, service area, operating capacity, staffing/capability and customer disclosures. The admin interface should explain unmet prerequisites rather than silently activating an incomplete service. Require a suitably authorised role, confirmation for publish/pause actions, effective date/time where needed, immutable audit history and a safe emergency pause. Support preview before publication. Pausing or withdrawing a service stops new public demand but must not erase, strand or corrupt existing bookings, jobs, payments or historical catalogue/price snapshots. Reactivation should be possible through configuration after readiness is restored.

The configuration must be data-driven and versioned. Do not require source-code edits, feature-flag redeployment or a developer intervention for ordinary service rollout. Code changes remain appropriate for genuinely new product functionality, not for switching an already-built service on or off.

- Categories group services; they are not themselves bookable unless explicitly configured as a package.
- Each service can have multiple variants (for example, garment type, room count, property size or cleaning frequency).
- Add-ons are separate priced components with eligibility rules. Examples: express turnaround, specialist stain treatment, fragrance preference, extra room, inside-oven cleaning or additional labour. These examples remain inactive until owner approval.
- Services may be unavailable by branch, zone, day, equipment capacity, staff skill or temporary suspension. These constraints feed the readiness and bookability gates; public visibility alone never overrides them.
- Retire a service by ending its availability; do not delete historical service or price references from completed work.

### 2.4 Administrator rollout and publication lifecycle

Recommended service publication lifecycle:

1. **Prepared:** service definition, variants and workflow configuration exist; customers cannot see or book it.
2. **Internal testing:** authorised staff can exercise the workflow in a non-public/internal mode; no public booking is accepted.
3. **Readiness review:** operational, commercial, compliance and service-area prerequisites are checked and recorded.
4. **Scheduled / approved:** an authorised administrator approves publication, optionally with an effective date/time.
5. **Public active:** the public catalogue/tab is visible and only the explicitly permitted customer actions (enquiry, quote request or booking) are enabled.
6. **Paused:** new public demand is blocked; existing work remains accessible and can be completed, cancelled or otherwise resolved under policy.
7. **Retired:** no new demand is accepted; historical records and the exact service/price versions used remain preserved.

The admin console must provide a clear status per category and service, preview of the public presentation, readiness checklist, activation/pause controls, who/when audit history and a reason for material changes. Category tabs should appear publicly only when at least one eligible service beneath them is public. A category-level switch must not accidentally expose child services that remain disabled. Every backend operation that creates a quote or booking must re-check current eligibility and applicable scope at the time of the request, including direct API calls and stale public links.

## 3. Pricing model

### 3.1 Supported price bases

| Price basis | Appropriate use | Required calculation inputs |
|---|---|---|
| Per kilogram | Wash/fold and other weight-based laundry | Measured net weight, rate, minimum billable weight, billing increment and rounding rule |
| Per item / garment | Ironing, dry cleaning, bedding and specialist pieces | Item type/class, quantity and applicable variant rate |
| Fixed package | Defined laundry bundles or cleaning packages | Package version, included quantity/scope, limits and add-on eligibility |
| Per room / area | Residential or commercial cleaning | Room types/count or measured area, rate band and inclusions |
| Hourly / team-hour | Approved labour-based cleaning | Staff/team count, billable duration, minimum duration, overtime rule and approval |
| Site quotation | Complex cleaning or non-standard work | Assessment, task scope, estimated labour, materials, equipment, travel and quote validity |
| Hybrid | Packages with measurable overages or approved add-ons | Base package plus explicitly disclosed additional units and selected options |

### 3.2 Pricing controls

Every price rule must include:

- A stable service and variant reference.
- Currency (MGT display default: KES).
- Unit and unit rate.
- Minimum billable amount or quantity, where applicable.
- Quantity increment and rounding method.
- Effective-from and optional effective-to dates.
- Tax treatment as a configurable policy, not an assumed rate.
- Included work, exclusions and surcharge definitions.
- Branch/zone/customer-segment applicability, if used.
- Approval authority and change history.

### 3.3 Estimate-to-final-price reconciliation

1. At booking, provide an estimate using declared quantity, customer selections and known scope.
2. At physical intake or site assessment, record actual weight, count, dimensions or scope.
3. Recalculate against the applicable price-book version.
4. Show the customer the estimate, measured values, revised total and reason for any difference.
5. Obtain explicit customer approval before proceeding when the final amount exceeds the previously approved amount or introduces a new charge.
6. If the customer declines, follow a documented return, reduced-scope or cancellation path; do not proceed with unapproved chargeable work.
7. Preserve the original estimate and all revisions. Never overwrite the historic quote.

### 3.4 Discounts, fees, deposits and taxes

The domain must support configurable discounts, coupons, delivery/collection fees, express fees, deposits, cancellation/no-show fees and taxes. Their actual values and whether they apply are owner decisions. A fee must have a clear trigger, calculation, disclosure and approval rule. Tax handling must be confirmed by the business/accounting owner before activation.

No actual MGT price amounts are approved by this document.

## 4. Booking and reservation rules

### 4.1 Booking lifecycle

`draft → requested → (assessment/quote required where applicable) → quote issued → awaiting customer approval → confirmed → in service → fulfilled → closed`

Exceptional states: `declined`, `expired`, `cancelled`, `reschedule requested`, `on hold`, `partially fulfilled` and `exception review`. A booking may contain multiple service lines, but each operational service job keeps its own lifecycle.

### 4.2 Booking validation

Before confirming a booking, validate:

- Customer identity and a usable contact channel.
- Service address or branch drop-off selection.
- Service and variant are active and offered in the selected zone/branch.
- Required date/time slot is available and capacity is not exceeded.
- Required equipment, staff skills and estimated duration are available.
- Scope/quantity information required for a reliable estimate is supplied.
- Customer has seen inclusions, exclusions, estimated price, turnaround expectation and relevant terms.
- Required deposit/prepayment policy, if one is configured, is satisfied.

Do not equate a submitted booking request with an accepted/confirmed booking.

### 4.3 Scheduling and capacity

- Use configurable time windows, not arbitrary promises of exact arrival times unless dispatch explicitly supports them.
- Model capacity by branch, service type, team/equipment, time window and workload.
- Prevent double-booking of the same resource or team.
- Permit staff-authorized rescheduling with reason, customer notification and audit history.
- Maintain lead-time, cutoff, blackout-day and operating-hour rules as configuration.
- A recurring cleaning arrangement should create distinct visit occurrences under a recurring agreement; each visit is separately scheduled and completed.

### 4.4 Customer changes and cancellation

- Customer and staff changes create a new booking revision or event; preserve the prior agreed details.
- Cancellation/reschedule deadlines and any fees are configurable and disclosed before confirmation.
- Once items are in processing or a cleaning team has started work, cancellation requires an exception policy and may have a different charge basis.
- Record cancellation actor, timestamp, reason, operational stage and financial consequence.
- Expire unapproved quotes after a configurable validity period.

### 4.5 Laundry-specific booking disclosures

- Weight-based booking totals are estimates until intake weighing is complete.
- Customer-selected turnaround begins only when the order is accepted and required information/payment conditions are satisfied, according to configured policy.
- Delicate items, pre-existing damage, missing care labels and requested stain treatments must be disclosed and recorded.
- Item substitution, extra items and service changes require a revised quote and approval.

### 4.6 Cleaning-specific booking disclosures

- A remote estimate may be provisional where site condition or scope cannot be reliably assessed.
- Define rooms, surfaces, tasks, exclusions, access, utilities, customer-supplied materials and expected duration before confirmation.
- Site inspection or photographic assessment may be required for complex work; obtain consent and restrict evidence to the job purpose.
- Additional work discovered on site requires a change request, revised quote and customer approval before it is performed.

## 5. Laundry operational workflow

Laundry has its own job lifecycle and item/batch-level traceability.

1. **Booking accepted:** booking and requested service lines are confirmed.
2. **Collection/drop-off:** create a pickup task or branch handover record.
3. **Intake registration:** assign unique order/item/bag identifiers; count pieces where required; record customer instructions.
4. **Condition inspection:** record pre-existing damage, stains, missing buttons, colour-transfer risks, care-label issues and customer acknowledgements. Attach evidence only with appropriate notice/consent.
5. **Weigh and reconcile:** record calibrated scale, gross/tare/net values, timestamp and operator; calculate final billable quantity.
6. **Price approval:** request approval for any revised amount or extra service before chargeable processing.
7. **Sorting:** group by colour, fabric, care requirement, contamination risk and compatible process. Do not combine incompatible items merely for throughput.
8. **Processing:** record wash/treatment batch, assigned equipment/operator, start/end times and exceptions.
9. **Drying:** record method/stage and exceptions; respect garment care instructions.
10. **Finishing:** iron/press/fold according to service line.
11. **Quality inspection:** verify item count, cleanliness, finish, damage/exception notes and service-specific quality criteria.
12. **Rework:** route failed checks to a tracked rework task with reason and approval where required.
13. **Pack and stage:** package by customer/order and record package/bag identifiers.
14. **Ready for return:** notify customer only when the order is genuinely ready and all required checks are complete.
15. **Handover/delivery:** use the fulfilment workflow and record proof of handover.
16. **Close:** reconcile final invoice/payment/refund/complaint state separately from operational completion.

Recommended laundry job statuses: `awaiting_intake`, `intake_in_progress`, `awaiting_customer_approval`, `accepted_for_processing`, `sorting`, `washing_or_treatment`, `drying`, `finishing`, `quality_check`, `rework`, `packing`, `ready_for_return`, `out_for_delivery`, `handed_over`, `completed`, `exception`, `cancelled`.

Item-level condition and processing events must not be collapsed into one editable free-text status field. A job may have multiple batches or service lines progressing at different rates.

## 6. Cleaning operational workflow

1. **Request and scope capture:** record property/site type, address, rooms/areas, requested tasks, occupancy/access, constraints and preferred schedule.
2. **Assessment:** use remote assessment or site visit where needed; record assumptions and exclusions.
3. **Quote:** price by configured package, area, room, labour or quotation; define included tasks, supplies, duration and team size.
4. **Customer approval:** preserve approved scope, price, slot and terms.
5. **Scheduling and assignment:** allocate a qualified team, supervisor, equipment and supplies; validate travel and time capacity.
6. **Pre-arrival:** confirm appointment, access instructions and customer preparation.
7. **Arrival/check-in:** record arrival and any scope/site discrepancy.
8. **Start-of-job inspection:** record pre-existing condition and permitted before-evidence.
9. **Execution:** complete versioned checklist tasks; record task owner, timestamps, exceptions, consumables and notes.
10. **Change control:** pause affected work if extra work or unsafe/unavailable conditions arise; obtain approval for revised scope/price.
11. **Supervisor QA:** inspect required tasks and evidence; fail items into rework where necessary.
12. **Customer review:** capture completion acknowledgement or a structured dispute/exception.
13. **Rework/complaint:** create a linked follow-up task with owner, reason, due date and resolution.
14. **Close:** mark operational job complete only after required QA/customer acceptance policy is met; settle finance separately.

Recommended cleaning job statuses: `assessment_required`, `awaiting_quote`, `awaiting_customer_approval`, `scheduled`, `team_assigned`, `en_route`, `arrived`, `in_progress`, `paused_for_approval`, `supervisor_review`, `customer_review`, `rework_required`, `completed`, `exception`, `cancelled`.

A checklist is versioned by service type and package. Completion evidence should be task-specific and access-controlled. Do not require photographs of private spaces unless genuinely necessary and explicitly covered by consent and policy.

## 7. Collection and delivery operations

Collection and delivery are fulfilment legs linked to a booking/order, not states that replace laundry or cleaning job status.

### 7.1 Fulfilment leg types

- Laundry pickup from customer to branch/processing location.
- Customer drop-off at branch (recorded handover, not a driver route).
- Laundry return from branch to customer.
- Cleaning team travel to and from the service site.
- Transfer between MGT branches or approved processing partners, if introduced later.

### 7.2 Scheduling and dispatch

Each leg should record: type, origin/destination, service zone, requested slot, promised window, assigned driver/team, vehicle/resource if relevant, sequence/route reference, dispatch state, customer instructions and exception reason. Capacity and coverage must be checked before confirmation.

### 7.3 Proof and custody

At pickup and delivery record the responsible person, timestamp, handover result, package/item identifiers, recipient identity check and proof type. Acceptable proof methods may include OTP, recipient signature or staff-confirmed handover; choose and configure the actual method. Photos and precise location capture are optional controls requiring a defined purpose, customer notice, access limits and retention policy—not default requirements.

### 7.4 Exceptions

Support `customer_unavailable`, `wrong_address`, `access_blocked`, `vehicle_or_staff_issue`, `package_discrepancy`, `damaged_package`, `weather_or_road_delay`, `customer_reschedule` and `other_review_required`. Each exception needs owner, timestamp, customer communication, next action and resolution. Failed delivery must not silently mark an order delivered.

### 7.5 Fulfilment statuses

For a pickup leg: `requested`, `scheduled`, `assigned`, `dispatched`, `arrived`, `collected`, `failed_attempt`, `rescheduled`, `returned_to_branch`, `cancelled`.

For a return-delivery leg: `requested`, `scheduled`, `assigned`, `dispatched`, `arrived`, `delivered`, `failed_attempt`, `rescheduled`, `returned_to_branch`, `cancelled`.

## 8. Shared business capabilities and domain boundaries

The logical model should have a shared core with typed operational subdomains:

- Customer and contact preferences.
- Service addresses and service locations.
- Branches, service zones and coverage rules.
- Service catalogue, variants, add-ons and versioned price books.
- Quotes and quote revisions.
- Booking and booking revisions.
- One canonical service-order/commercial reference coordinating one or more typed service jobs.
- Laundry jobs, item records, batches and processing events.
- Cleaning jobs, scopes, checklists, assignments and evidence.
- Fulfilment legs, assignments and handover proofs.
- Payments, refunds, invoices and accounting/ledger references.
- Staff identity, skills, teams, permissions and approvals.
- Notifications, customer consent, complaints, rework and audit events.

Do not create unrelated parallel booking/order/payment/invoice aggregates. Keep booking, payment/refund, invoice/accounting, pickup/delivery, laundry processing and cleaning execution as separate state machines linked by explicit references. Notifications are event-driven communication, never the source of truth.

This remains the conceptual domain map. A proposed physical schema is now drafted in `database/migrations/0002_service_business_domain.sql` and documented in `PHASE-02-TECHNICAL-DOMAIN-AND-DATABASE-DESIGN.md`. It has not been applied or tested against PostgreSQL. API contracts, authentication, row/customer isolation and production permissions remain unimplemented and require further review.

## 9. Cross-cutting controls

- **Money:** use exact decimal arithmetic; never binary floating-point for stored monetary values. Preserve quote and price-book versions.
- **Time:** store event timestamps consistently; apply branch/service-zone timezone rules to customer-facing slots.
- **Identity:** distinguish customer, staff member, driver, cleaner, supervisor and approver permissions. Do not assume one account equals one role.
- **Audit:** record actor, action, entity reference, timestamp, reason and before/after values for sensitive changes.
- **Privacy:** collect only operationally necessary customer and job data; define access and retention for photos, addresses and proof records.
- **Concurrency:** prevent slot overbooking, duplicate handover, duplicate charges and double completion.
- **Idempotency:** protect external callbacks and operational retry paths if integrations are added later.
- **Availability:** do not sell services outside enabled service zones, branch hours, staff/equipment capacity or approved capabilities.
- **Customer communication:** send confirmations and changes only after the underlying business transaction commits.

## 10. Phase 2 deliverables and exit criteria

Phase 2 business-domain design is ready for technical modelling when:

1. Service categories and launch-enabled services are approved.
2. Each service has a unit, scope, operational capability and price basis.
3. Price list and estimate-to-final adjustment policy are approved.
4. Booking, cancellation, rescheduling, deposits and quote-expiry policies are approved.
5. Laundry intake, custody, processing, QC, rework and return flows are approved.
6. Cleaning assessment, scope, checklist, team assignment, QA and rework flows are approved.
7. Pickup/delivery zones, slots, proof, capacity and exception rules are approved.
8. Shared versus service-specific domain boundaries are approved.
9. State transitions, roles/approval points and audit events are reviewed.
10. The conceptual model is approved before physical schema/API implementation.

## 11. Explicitly not completed in this execution pass

- The proposed business-domain migration file exists but has not been applied; no live PostgreSQL schema change was made.
- No authenticated backend/API or customer/staff authorization layer has been implemented.
- No end-to-end production booking, laundry, cleaning, payment, fulfilment or notification workflows are connected.
- The React interface is a design preview only; activation controls are disabled and do not persist changes.
- No production deployment or third-party integration.
- No real price amounts, tax rate, delivery fee, deposit, cancellation fee or discount approved.
- No claim that optional specialist services are operationally available.
- No Phase 1 acceptance; its outstanding runtime gates remain deferred and blocked.
