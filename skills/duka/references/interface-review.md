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

## Alignment check

Use the individual screen PNG at its native size. The overview is too small for this check. Compare the resolved layer positions with the visible edges of the rendered letters. PNG and SVG position the first alphabetic baseline at y + font size. Each subsequent line adds font size × line height. Compare the same revision with matching fonts and line breaks. If only one format is misaligned, check the engine version and font substitution and report the discrepancy rather than offsetting the design. Increasing the box height alone does not center it.

1. **Columns.** Compare the first, middle and last rows and scan the rest for outliers. Reuse the same left edge for each label column and the same start for its values. Right-align counts, times and amounts to a shared right edge. Reserve the icon slot even when an icon is absent. Check section headings against their content inset.
2. **Rows.** Align neighboring text by baseline, including labels and values in different fonts. Center checkboxes, status dots and icons on the visible first line they describe. For a two-line task, align the checkbox to the title and the project dot to its own subtitle. Keep these anchors when titles wrap.
3. **Controls.** Give peer buttons a shared height and vertical center. Check top and bottom padding around the visible lettering in each button, badge, search field and shortcut key. Center the icon, gap and label as one group for centered actions. Keep leading field text on its common inset. Include borders when comparing filled and outlined buttons.
4. **Correct and verify.** Only adjust the design when both outputs show the same alignment problem. Measure the offset before moving a layer. For example, a 40 px button with 8 px above the visible label and 16 px below needs the label moved down 4 px. Apply a repeated correction to its shared component or row rule, respecting the requested scope. Recheck the longest label, accented characters, wrapped rows and selected states at each requested width.

## Sign-Off Gate

- Resolve visibly uneven columns, baselines and control padding before sign-off. The automated score alone cannot verify optical alignment.

- Run the audit on the active document or target frame.
- Fix all `error` findings and high-impact `warning` findings.
- Re-run the audit and inspect the preview until the score is `>= 85/100` (Grade A/B).
