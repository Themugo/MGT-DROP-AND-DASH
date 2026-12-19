# 19 — Git change log

- Branch: `main`. Starting commit: `ccb964d` (Phase 8 acceptance). History before it is the reconstructed history from the Phase 8 archive; nothing was rewritten, amended or force-moved.
- The commit that adds this file and report 21 is the ending commit; its hash is in the delivery note next to the zip.

| Commit | Summary |
|---|---|
| `cf0c50f` | db: add additive migration 0008 for public service content and price visibility |
| `6d78dcd` | api: extend the public catalogue with slugs, availability and opt-in prices; add sitemap and admin public-content endpoint |
| `56271a7` | web: rebuild the public website as a laundry and cleaning service site with booking and quote flows |
| `a58e0fb` | test: add Phase 5 website verifier, API and browser suites; align legacy verifiers with the new structure |
| `c9560ca` | docs: Phase 5 website reconstruction reports and evidence |

## Files changed since `ccb964d`

```
 .env.example                                       |   5 +
 .../migrations/0008_public_website_content.sql     |  53 +++
 .../0008_public_website_content.rollback.sql       |  51 +++
 index.html                                         |   3 +-
 package.json                                       |   6 +-
 public/favicon.svg                                 |   1 +
 public/robots.txt                                  |   2 -
 scripts/verify-phase4.mjs                          |   4 +-
 scripts/verify-phase5-website.mjs                  |  39 ++
 scripts/verify-phase5.mjs                          |  37 +-
 scripts/verify-phase8-security.mjs                 |   7 +-
 server/index.mjs                                   |  95 +++-
 server/lib/public-site.mjs                         |  46 ++
 src/App.tsx                                        | 416 ++++++++----------
 src/PublicWebsite.tsx                              |  79 ----
 src/ServicePublicContentEditor.tsx                 |  51 +++
 src/main.tsx                                       |   1 +
 src/public/AuthPanel.tsx                           |  43 ++
 src/public/BookingFlow.tsx                         | 284 ++++++++++++
 src/public/CataloguePages.tsx                      | 216 ++++++++++
 src/public/HomePage.tsx                            | 151 +++++++
 src/public/Illustrations.tsx                       | 153 +++++++
 src/public/InfoPages.tsx                           |  88 ++++
 src/public/ServiceCard.tsx                         |  33 ++
 src/public/SiteChrome.tsx                          | 144 +++++++
 src/public/catalogue.ts                            |  80 ++++
 src/public/routes.ts                               |  30 ++
 src/public/seo.ts                                  |  41 ++
 src/public/site.css                                | 479 +++++++++++++++++++++
 src/vite-env.d.ts                                  |   5 +
 tests/phase5/public-website.integration.mjs        | 182 ++++++++
 tests/phase5/seed-public-catalogue.mjs             |  96 +++++
 tests/phase5/website-browser.e2e.mjs               | 283 ++++++++++++
 tests/public-site.test.mjs                         |  29 ++
 tests/security/phase8-browser.e2e.mjs              |  23 +-
 vite.config.ts                                     |  27 +-
 36 files changed, 2924 insertions(+), 359 deletions(-)
```

Removed: `src/PublicWebsite.tsx` (replaced by `src/public/`) and `public/robots.txt` (now generated at build time). No migration, business record or Phase 8 security file was removed.
