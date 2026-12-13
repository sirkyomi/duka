---
name: better-ui
description: Micro-polish rules for border radii, concentric nesting, subtle borders, layered shadows, and optical alignment, inspired by jakub.kr (jakubkrehel/skills).
source: jakub.kr (jakubkrehel/skills)
tags: [ui-polish, radii, shadows, alignment, jakub.kr]
---

# Better UI (`jakub.kr`)

Precision visual polish separates crafted interfaces from generic templates.

## Concrete Rules

1. **Concentric Border Radii**: When a rounded element sits inside a padded container, compute `innerRadius = max(0, outerRadius - padding)`. Never give a child a larger corner radius than its parent container.
2. **Strict Radius Scale**: Limit a document to at most **3–4 deliberate radius values** (e.g., `6px` inputs/buttons, `10px` inner cards, `16px` outer panels, `999px` pills).
3. **Crisp Hairline Borders**: Prefer subtle `1px` borders (`rgba(255,255,255,0.08)` on dark, `rgba(15,23,42,0.08)` on light) over thick high-contrast outlines.
4. **Layered, Soft Shadows**: Avoid muddy single heavy shadows (`blur > 30` with dark alpha `> 0.35`). Pair a tight ambient border shadow with a soft directional elevation shadow.
5. **Optical Alignment**: Align icons with the cap-height of adjacent text, give play/chevron icons a `1–2px` optical nudge toward their visual center, and keep button horizontal padding roughly `1.6x–2x` vertical padding.
