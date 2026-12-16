---
name: duka-anti-slop
description: Core anti-slop design rules (including second-generation "anti-slop slop" bans) for creating intentional, craft-grade web and app designs on the duka. engine.
source: duka. + jakub.kr (jakubkrehel/skills)
tags: [anti-slop, duka, design-systems]
---

# duka. Anti-Slop Design Skill

Use this skill whenever designing interfaces in **duka.**. Its goal is to eliminate both classic AI-SaaS clichés and **second-generation "anti-slop slop"** (patterns models fall back to when told to avoid purple gradients and Inter).

## Hard Anti-Slop Bans

1. **No Default AI-SaaS or "Claude-Flavored" Palettes**: Never default to purple-blue gradients (`#6366F1 -> #A855F7`), dark-navy + electric-blue (`#0B0E14` + `#3B82F6`), **or** the second-generation fallback of warm cream/oatmeal (`#F5F4ED`) + terracotta/rust (`#C96442` / `#C2410C`) unless the user's brand explicitly requires it.
2. **No Box-in-Box ("Card Soup")**: Never nest more than **2 visible bordered/elevated container levels**. Separate regions with whitespace, typography, alignment, or a single hairline divider first.
3. **No Leading-Zero Numbering (`01`, `02`, `03 / ...`)**: Do not prefix sections, headings, or feature blocks with zero-padded indices (`01`, `02`, `03`) to fake "engineered precision". Use plain natural headings; only number items when a strict user procedure genuinely requires step numbers (and prefer plain `1, 2, 3`).
4. **No Interpunct / Middot (`·`) Metadata Chains**: Do not glue unrelated metadata together with middle dots (`A · B · C` in nav bars, subheaders, captions, or footers). Separate metadata spatially across columns, use clean natural phrasing, or omit redundant metadata.
5. **No Monospace Uppercase Eyebrow Cosplay**: Do not place tracked-out uppercase monospace labels (`FEATURES`, `02 / LIVE FEEDBACK`, `DAILY PROGRESS`) above every heading or section. Let the heading speak for itself. Reserve monospace strictly for real code, CLI commands, keyboard shortcuts, and aligned tabular figures.
6. **No Left-Border Accent Stripes (`border-l-4`) or Decorative Status Dots**: Never put vertical accent bars on the left edge of cards, steps, or callouts, and never place colored/glowing status dots next to static labels.
7. **No Mechanical Symmetry Grids or Fake Chrome**: Avoid 3-column feature cards, uniform 2×3 text grids, equal-width `01–04` step strips, fake macOS traffic-light dots (`• • •`), background grid/arc noise, and `NEW`/`BETA` pill spam.
8. **No Reflex Typography or Single-Word Italic Serif Gimmicks**: Never default blindly to `Inter`, `Space Grotesk`, or `Geist`, and never drop one lone italicized serif word into every sans-serif headline.
9. **No Arbitrary Magic Numbers or Empty Demo Copy**: Every color, radius, and spacing step must use semantic tokens (`$colors.*`, `$radii.*`, `$spacing.*`). Never write AI buzzwords or sterile 3-item placeholder lists floating in empty cards.

## Two Distinct Modes

- **Marketing / Website**: Lead with one unmistakable focal statement or real product artifact (no fake browser chrome). Alternate band rhythm and visual density between sections; never stack identical multi-column grids.
- **App / Dashboard**: Prioritize working density, scannability, and calm chrome over marketing whitespace. Align columns tightly, use tabular figures for counts/times/amounts, and structure views with split panes, tables, and dividers rather than floating cards.
