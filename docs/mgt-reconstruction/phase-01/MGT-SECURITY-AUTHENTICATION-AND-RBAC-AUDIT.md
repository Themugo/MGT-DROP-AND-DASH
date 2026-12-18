# MGT Security, Authentication and RBAC Audit

| Control | Status |
|---|---|
| Independent project root/package | Implemented; isolation checks PASS |
| Loopback database binding | Configured; runtime not verified |
| `.env` ignored by Git | Configured |
| `.env.example` secrets | Placeholders only |
| Authentication/session/authorization/RBAC | Not implemented |
| RLS policies | None in source |
| API trust boundary | No business API exists |
| Audit events/file authorization/payment security | Not implemented |
| Dependency vulnerability audit | Blocked; dependencies not installed |

The initial isolation verifier passed 7/7; the expanded remediation verifier now passes 9/9 with a process-scoped Git safe-directory override. It is a static guard, not a full secret scanner; it scans selected active source/config files, not every possible repository file or dependency.

**Initial audit finding — remediated in source, live verification pending:** the original Compose used `POSTGRES_USER=mgt_app`, which made the configured application identity the PostgreSQL bootstrap superuser. Compose now provisions `mgt_bootstrap`, with separate restricted `mgt_migrator` and `mgt_app` roles. A non-destructive transition script is provided for the existing volume case.

Future role requirements (not implemented): super administrator, business administrator, operations manager, branch manager, laundry supervisor, cleaning supervisor, customer service, finance officer, cashier, driver/delivery personnel, laundry/cleaning staff and customer.

## Remediation execution update — 2026-12-12

The initial Compose superuser/application-role conflation is corrected in source configuration for a fresh database volume. The bootstrap role is distinct from `mgt_migrator` and `mgt_app`; the latter is created without superuser, role-creation or database-creation attributes. The migration runner refuses non-MGT host/database/port/role combinations and validates the connected server identity. Runtime role grants and effective privilege restrictions have not yet been confirmed against a live PostgreSQL server because PostgreSQL is unavailable here. Treat those controls as source-configured, not live-verified.
