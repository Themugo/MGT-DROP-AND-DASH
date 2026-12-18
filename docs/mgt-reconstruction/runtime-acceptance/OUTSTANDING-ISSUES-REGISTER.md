# Outstanding Issues Register

| ID | Severity | Issue | Status / next action |
|---|---|---|---|
| RT-01 | Blocker | Docker daemon/Compose/socket unavailable | Restore authorized Docker environment; inspect existing MGT containers/volume before any action. |
| RT-02 | Blocker | PostgreSQL 17 tools/server and listener `127.0.0.1:55432` unavailable | Establish actual MGT volume/database and identity; do not create a substitute dataset. |
| RT-03 | Blocker | No MGT `.env` or approved local credentials | Configure locally supplied secrets; never fabricate or commit them. |
| RT-04 | Blocker | npm registry DNS unavailable; dependencies absent | Restore registry/network and install reproducibly; resolve and commit lockfile only after controlled resolution. |
| RT-05 | Blocker | Production build fails from missing dependencies | Re-run build after RT-04; address genuine remaining diagnostics. |
| RT-06 | Blocker | API cannot load `pg`; no runtime server | Complete after RT-04 and RT-02. |
| RT-07 | Blocker | No database backup/restore/migration verification | Complete only after DB identity and backup validation. |
| RT-08 | High | API/security/integration tests not run | Execute against isolated restored DB with dedicated test identities. |
| RT-09 | High | Browser automation not installed/configured | Add approved browser harness only after dependency baseline is restored; run responsive/E2E suite. |
| RT-10 | High | Financial and customer record counts/totals unknown | Capture protected before/after snapshots and reconcile. |
| RT-11 | Known limitation | No verified RLS policies | Remains disclosed; do not claim database RLS. |
| RT-12 | Known limitation | Live payment adapters and provider refund execution unconfigured | Mock-only verification; live integrations require separate authorization. |
| RT-13 | Known limitation | External SMS/email/WhatsApp providers unconfigured | In-app only until provider setup and delivery tests. |
| RT-14 | Known limitation | Full staff shift calendar/time-overlap scheduling not implemented | Do not represent active assignment checks as calendar scheduling. |
| RT-15 | Known limitation | Dedicated full finance/assignment administration UI incomplete | Verify actual screens once browser runtime is available; do not claim complete. |

No production approval is granted by this report.
