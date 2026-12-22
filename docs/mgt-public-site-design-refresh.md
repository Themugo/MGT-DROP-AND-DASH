# MGT public website design refresh

## Scope

This refresh updates the public-facing visual system while preserving the existing React route map, public catalogue API, customer booking and quote flows, authentication, customer account, staff workspaces, database migrations and server operations.

## Design direction

- Retains MGT's deep navy identity with a brighter blue/cyan action accent.
- Uses a compact four-slide hero and direct booking/service links rather than a full-screen promotional landing page.
- Replaces repeated staff portraits in the hero sequence with a mix of the supplied MGT handover image, folded laundry, a Kenyan boda-boda delivery rider and office cleaning photography.
- Uses local, replaceable service imagery for folded laundry, ironing, dry cleaning, residential cleaning, office cleaning and boda-boda delivery.
- Uses published backend catalogue records and backend-provided pricing only. Homepage service cards are representative selections from published laundry and cleaning services.
- Keeps existing navigation labels, dropdowns, route destinations and booking/quote actions.
- Refreshes catalogue, service detail, contact, about, how-it-works and footer presentation through shared responsive styles.

## Verification completed

- `npm test`: 27/27 tests passed.
- `npm run verify:phase5-website`: 18/18 static website checks passed.
- `node --check scripts/verify-phase5-website.mjs`: passed.
- `node --check server/index.mjs`: passed.

## Verification still required

The dependencies could not be installed in this environment; `npm ci` timed out and left an incomplete `node_modules` directory. Consequently, `npm run build`, browser E2E, live API, authentication, booking and quote tests could not be executed here. No database, migration, production configuration or deployment operation was run.

Run the following in a normal project environment before release:

```bash
npm ci
npm run build
npm test
npm run verify:phase5-website
npm run test:website:browser
```

Then start the API and database in the approved local environment and test customer registration/sign-in, a laundry booking, a cleaning booking, a commercial quote request, booking status updates and customer account navigation.
