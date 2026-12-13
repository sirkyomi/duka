---
name: better-layout
description: Auto-Layout discipline, 4/8px spacing rhythm, proximity grouping, and anti-cookie-cutter layout composition inspired by jakub.kr (jakubkrehel/skills).
source: jakub.kr (jakubkrehel/skills)
tags: [layout, auto-layout, spacing, grid, jakub.kr]
---

# Better Layout (`jakub.kr`)

Structure every screen with deterministic Auto-Layout and deliberate negative space.

## Concrete Rules

1. **Auto-Layout by Default**: Every container frame holding `>= 2` structured children should use `layout.mode: "vertical"` or `"horizontal"` with explicit `gap` and `padding` instead of manually nudged `x/y` coordinates.
2. **Consistent 4px / 8px Spacing Scale**: Stick to a predictable rhythm (`4, 8, 12, 16, 24, 32, 48, 64, 80`). Use tighter gaps inside related groups (`6–12px`) and wider gaps between distinct sections (`32–64px`).
3. **Law of Proximity**: The distance between a label and its value must always be smaller than the distance between two sibling items.
4. **Break the 3-Column Card Cliché**: Instead of three identical equal-width cards, use asymmetric 60/40 splits, featured-plus-stack layouts, editorial lists with hairline dividers, or compact metric strips.
5. **Generous Breathing Room**: Give outer artboards/sections clear padding (`48–80px` on desktop frames) and cards at least `20–28px` internal padding so content never crowds its border.
