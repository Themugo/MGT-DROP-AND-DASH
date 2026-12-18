# MGT Application Dependency and Code Quality Report

## Stack
Node `>=22`, npm `>=10`, React/React DOM `18.3.1`, Vite `6.4.6`, TypeScript `5.5.3`, `pg ^8.16.3`. `package.json` has 3 runtime and 7 development dependencies.

## Source dependency graph
`index.html` -> `src/main.tsx` -> `src/App.tsx` and `src/styles.css`; `App.tsx` -> `src/lib/format.ts`. Migration runner -> Node built-ins, `pg` and MGT-local database target guard. No circular imports were identified in this small graph.

## Tooling gaps
- No `package-lock.json` or `node_modules/`; lockfile generation was retried online and failed with `EAI_AGAIN`, while offline generation failed with `ENOTCACHED`.
- No lint script/configuration.
- No general-purpose test runner or browser test suite; a dependency-free Node assertion script now verifies the database target guard.
- Build script is `tsc -b && vite build`, but could not run without installed dependencies.
- Strict TypeScript, `noUnusedLocals` and `noUnusedParameters` are enabled.
- No router, API server, form library, schema validator, state manager or auth library.

`formatKES` rejects non-finite values and formats KES using `en-KE`; `slugify` performs Unicode normalization and hyphenated lowercase output. Both passed a direct Node smoke test. This does not replace TypeScript/Vite build verification.

Offline install failed with `ENOTCACHED`; online install failed with `EAI_AGAIN` resolving `registry.npmjs.org`. No lockfile or node_modules was produced.


## Remediation execution update — 2026-12-12

A dependency-free `scripts/db-target.mjs` module now validates the database URL and connected server identity; `scripts/verify-migration-target.mjs` covers allowed and rejected targets. The database npm scripts now load `.env` using Node 22's `--env-file-if-exists`. The registry DNS failure prevents generating a trustworthy npm lockfile or installing dependencies.
