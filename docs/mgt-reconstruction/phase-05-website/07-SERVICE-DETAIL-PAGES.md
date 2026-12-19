# 07 — Service detail pages

Component: `ServiceDetailPage` in `src/public/CataloguePages.tsx`. Screenshots: `desktop-service-detail-*.png`, `responsive-*-service-detail.png`.

Sections: breadcrumb, hero with summary and primary action, price box, About (overview), What's included, Service options (fulfilment modes with where they are available), Pricing table, Before your service (preparation), FAQ, availability panel (branches and zones from the API), Related services.

- Content comes from `services.public_content`, entered by an administrator (report 11). Sections with no approved content are hidden rather than filled with invented text.
- Quote-only services show "Request a Custom Quote" and no booking button.
- Services whose prices are not public show "Calculated when you book" instead of amounts.
- Each page sets its own title, description, canonical URL and `Service` JSON-LD (report 12).
