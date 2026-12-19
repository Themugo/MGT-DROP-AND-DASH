# 04 — Design system

File: `src/public/site.css` (loaded after the existing `styles.css`).

## Tokens
| Token | Value | Use |
|---|---|---|
| `--mgt-navy` | `#0d2b45` | Headings, header text, footer background |
| `--mgt-teal` | `#22b8b1` | Primary button background (navy text, contrast ≥ 4.5:1) |
| `--mgt-teal-text` | `#0a6f6c` | Teal text on white (≥ 4.5:1) |
| `--mgt-teal-on-navy` | `#5fd0ca` | Teal text on navy |
| Backgrounds | white and a pale blue-grey | Sections alternate |

## Components
Buttons (primary, outline, light, large), header with dropdowns and drawer, section heads, category cards, service cards with price tag, detail page layout, pricing table, booking steps with choice chips, forms, footer, admin content editor.

## Brand
No approved logo file or print mock-up was found (see report 20). The existing in-app "M." mark with the "MGT / DROP & DASH LAUNDRY" wordmark is used. A matching SVG favicon was added (`public/favicon.svg`).

## Imagery
All illustrations are original inline SVG scenes (`src/public/Illustrations.tsx`). No stock photos, no copied artwork. An administrator can set an image per service (report 11).

## Collision handling
Some class names from the old `styles.css` clashed. The new site uses its own names (`mgt-home-hero`, `mgt-sec-head`, `mgt-svc-hero`, `mgt-kicker`, …) so the staff workspace styles are untouched.

Motion respects `prefers-reduced-motion`.
