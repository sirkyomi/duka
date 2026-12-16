---
name: interface-review
description: Structured, evidence-based design review rubric and anti-slop gate inspired by jakub.kr (jakubkrehel/skills) for auditing .duka frames before sign-off.
source: jakub.kr (jakubkrehel/skills)
tags: [review, audit, rubric, quality, anti-slop, jakub.kr]
---

# Interface Review (`jakub.kr`)

Run a disciplined technical **and** craft review pass before presenting any design as complete.

## Review Order (Highest Impact First)

1. **Contrast & Readability (`error`)**: Verify all text passes WCAG AA (`>= 4.5:1` normal, `>= 3.0:1` large) and no text is `< 11px`.
2. **Structure & Auto-Layout (`warning`)**: Check that multi-child containers use Auto-Layout, spacing follows a consistent rhythm, container nesting stays `<= 2` visible levels, and nothing overlaps or clips.
3. **Tokens & Color Discipline (`warning`)**: Confirm colors come from `$colors.*` tokens, none of the AI default palettes crept in (purple-blue, dark-navy+electric-blue, or oatmeal/cream+terracotta), and accent color stays restrained.
4. **Typography, Density & Copy (`warning`)**: Confirm a decisive size hierarchy, tabular numerals for metrics/times, realistic domain density, zero buzzword copy, and zero subtle AI-slop tells (`01/02/03` prefixes, middot `·` chains, monospace uppercase eyebrows, left-border stripes, decorative status dots).
5. **UI Micro-Polish (`info`)**: Confirm concentric radii (`childRadius <= parentRadius`), `<= 4` distinct radius values, and balanced visual weight.

## Alignment check

Use the individual screen PNG at its native size. The overview is too small for this check. Compare the resolved layer positions with the visible edges of the rendered letters. PNG and SVG position the first alphabetic baseline at y + font size. Each subsequent line adds font size × line height. Compare the same revision with matching fonts and line breaks. If only one format is misaligned, check the engine version and font substitution and report the discrepancy rather than offsetting the design. Increasing the box height alone does not center it.

1. **Columns.** Compare the first, middle and last rows and scan the rest for outliers. Reuse the same left edge for each label column and the same start for its values. Right-align counts, times and amounts to a shared right edge. Reserve the icon slot even when an icon is absent. Check section headings against their content inset.
2. **Rows.** Align neighboring text by baseline, including labels and values in different fonts. Center checkboxes, status dots and icons on the visible first line they describe. For a two-line task, align the checkbox to the title and the project dot to its own subtitle. Keep these anchors when titles wrap.
3. **Controls.** Give peer buttons a shared height and vertical center. Check top and bottom padding around the visible lettering in each button, badge, search field and shortcut key. Center the icon, gap and label as one group for centered actions. Keep leading field text on its common inset. Include borders when comparing filled and outlined buttons.
4. **Correct and verify.** Only adjust the design when both outputs show the same alignment problem. Measure the offset before moving a layer. For example, a 40 px button with 8 px above the visible label and 16 px below needs the label moved down 4 px. Apply a repeated correction to its shared component or row rule, respecting the requested scope. Recheck the longest label, accented characters, wrapped rows and selected states at each requested width.

## Anti-Slop Gate

An automated score `>= 85/100` alone does **not** prove a design is free of AI slop. Inspect the 100% rendered PNG and answer all 6 checks honestly; any **No** requires a revision before presenting:

1. **Template Test**: If you hide the logo, does it avoid looking like a generic v0/Tailwind/Claude template?
2. **Box Depth (`<= 2`)**: Are regions grouped by whitespace, typography, and hairlines first, with at most 2 visible nested container borders?
3. **Focal Point & Rhythm**: Is there one unmistakable primary focal element and deliberate asymmetry (no identical 3-column, 2×3, or `01–04` grids)?
4. **Subtle Tell Sweep**: Zero leading-zero prefixes (`01/02/03`), zero middot (`·`) metadata chains, zero uppercase monospace eyebrows, zero left-border accent stripes (`border-l-4`), and zero decorative status dots?
5. **Real Product Density**: Do labels, data volume, and row details look like a real working product rather than a sparse demo wireframe?
6. **Intentional Palette**: Does the palette avoid all three AI defaults (purple-blue, dark-navy+electric-blue, cream/oatmeal+terracotta) unless brand-mandated?

## Sign-Off Gate

- Resolve visibly uneven columns, baselines, control padding, and any failed Anti-Slop Gate item before sign-off.
- Run the audit on the active document or target frame.
- Fix all `error` findings and high-impact `warning` findings.
- Re-run the audit and inspect the preview until the score is `>= 85/100` (Grade A/B) **and** all 6 Anti-Slop Gate checks pass.
