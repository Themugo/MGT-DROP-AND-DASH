# 20 — Blockers and open items register

| # | Item | Impact | Needed from |
|---|---|---|---|
| B1 | Migrations 0007 and 0008 are not applied to the persistent database | The live site cannot run this build until both are applied (old API sees no rows under 0007 RLS; the new API needs 0008 columns) | Jimmy: approve, after a backup |
| B2 | No approved logo file or print mock-up was found (the Windows folder `C:\Users\hp\Desktop\MGT DASH AND DROP` was empty) | The in-app "M." lockup is used | Jimmy: supply the approved logo |
| B3 | No verified phone, email, WhatsApp, address or social accounts | Contact page lists branches from the database only; no social links | Jimmy: approved contact details |
| B4 | Privacy Policy and Terms of Service text not approved | Pages say the text is being finalised | Jimmy / legal |
| B5 | Public domain not decided | Canonical URLs use the current origin; robots.txt has no Sitemap line | Set `MGT_PUBLIC_SITE_URL` and `VITE_PUBLIC_SITE_URL` |
| B6 | Real services, rates, zones, branches and content are not configured | All test data is synthetic; the real catalogue must be entered by an administrator | MGT operations |
| B7 | Production hosting not configured | Must serve `index.html` for client routes (SPA fallback) and proxy `/sitemap.xml` and `/api` | Deployment |
| B8 | Screen-reader pass and automated axe audit not done | Manual and keyboard checks only | Follow-up |
| B9 | `verify:phase4` and `verify:phase5` each fail one history check | Pre-existing; the original commits are missing from the pack | None (documented) |
| B10 | Real business imagery not provided | Original SVG illustrations used; admin can set per-service images | Jimmy: photos |

## Known design findings carried over
Readiness recalculation order trap, job vs order status split, and branch legs needing a driver (see the 2026-12-18 runtime report). The seed works around the readiness order by verifying the implementation before passing checks.
