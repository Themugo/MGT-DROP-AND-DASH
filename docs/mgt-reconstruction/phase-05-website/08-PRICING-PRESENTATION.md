# 08 — Pricing presentation

**Rule: the website never calculates or invents a price.** It only shows figures the API returns, and the final price always comes from the server at booking time.

## Price visibility control
- New column `services.public_price_visible` (default **false**). The previous site published no prices; keeping the default off means that policy does not change until an administrator turns it on per service.
- When on, `/api/public/services` returns for each basis: the lowest active rate (`from_rate`), the minimum charge, and whether rates differ by branch. Only active, currently effective price books are used.

## How prices appear
| Case | Shown as |
|---|---|
| Public price, one basis | "From KES 150 per kg", plus "Minimum charge KES 450" if set |
| Public price, rates vary by branch | "From … (varies by branch)" |
| Price exists but not public | "Calculated when you book" |
| Quote-only service | "Priced by custom quote" |
| No active price | "Price on request" with a quote action |

`/pricing` explains the five price types and lists per-service rows from the API.

## Verified
- 12 public price lines match the database exactly (API suite).
- `LND-DC` with prices hidden shows no amount on its page.
- Booking estimate for 4 kg × KES 150 = **KES 600.00**; a client-sent `unit_rate` of 1.00 was ignored. 2 kg gave the minimum charge **KES 450.00**.

All amounts above are synthetic test values, not MGT rates.
