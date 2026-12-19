# 15 — Security

Phase 8 controls are unchanged: RLS (0007), per-request database context, RBAC, maker-checker for refunds, session idle timeout.

## New surface and controls
| Item | Control |
|---|---|
| `GET /api/public/services` | Reads only `public_service_catalogue`. Internal fields (`public_price_visible`, raw `public_content`) are stripped; content is re-validated on read so bad stored values never reach the page. |
| Public prices | Only from active, effective price books, and only when `public_price_visible` is true |
| `GET /api/public/sitemap.xml` | Published services only; all values XML-escaped |
| `PATCH /api/admin/services/:id/public-content` | `service.catalogue.manage`, reason required, strict validation, audited |
| Admin image URLs | Site path or `https://` only |
| Booking and quote | Existing customer APIs; server pricing; client-sent prices ignored; idempotency; ownership and coverage checks |
| Frontend | No `dangerouslySetInnerHTML`; content rendered as text |

## Isolation from Topline
No Topline project, database, credentials, environment variables or history were used. `verify:isolation` 9/9. The prohibited Supabase project reference does not appear in the source.

## Verified
Phase 5 API suite 27/27 (includes anonymous/customer refusal on admin endpoints, hidden-service leakage, price tampering, idempotency, ownership). Phase 8 security suite 123/123 and Phase 8 browser suite 5/5 after the change.
