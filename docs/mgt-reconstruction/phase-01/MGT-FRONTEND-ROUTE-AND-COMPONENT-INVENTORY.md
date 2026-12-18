# MGT Frontend Route and Component Inventory

## Actual counts
| Inventory type | Count |
|---|---:|
| HTML application entry | 1 |
| React root entry | 1 |
| Routed pages / route definitions | 0 / 0 |
| Root application component | 1 |
| Other reusable TSX components | 0 |
| Custom hooks / context providers / state stores | 0 / 0 / 0 |
| Forms / validation schemas | 0 / 0 |
| Authentication guards / error boundaries | 0 / 0 |
| CSS files | 1 |
| Image/font assets in MGT source | 0 |

## Existing files
- `index.html`: document metadata and root mount.
- `src/main.tsx`: React root bootstrap and stylesheet import.
- `src/App.tsx`: single foundation screen.
- `src/styles.css`: responsive foundation styling.
- `src/lib/format.ts`: `formatKES` and `slugify` helpers.

`App.tsx` contains inline header, intro, four foundation cards, project-boundary section and footer. These are semantic elements inside one component, not reusable components or routed pages. No router dependency or route registry exists. The browser root `/` is the only application entry.

## Disposition
Keep the minimal MGT foundation. Adapt or replace the placeholder screen in the later design phase. All laundry, cleaning, customer, admin and staff routes are missing and must be designed later; do not count donor routes as MGT routes.
