---
name: better-accessibility
description: WCAG 2.1 contrast ratios, minimum target sizes, readable text hierarchy, and accessible states inspired by jakub.kr (jakubkrehel/skills).
source: jakub.kr (jakubkrehel/skills)
tags: [accessibility, contrast, wcag, a11y, jakub.kr]
---

# Better Accessibility (`jakub.kr`)

Accessibility is a baseline craft requirement, not an afterthought.

## Concrete Rules

1. **WCAG AA Contrast Minimums**:
   - Normal text (`< 18px`, or `< 14px` bold): **>= 4.5:1** contrast ratio against its immediate surface fill.
   - Large text (`>= 18px` regular, or `>= 14px` bold) & UI icons/borders: **>= 3.0:1** contrast ratio.
2. **Never Rely on Color Alone**: Pair status colors with text labels, icons, or numeric indicators so color-blind users can read every state.
3. **Interactive Target Sizing**: Buttons, inputs, and clickable controls should be at least `32–40px` tall on desktop (`44px` on touch surfaces) with clear spacing (`>= 8px`) between adjacent targets.
4. **Readable Contrast on Muted Text**: Secondary/helper text (`textMuted`) must still pass `>= 4.5:1` on its background; avoid ultra-faint grays (`#52525B` on `#14171F` fails AA).
5. **Logical Reading Order**: Arrange layer children in top-to-bottom, left-to-right reading order so exported HTML/JSX preserves natural keyboard and screen-reader flow.
