# API Test Report

**Source route inspection: partial. Live API tests: BLOCKED.**

The source defines health, auth registration/login/logout/me, public branches/services, customer profile/addresses/quotes/bookings, admin services/branches/branch-service rollout/pricing/overview and operations queue routes. Phase 4 source verifier passed 32/32 and Phase 5 verifier passed 14/14. The project has 7 passing unit tests, all for pricing logic.

No running API was available: `node server/index.mjs` exits with `ERR_MODULE_NOT_FOUND` for `pg`. Thus there are no observed HTTP status codes, response bodies, database effects, concurrency outcomes or runtime error disclosures. Missing-auth, cross-customer, role, malformed payload, duplicate, boundary and database-failure tests remain unexecuted. Route-by-route HTTP matrix cannot truthfully report actual responses until the API and database are restored.
