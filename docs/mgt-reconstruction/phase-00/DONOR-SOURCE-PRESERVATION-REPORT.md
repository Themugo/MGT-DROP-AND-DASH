# Donor Source Preservation Report

## Inputs

- Last audited donor/reference archive: `MGT-DROP-DASH-PHASE-01-AUDIT-2026-12-12.zip`
- SHA-256: `c98d1947ee67d2bd02bec768aba59437ae8a948e2c6fe39b4883588373333b69`
- Original Topline archive: `TOPLINE-FLOORING-RECONCILED-2026-12-12(1).zip`
- SHA-256: `2f29fd2d15cec3cb0b76296d396afa51b1dcd742607b6e6becc943123768880c`

The audited archive contains one root folder, `TOPLINE-FLOORING`, with the donor source and Phase 1 audit documents. It was extracted to a temporary inspection directory outside the MGT repository. The donor archive was not modified. MGT was created in a separate root directory. The donor archive itself is not included in the MGT foundation ZIP.

A post-build checksum recheck is required before final handover.

## Post-build preservation check

After MGT workspace creation, the two donor archive SHA-256 values were recalculated and matched the recorded values exactly. The donor ZIPs remain outside the MGT workspace and are not embedded in the MGT foundation archive.
