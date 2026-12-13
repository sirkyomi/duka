---
name: better-colors
description: Semantic color tokens, neutral-first palettes, restrained accents, and surface elevation rules inspired by jakub.kr (jakubkrehel/skills).
source: jakub.kr (jakubkrehel/skills)
tags: [colors, tokens, contrast, jakub.kr]
---

# Better Colors (`jakub.kr`)

Build color systems from neutrals and semantic roles, not random hex codes.

## Concrete Rules

1. **Token-First Discipline**: Define semantic tokens in `doc.tokens.colors` (`bg`, `surface`, `surfaceElevated`, `border`, `textPrimary`, `textMuted`, `accent`, `accentForeground`, `danger`, `success`) and reference them as `$colors.<key>` across nodes.
2. **90 / 8 / 2 Color Ratio**: Let calibrated neutrals cover ~90% of the canvas, muted secondary surfaces/borders ~8%, and a single purposeful brand accent ~2% (primary CTA, active state, key metric).
3. **Ban Generic AI Gradients**: Do not use saturated purple-to-blue, indigo-to-violet, or neon-cyan gradients on cards or hero backgrounds. If a surface needs depth, use subtle tonal shifts (`3–6%` lightness steps) or warm/cool architectural neutrals.
4. **Tinted Neutrals Over Pure Black/White**: Avoid stark `#000000` on `#FFFFFF` or flat gray `#808080`. Use subtly tinted neutrals (e.g., `#0C0E12`, `#14171F`, `#F7F7F5`, `#18181B`) for calmer visual cohesion.
5. **Semantic State Clarity**: Reserve red/rose strictly for destructive/error states, amber for warnings, and green/emerald for confirmed success.
