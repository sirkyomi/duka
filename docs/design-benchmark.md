# First-draft design benchmark

Run each brief in a blank Gui Canvas and a blank duka project. Run the previous and candidate duka revisions with the same model, effort, and prompt. Use two fresh sessions per brief and tool. Give each run the same input assets and no extra coaching. For a separate test of the effect of references, rerun with the same reference image made available to both tools.

Save a PNG after the first draft and after this one follow-up: “Review the generated screen at its intended size. Improve visual hierarchy, typography, alignment, and any clipped content while preserving the brief.” Keep the images at their requested dimensions with the tool chrome cropped out. Randomize file names before review.

## Briefs

1. **Dispatch dashboard, 1280 × 800.** Design the morning dispatch desk at a fictional bicycle courier depot. Show which departures need attention, who owns each route, and the next action. Use six departures between 06:40 and 08:15. Use realistic fictional names and route IDs. Make a missing rider on the next departure the primary concern.
2. **Landing page, 1280 × 900.** Design the first two sections for a fictional product that lets repair crews pass job notes between shifts. Explain the benefit in plain language, show an example with two actual notes, and provide one primary action to start a trial. Use no external images.
3. **Mobile app, 390 × 844.** Design a rider's next pickup view for a neighborhood shuttle. Include the estimated arrival, pickup address, short walking directions, the next two stops, and a way to open directions. Use a fictional location and support a long pickup name.

## Review

Rate hierarchy, text and type, spacing and alignment, and fit to the brief from 1 to 5. A 3 means the screen works with rough edges. A 5 means the decisions hold up at actual size, with realistic copy and no visible layout faults. Record clipped content or unusable controls separately. Review first drafts and revised versions separately.

Accept a Duka quality change when reviewers prefer the candidate to the prior Duka version on at least two of the three briefs and see no critical layout failures. Record the model and settings, links to the screenshots, and scores with the review. The hand-authored [references](../skills/duka/references/design-examples.md) demonstrate the target quality. They are separate from submitted benchmark runs.

Regenerate the reference and website demo screenshots from the editable sources with `npm run build` followed by `node examples/quality/render.mjs`.
