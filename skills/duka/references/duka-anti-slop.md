---
name: duka-anti-slop
description: Core anti-slop design rules and workflow for creating intentional, craft-grade web designs on the duka. engine.
source: duka. + jakub.kr (jakubkrehel/skills)
tags: [anti-slop, duka, design-systems]
---

# duka. Anti-Slop Design Skill

Use this skill whenever designing web interfaces in **duka.**. Its goal is to eliminate generic "AI-generated" visual clichés and enforce deliberate design-engineering craft.

## Hard Anti-Slop Bans

1. **No Purple-Blue / Neon-Violet Gradients**: Never default to `#6366F1 -> #A855F7`, `#4F46E5 -> #06B6D4`, or glowing indigo/magenta backdrops unless the user's brand explicitly requires it.
2. **No Cookie-Cutter 3-Column Feature Cards**: Avoid dropping three identical rounded cards with centered icons, generic titles ("Fast", "Secure", "Scalable"), and three-line filler text. Vary visual weight, use asymmetric grids, bento ratios, or real product UI previews.
3. **No `Inter` Monoculture**: Do not set every heading, body, and metric to plain `Inter` at default tracking. Pair an intentional display or editorial serif/grotesk (`Instrument Serif`, `Fraunces`, `Plus Jakarta Sans`, `Space Grotesk`, `Satoshi`, `Geist`) with a crisp body face and `JetBrains Mono` / `Geist Mono` for numbers, badges, and code.
4. **No Arbitrary Magic Numbers**: Every color, radius, and spacing step must belong to a documented token palette (`$colors.*`, `$radii.*`, `$spacing.*`, `$typography.*`).
5. **No Fake AI Copy**: Never write *"Revolutionize your workflow"*, *"Supercharge your productivity"*, *"Unleash the power of AI"*, *"Seamless experience"*, or *"Lorem ipsum"*. Write concrete, domain-specific copy with real numbers and names.

