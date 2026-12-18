# Outstanding Issues Register

## Critical acceptance blockers
1. Docker is unavailable; PostgreSQL client/server is unavailable; ports 55432 and 5432 are not listening.
2. `node_modules` is absent. npm installation fails with `EAI_AGAIN` resolving `registry.npmjs.org`.
3. Strict TypeScript and Vite production build cannot be completed without React/Vite dependencies.
4. No API integration, PostgreSQL migration/catalog, backup/restore or browser E2E test was possible.

## Functional follow-up gaps
- Laundry batch/machine management and structured laundry checklist templates; inspection outcome and notes are recorded.
- Recurring multi-occurrence cleaning orchestration and historical cleaning jobs that lack an occurrence; new confirmed cleaning bookings receive a scheduled occurrence and active checklist templates can be completed.
- Proof-of-collection/delivery evidence capture; no GPS tracking.
- Staff onboarding/editing, role grants, shift calendar and availability management.
- Formal post-completion complaint/rework reopening workflow for cleaning jobs.
- Staff-side booking cancellation/rescheduling controls.
- Branch selector in report UI; current backend supports a `branch_id` filter.
- Dedicated operational filters for service family, assigned staff and team beyond booking search/status and report dates.
- PDF/print report workflow; CSV export is implemented.
- Provider refund execution and live payment provider integrations remain unavailable.

Do not close these items by simulating records or claiming provider/browser success.
