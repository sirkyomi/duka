---
name: better-ui
description: Last-5% tactile craft rules for light physics, top inner highlights, layered ambient shadows, bespoke vector affordances, concentric radii, and optical alignment inspired by jakub.kr, Rauno Freiberg, Emil Kowalski, and Linear.
source: jakub.kr (jakubkrehel/skills) + duka. craft
tags: [ui-polish, tactile-depth, shadows, iconography, alignment, jakub.kr]
---

# Better UI (`jakub.kr` + Last-5% Craft)

Removing AI slop makes an interface clean; tactile light physics, micro-contrast, and crisp vector affordances keep it from feeling like a flat wireframe.

## Concrete Rules

1. **Light Physics & Top Inner Highlights**: Treat raised surfaces, dark stages, primary buttons, and floating overlays as physical objects lit from above. Add a crisp `1px` top inner highlight (`rgba(255,255,255,0.08–0.14)` on dark surfaces; pure `#FFFFFF` top rim on light elevated controls) so edges feel milled rather than flat.
2. **Layered Ambient Shadows (No Muddy Blurs)**: Use soft, low-opacity directional elevation (`blur 16–24, alpha 0.08–0.16`) paired with a tight `1px` hairline border (`rgba(15,23,42,0.08)` on light, `rgba(255,255,255,0.08)` on dark) on genuinely floating elements (toolbars, toasts, modals, keycaps). Keep background panes grounded without shadows.
3. **Micro-Contrast Surface Ladder**: Avoid stark `#000000` on flat `#FFFFFF` with identical gray boxes. Step surfaces gently (e.g., `#FAFAFB` canvas → `#F3F4F6` rail → `#FFFFFF` elevated inputs/keycaps) so interactive elements lift subtly off the page.
4. **Crisp Vector Affordances (No Bare Placeholder Shapes)**: Replace bare circles, empty squares, and raw text symbols with clean `1.5px`-stroke vector paths: real checkmarks inside completed circles, crisp magnifying-glass and view icons in navigation, real pause/copy glyphs in controls, recessed keycaps (`Ctrl K`), and corner selection handles on active canvas regions.
5. **Concentric Border Radii & Strict Scale**: Compute `innerRadius = max(0, outerRadius - padding)`. Limit a document to **3–4 deliberate radius values** (e.g., `4px`, `6px`, `8px`).
6. **Optical Alignment**: Nudge curved icons and chevrons `1–2px` optically against adjacent text cap-height, and keep button horizontal padding `1.6x–2x` vertical padding.
