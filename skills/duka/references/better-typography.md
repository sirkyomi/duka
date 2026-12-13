---
name: better-typography
description: Type hierarchy, intentional font pairing, tracking, line-height, and measure rules inspired by jakub.kr (jakubkrehel/skills).
source: jakub.kr (jakubkrehel/skills)
tags: [typography, fonts, hierarchy, jakub.kr]
---

# Better Typography (`jakub.kr`)

Typography carries 80% of a web interface's personality and clarity.

## Concrete Rules

1. **Clear Type Hierarchy**: Maintain at least a **1.5x–2.5x** scale ratio between primary headlines and body text (e.g., `48px` display / `24px` section / `16px` body / `13px` meta). Never flatten everything into `14px–16px`.
2. **Intentional Font Pairing (No `Inter` Monoculture)**: Use at most **2–3 font families** per document — e.g., an expressive display face (`Instrument Serif`, `Plus Jakarta Sans`, `Space Grotesk`, `Geist`) paired with a clean body face and a tabular monospace (`JetBrains Mono`, `Geist Mono`) for KPIs, timestamps, and code.
3. **Tight Display Tracking, Comfortable Body Leading**:
   - Headlines (`>= 28px`): `lineHeight` `1.05–1.2`, `letterSpacing` `-0.02em` to `-0.035em` (`-0.5` to `-1.5`).
   - Body text (`14px–18px`): `lineHeight` `1.45–1.65`, `letterSpacing` `0`.
   - Uppercase micro-labels (`11px–12px`): `letterSpacing` `+0.06em` to `+0.1em`, medium/semibold weight.
4. **Legible Minimum Size**: Keep readable body copy `>= 14px` and micro-labels `>= 11px`. Never drop text below `11px`.
5. **Readable Line Length**: Constrain body paragraphs to roughly `45–75` characters per line (`480px–680px` width at `16px`).
