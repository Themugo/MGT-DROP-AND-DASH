# MGT Phase 2 — Business Decisions and Approval Register

**Status:** Mixed — owner decisions P2-006, P2-023, P2-024 and P2-025 approved; technical schema and UI preview drafted; remaining commercial/operating decisions outstanding.

| ID | Decision area | Proposed baseline | Status / owner input required |
|---|---|---|---|
| P2-001 | Project boundary | MGT remains independent and local-first; no Topline dependencies | Fixed constraint |
| P2-002 | Currency | KES display default; no rates set | Confirm business accounting/tax policy |
| P2-003 | Service families | Laundry and cleaning share customer/booking/finance/fulfilment core, but retain separate operational lifecycles | Approve |
| P2-004 | Laundry launch set | Wash & fold, wash & iron, iron only as candidate core services | Confirm actual launch services |
| P2-005 | Specialist laundry | Dry cleaning, delicate care, stain treatment, bulky bedding optional pending capability | Enable only after confirmation |
| P2-006 | Cleaning launch set | Launch with both residential and office/commercial cleaning; pursue demand across both customer segments | **Owner approved — 2026-12-12**; detailed service capability and package scope still require confirmation |
| P2-007 | Specialist cleaning | Move-in/out, post-construction, upholstery/carpet optional | Enable only after capability confirmation |
| P2-008 | Pricing | Support weight, item, package, room/area, hourly/team-hour, quotation and hybrid rules | Approve supported models per service |
| P2-009 | Price amounts | No amounts invented or approved | Owner to provide actual price list |
| P2-010 | Laundry weight | Final charge based on recorded intake measurement; customer approval before proceeding if charge increases | Approve minimum, increment, rounding and decline path |
| P2-011 | Quote expiry | Configurable validity period | Set duration |
| P2-012 | Deposits/prepayment | Configurable per service/customer/booking | Decide whether required and when |
| P2-013 | Cancellation/reschedule | Configurable windows and disclosed fees; preserve reason/history | Set windows and fee rules |
| P2-014 | Booking confirmation | Request is not confirmed until capacity, serviceability and required approvals pass | Approve |
| P2-015 | Scheduling | Configurable time windows with capacity by branch/team/equipment | Define operating hours, slots and capacity |
| P2-016 | Collection/delivery | Separate pickup and return legs with explicit handover proof | Choose OTP/signature/staff handover proof |
| P2-017 | Cleaning assessment | Remote estimate or site assessment depending on scope uncertainty | Define when site visit is mandatory |
| P2-018 | Cleaning scope changes | Pause affected extra work until revised scope/price approved | Approve |
| P2-019 | Evidence capture | Task-specific and consent-aware; photos/location not mandatory by default | Define acceptable evidence and retention |
| P2-020 | Shared order model | One canonical commercial/service-order reference with typed laundry/cleaning jobs | Approve conceptual model before schema |
| P2-021 | Finance lifecycle | Payment, refund, invoice and accounting states separate from operational completion | Approve accounting workflow |
| P2-022 | Phase 1 dependency | Phase 1 remains blocked; Phase 2 domain design can proceed, but live DB implementation/production acceptance remain deferred | Explicit user-directed sequencing exception |
| P2-023 | Launch service segments | Build residential and office/commercial cleaning capabilities; expose both customer segments at launch when operational readiness gates pass | **Owner approved — 2026-12-12** |
| P2-024 | Service rollout control | Build service families and variants as complete capabilities now; authorised administrators activate/deactivate public catalogue tabs and bookability through configuration, without code changes | **Owner approved — 2026-12-12**; detailed permissions and readiness rules to be modelled |
| P2-025 | Laundry fulfilment modes | Build both collection/delivery and physical branch drop-off end to end; enable each mode by administrator configuration according to branch, zone and capacity readiness | **Owner approved — 2026-12-12**; branch locations, coverage and handover proof remain to be defined |
| P2-026 | Technical domain model | Draft a single canonical service-order model with separate laundry/cleaning jobs, independent booking/fulfilment/payment states and versioned commercial records | Source-level schema draft created; final review and live PostgreSQL verification pending |
| P2-027 | Service rollout enforcement | Enforce publication readiness and public booking eligibility in database rules, with append-only publication history | Source-level migration draft created; no live application or API verification yet |
| P2-028 | Admin/public experience | Create responsive administrator rollout preview and public visibility preview | UI preview created; no authentication, API connection or persistent activation actions yet |

## Owner questions to close before final operational configuration

2. **Laundry operating model:** Both collection/delivery and physical branch drop-off are approved as capabilities. Which branches, zones and opening hours will be available at initial public activation?
3. **Pricing source:** Does MGT already have a price list, or should the next step build a proposed KES price schedule for approval?
4. **Service coverage:** Which town/areas and service zones should be supported at launch?
5. **Turnaround promise:** What standard and express turnaround windows can operations reliably meet?
6. **Payment policy:** Pay on booking, deposit then balance, pay on completion, or configurable by service?
7. **Customer approval channel:** Which channels are intended for quotes and change approvals (in-app, SMS, WhatsApp, or staff-assisted)?
8. **Cleaning delivery model:** MGT-employed teams only, or approved contractors/partners as well?

## Owner-approved rollout architecture

MGT must be built with the complete planned laundry, residential cleaning and office/commercial cleaning capability set, including the operational workflows required by each service. Public rollout must be controlled by administrator configuration rather than future code deployments. A service/category can be prepared, internally tested and kept hidden/unavailable until an authorised administrator activates it. Activation must govern public navigation/tab visibility, catalogue visibility, quote requests, booking creation and server-side/API eligibility together; hiding a tab alone is not a security or availability control.

The configuration model must distinguish at least: (1) capability implemented and internally verified; (2) operational readiness (staff skills, equipment, supplies, service zones, capacity and approved procedures); (3) public visibility; and (4) bookability. Administrators must not be able to publish a service whose required readiness gates are incomplete. Changes require role-based permission, confirmation, effective time where applicable, audit history and a safe pause/withdraw path. Previously accepted orders and historical records must remain readable and operationally coherent if a service is later paused or withdrawn. Emergency deactivation must stop new demand without deleting existing work. The proposed migration and UI preview now encode part of this requirement at source level. They are not yet a connected, authenticated operational implementation; PostgreSQL execution and API enforcement tests remain pending.

Do not hard-code answers to unanswered questions. Keep the corresponding rules configurable until approved. The owner-approved dual-segment launch decision does not imply that every specialist cleaning service is enabled; capability, staffing, equipment, service zones and package scope must still be confirmed.
