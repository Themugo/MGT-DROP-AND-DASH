# 03 — Homepage

File: `src/public/HomePage.tsx`. Screenshots: `evidence/screenshots/desktop-1440-home.png`, `responsive-*-home.png`.

| Section | Content | Data source |
|---|---|---|
| A Hero | "Laundry & Cleaning, Made Effortless." and "Fresh laundry. Spotless spaces. Convenient collection and delivery for homes and businesses." Buttons: Book a Service, Explore Services. Original illustration. | The supporting line mentions collection and delivery **only if** a published service offers it. Otherwise a neutral line is shown, so the site never promises an unavailable mode. |
| B Advantages | Convenient Collection & Delivery, Residential & Commercial, Careful Handling, Reliable Service | Same availability rule for the first card |
| C Categories | Laundry services and Cleaning services cards with counts | `/api/public/services` |
| D Pathways | "Book for Your Home" and "Book for Your Business" | Links to `/residential`, `/commercial` |
| E How it works | Three steps: choose, book, relax | Static copy describing the real flow |
| F Featured services | Up to 6 published services | `/api/public/services` |
| G Confidence | Statements only about things the system enforces (server-calculated prices, account tracking, confirmation by MGT) | No ratings, reviews, counts or testimonials |
| H Final CTA | "Ready for a Fresher Day?" / "Book your laundry or cleaning service today." / Book Now | — |
| I Footer | Laundry, Cleaning, Customers, Company, Service areas (from active zones), Privacy, Terms | `/api/public/zones` |

When no service is published, the homepage shows an empty-catalogue message instead of invented cards.
