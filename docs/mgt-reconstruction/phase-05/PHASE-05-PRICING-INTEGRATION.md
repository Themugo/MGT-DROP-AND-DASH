# Pricing integration

The public pricing page explains configured bases (weight, item, garment, room, area, time, package, hybrid and site quotation) without showing invented rates.

Individual detail pages display the pricing bases returned for that service. The existing authenticated endpoint `POST /api/customer/pricing/preview` remains the authoritative calculation route. It validates that the service is bookable and invokes the existing configured-price resolver. It selects the effective price book/rule using service, branch and customer segment and returns a server-generated result.

Quote-required and unconfigured prices remain quote/contact flows. No client-side total calculation, new pricing endpoint, new pricing table or hardcoded KES amount was added. This is intentionally conservative because public rates may differ by branch and customer segment, and Phase 4 runtime verification is still blocked.
