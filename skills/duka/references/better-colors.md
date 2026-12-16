---
name: better-colors
description: Semantic color tokens, brand-grounded palettes (banning purple-blue, dark-navy-blue, and cream-terracotta defaults), restrained accents, and surface elevation rules inspired by jakub.kr.
source: jakub.kr (jakubkrehel/skills)
tags: [colors, tokens, contrast, jakub.kr]
---

# Better Colors (`jakub.kr`)

Build color systems from calibrated neutrals and semantic roles grounded in the actual product — never from AI template defaults or random hex codes.

## Concrete Rules

1. **Token-First Discipline**: Define semantic tokens in `doc.tokens.colors` (`bg`, `surface`, `surfaceElevated`, `border`, `textPrimary`, `textMuted`, `accent`, `accentForeground`, `danger`, `success`) and reference them as `$colors.<key>` across nodes.
2. **90 / 8 / 2 Color Ratio**: Let calibrated neutrals cover ~90% of the canvas, muted secondary surfaces/borders ~8%, and a single purposeful brand accent ~2% (primary CTA, active state, key metric).
3. **Avoid All Three AI Palette Defaults**: Do not default to (a) purple-indigo gradients, (b) dark-navy (`#0B0E14`) + electric-blue (`#3B82F6`), or (c) warm oatmeal/cream (`#F5F4ED`) + terracotta/rust (`#C96442` / `#C2410C`) unless the brand specifies it. Ground the palette in the product's actual domain:
   - *Crisp Daylight Neutral*: pure or near-white (`#FFFFFF` / `#F7F7F8`), deep charcoal ink (`#111113`), high-contrast black or a single domain-native accent (e.g. pine green, deep crimson, or cobalt).
   - *Architectural Cool Slate*: cool paper (`#F4F5F6`), graphite ink (`#141619`), subtle 1px rules, restrained single accent.
   - *True Graphite Dark*: neutral charcoal (`#121214` / `#1B1B1E`), crisp off-white text (`#F4F4F5`), zero neon blue/purple glows.
4. **Surface OR Border, Rarely Both**: If a subtle surface tint (`3–6%` lightness shift) already separates a region, drop the outline. Never stack borders, shadows, and left-accent stripes on the same block.
5. **Semantic State Clarity**: Reserve red/rose strictly for destructive/error states, amber for warnings, and green/emerald for confirmed success. Never scatter colored dots or status pills as decoration.
