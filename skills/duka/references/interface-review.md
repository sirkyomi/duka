---
name: interface-review
description: Structured, evidence-based design review rubric inspired by jakub.kr (jakubkrehel/skills) for auditing .duka frames before sign-off.
source: jakub.kr (jakubkrehel/skills)
tags: [review, audit, rubric, quality, jakub.kr]
---

# Interface Review (`jakub.kr`)

Run a disciplined review pass before presenting any design as complete.

## Review Order (Highest Impact First)

1. **Contrast & Readability (`error`)**: Verify all text passes WCAG AA (`>= 4.5:1` normal, `>= 3.0:1` large) and no text is `< 11px`.
2. **Structure & Auto-Layout (`warning`)**: Check that multi-child containers use Auto-Layout, spacing follows a consistent rhythm, and nothing overlaps or clips.
3. **Tokens & Color Discipline (`warning`)**: Confirm colors come from `$colors.*` tokens, no generic purple-blue AI gradients crept in, and accent color stays restrained.
4. **Typography & Copy (`warning`)**: Confirm a clear size hierarchy (`>= 1.5x`), intentional font pairing (not plain `Inter` everywhere), and zero placeholder/buzzword copy.
5. **UI Micro-Polish (`info`)**: Confirm concentric radii (`childRadius <= parentRadius`), `<= 4` distinct radius values, and balanced visual weight.

## Sign-Off Gate

- Run the audit on the active document or target frame.
- Fix all `error` findings and high-impact `warning` findings.
- Re-run the audit and inspect the preview until the score is `>= 85/100` (Grade A/B).
