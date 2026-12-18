# Public website architecture

The public site is implemented as a dedicated `PublicWebsite` React component, mounted by the existing application shell. It does not replace the authenticated customer, administrator or operations workspaces.

## Public routes

- `/` — homepage.
- `/services` — published laundry and cleaning catalogue.
- `/services/:service-code-slug` — service detail, resolved against the canonical published service response.
- `/pricing` — pricing basis and estimate/quotation guidance.
- `/how-it-works` — customer journey explanation.
- `/contact` — service enquiry and customer-account entry point.
- `/account` — existing authenticated customer workspace route.

The lightweight history/popstate route handling avoids introducing a routing dependency. The configured Vite SPA fallback handles direct public-route navigation in local development. A production static host must be configured to rewrite public application routes to `index.html`; no deployment host was specified, so no host-specific deployment rewrite was invented.

## Components

- `src/PublicWebsite.tsx`: public homepage, catalogue, detail, pricing, how-it-works and contact views.
- `src/App.tsx`: application shell, public route state, API-backed service data, authentication and existing customer/admin/operations workflows.
- `src/styles.css`: public design system and responsive layouts, appended without removing existing operational workspace styles.

## Design direction

Deep navy, muted teal, warm neutral surfaces and service-specific CSS illustrations replace the generic shop-style presentation. No image assets were supplied in the source archive. Rather than introduce unrelated or unverified stock imagery, Phase 5 uses original CSS illustration artwork for the hero and category visuals. Service cards use the service descriptions and categories supplied by the backend.
