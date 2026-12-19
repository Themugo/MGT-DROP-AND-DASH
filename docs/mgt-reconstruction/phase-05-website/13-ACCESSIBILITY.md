# 13 — Accessibility

- Skip link to main content; one `h1` per page; landmarks for header, nav (`aria-label="Main navigation"`), main and footer.
- Dropdowns and drawer use buttons with `aria-expanded` and `aria-controls`, close on Escape and return focus.
- Visible `:focus-visible` outlines on all interactive elements.
- Form fields have visible labels; errors use `role="alert"`; optional fields are marked.
- Illustrations are decorative (`aria-hidden`) or have text alternatives; admin images require alt text.
- Colour contrast: teal text uses `#0a6f6c` on white; primary buttons use navy text on teal.
- `prefers-reduced-motion` turns off transitions.

## Verified in the browser suite
Skip link is first in tab order and moves focus to main; navigation focus is visible; every image has alt text or is hidden from assistive tech; exactly one `h1` on each page tested.

Not done: a full screen-reader pass and an automated axe audit (axe is not installed). Recorded in report 20.
