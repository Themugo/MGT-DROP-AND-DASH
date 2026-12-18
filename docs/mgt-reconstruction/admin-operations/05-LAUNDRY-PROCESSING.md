# Laundry Processing

The processing board reads `laundry_jobs` and recorded `laundry_items`, including measured weight, intake notes, care instructions, item quantity, condition and handling notes.

The existing status API is retained but now enforces explicit transitions using `server/lib/operations.mjs`. The UI exposes the database-supported stages, including intake, inspection, approval, sorting, wash/treatment/dry/finish, quality check, rework, packaging, ready, released, closed and hold.

Structured quality inspection decisions now create canonical `quality_inspections` records and move laundry jobs to packaging, rework or hold. A `quality_check` stage alone is not proof that an inspection has passed. Batch/machine management remains outstanding.
