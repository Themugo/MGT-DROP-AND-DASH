# 02 — Shop inventory and removal

## Inventory
The prompt asked to replace any e-commerce shop. A full search of the source (`src/`, `server/`, `database/`, `index.html`) for `shop`, `cart`, `product`, `checkout`, `basket`, `wishlist`, `sku` and `inventory` found:

| Match | What it is | Decision |
|---|---|---|
| `inventory_movements`, `inventory_items` (migration 0002, ops API) | Operational consumables (detergent, packaging) used by branches | Kept. Not a shop. Business records must not be deleted. |
| Nothing else | — | — |

**There was no e-commerce shop, cart, product catalogue or checkout in the Phase 8 baseline.** Nothing was removed for that reason.

## What was replaced
- `src/PublicWebsite.tsx` (the earlier public site) was removed (`git rm`) and replaced by the `src/public/` module.
- The old customer booking and quote forms in `App.tsx` were replaced by the new booking flow. The APIs they used are unchanged.
- `public/robots.txt` was replaced by a build-time generated file (report 12).

## Guard against reintroduction
- `verify:phase5-website` fails if "add to cart", "shopping cart" or "checkout" appears in the frontend.
- The browser suite checks the homepage HTML for shop wording, and that `/shop` and `/cart` show the not-found page.
