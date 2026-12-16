---
name: better-typography
description: Type hierarchy, engine-aligned font voice, strict monospace restraint, tabular figures, tracking, line-height, and measure rules inspired by jakub.kr.
source: jakub.kr (jakubkrehel/skills)
tags: [typography, fonts, hierarchy, jakub.kr]
---

# Better Typography (`jakub.kr`)

Typography carries 80% of an interface's personality and clarity. Distinct voice comes from decisive scale contrast, clean hierarchy, and restraint — never from monospace eyebrow cosplay or reflex tech fonts.

## Concrete Rules

1. **Decisive Type Hierarchy**: Maintain a clear **2x–3.5x** jump on marketing heroes (`52–72px` display / `24–28px` section / `15–16px` body / `13px` meta) and a crisp **1.5x–2x** jump in apps (`28–36px` view title / `14–15px` primary row / `12–13px` metadata). Never flatten everything into `14px–16px`.
2. **Engine-Honest Font Voice (No Reflex Slop Fonts)**: Never default blindly to `Inter`, `Space Grotesk`, or `Geist`, and never force one lone italicized serif word into every sans-serif headline. Choose intentionally from the four SIL-OFL fonts bundled directly in the local `duka` engine (rendered identically in PNG, SVG, and `overview.html`):
   - `Instrument Serif` (weight `400`): Editorial serif display voice for marketing headlines, magazine/brand statements, and expressive hero moments.
   - `Plus Jakarta Sans` (weights `400`, `500`, `600`, `700`): Clean geometric display grotesk for bold headings, product marketing, and modern UI chrome.
   - `IBM Plex Sans` (weights `400`, `500`, `600`, `700`): Neutral, highly legible grotesque for body copy, dense app tables, and operational dashboards.
   - `IBM Plex Mono` (weights `400`, `500`, `600`, `700`): Crisp monospace strictly for code, CLI commands, keyboard shortcuts, layer IDs, and aligned tabular figures.
3. **Strict Monospace Restraint**: Use monospace **only** for actual code, CLI commands, keyboard shortcuts, layer IDs, and aligned tabular figures (`09:30`, `0:08 / 0:15`, `25%`). Never use uppercase tracked monospace as decorative eyebrows (`02 / FEATURES`) or generic section headers (`MORNING FOCUS`). Use plain sentence-case sans-serif for section labels.
4. **No Middot (`·`) Chains**: Do not string metadata together with middle dots (`Date · Week · Status`). Separate fields cleanly by column alignment, line breaks, or natural prose.
5. **Tight Display Tracking, Comfortable Body Leading**:
   - Headlines (`>= 28px`): `lineHeight` `1.04–1.15`, `letterSpacing` `-0.025em` to `-0.04em`.
   - Body text (`14px–17px`): `lineHeight` `1.45–1.65`, `letterSpacing` `0`.
6. **Legible Minimum Size & Measure**: Keep readable body copy `>= 14px` and metadata `>= 11px`. Constrain body paragraphs to `45–75` characters per line (`480px–660px` at `15–16px`).
