# MGT Baseline and Preservation Report

## Starting artifact
- `MGT-DROP-AND-DASH-PHASE-00-FOUNDATION-2026-12-12.zip`
- SHA-256: `c19a994f36cf4c333c4dc23238003c6c08deff33a425417d17667a8b7ea120e9`
- Isolated working directory: `/mnt/data/mgt-phase1-execution/MGT-DROP-AND-DASH`

## Git baseline
- Branch: `main`
- HEAD before audit reports: `ab896b292279e26f7cca4e66608fc0830d2da6b7`
- Commit message: `docs: finalize phase zero foundation evidence`
- Initial foundation commit: `0f3ad7123c0f5d987a740df82f923e5490a5fdc2`
- Repository root resolves to MGT; no remote is configured.
- Working tree was clean before audit documentation was created.

The extracted archive ownership caused Git's dubious-ownership protection to trigger. Git commands were rerun using a process-scoped `safe.directory` override; no global Git configuration or repository history was rewritten.

## Preservation
At the initial audit checkpoint, application source, database migrations, Docker configuration, package manifest and environment template were unchanged. Subsequent Phase 1 remediation changes are recorded below and do not alter the original baseline tag. Donor archives remain outside MGT.

## Archive provenance
| Artifact | Expected and observed SHA-256 | Result |
|---|---|---|
| MGT donor/reference audit archive | `c98d1947ee67d2bd02bec768aba59437ae8a948e2c6fe39b4883588373333b69` | MATCH |
| Original Topline source archive | `2f29fd2d15cec3cb0b76296d396afa51b1dcd742607b6e6becc943123768880c` | MATCH |


## Remediation preservation update — 2026-12-12

The original `phase-1-pre-audit-baseline` tag remains at `ab896b292279e26f7cca4e66608fc0830d2da6b7`. The remediation work is confined to MGT-owned configuration, migration tooling, verification scripts, documentation and a non-destructive database role transition procedure. No database was contacted or modified; no Topline project, database, credentials or environment was accessed.
