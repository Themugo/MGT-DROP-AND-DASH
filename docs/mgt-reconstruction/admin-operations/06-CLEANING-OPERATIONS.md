# Cleaning Operations

The cleaning board reads canonical `cleaning_jobs` and existing `cleaning_occurrences`, exposing residential/commercial segment, property/site details, scope/access snapshots, area/room details and recorded occurrence schedule/status/completion notes.

The existing cleaning status API now enforces explicit transitions from assessment/quotation through scheduling, assignment, work, quality check, rework, completion and closure/hold. Booking confirmation creates the first scheduled cleaning occurrence using the approved capacity window.

The portal loads active cleaning checklist templates for an occurrence, persists checklist responses, and records quality decisions in `quality_inspections`. Required checklist items must be completed before a passed result. Recurring multi-occurrence schedule orchestration and historical jobs without occurrences remain follow-up items. Do not treat a status update alone as signed-off quality evidence.
