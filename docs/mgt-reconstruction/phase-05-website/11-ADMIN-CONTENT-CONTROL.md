# 11 — Admin content and price visibility control

## Endpoint
`PATCH /api/admin/services/:id/public-content`
- Requires the global permission `service.catalogue.manage` and a reason.
- Body: `content` (summary ≤ 300, overview ≤ 3000, inclusions ≤ 20 × 200, preparation ≤ 20 × 300, FAQs ≤ 12 with question ≤ 200 and answer ≤ 1200, `image_url`, `image_alt`) and optional `public_price_visible`.
- Strict validation: unknown keys are dropped; `image_url` must be a site path (`/images/...`) or an `https://` URL (protocol-relative and `javascript:` are refused).
- Row locked (`FOR UPDATE`), audited as `service.public_content.updated` with old and new values.
- It does **not** change publication, bookability or readiness; those stay in the rollout workflow.

## UI
`src/ServicePublicContentEditor.tsx`, shown under each service in the administrator's service list. FAQs are entered as `Q:` / `A:` lines.

## Verified
Customer and anonymous sessions get 401/403; invalid content gets 400; a valid update is audited and appears on the public page.
