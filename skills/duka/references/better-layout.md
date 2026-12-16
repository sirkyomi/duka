---
name: better-layout
description: Auto-Layout discipline, no-card-first grouping, 4/8px spacing rhythm, proximity grouping, and asymmetric composition inspired by jakub.kr (jakubkrehel/skills).
source: jakub.kr (jakubkrehel/skills)
tags: [layout, auto-layout, spacing, grid, jakub.kr]
---

# Better Layout (`jakub.kr`)

Structure every screen with deterministic Auto-Layout, intentional density, and deliberate negative space.

## Concrete Rules

1. **No-Card-First Grouping**: Group related content using proximity, alignment, typographic contrast, and hairline dividers first. Introduce a bordered or filled card only when an item is independently clickable, draggable, or must separate cleanly from a dense flow. Keep container nesting to **at most 2 visible levels**.
2. **Auto-Layout by Default**: Every container frame holding `>= 2` structured children should use `layout.mode: "vertical"` or `"horizontal"` with explicit `gap` and `padding` instead of manually nudged `x/y` coordinates.
3. **Consistent 4px / 8px Spacing Scale**: Stick to a predictable rhythm (`4, 8, 12, 16, 24, 32, 48, 64, 80`). Use tight gaps inside related groups (`4–12px`) and clear breaks between distinct sections (`32–64px`). Avoid uniform "safe-middle" padding (`24px` everywhere) that flattens hierarchy.
4. **Law of Proximity**: The distance between a label and its value must always be smaller than the distance between two sibling items.
5. **Break Symmetrical Grid Monotony**: Avoid 3-column card rows, identical 2×3 text grids, and equal-width `01–04` step rows. Use asymmetric splits (e.g., 60/40 or 70/30), featured-plus-stack layouts, dense editorial lists with hairlines, or compact metric strips. Never place two consecutive sections with the same column rhythm.
6. **Match Density to Context**: Give marketing sections generous outer breathing room (`48–80px` on desktop) and deliberate focal framing. Give dashboards and operational apps tighter working density (`12–20px` panel insets, compact table rows) so real data fills the viewport purposefully.
