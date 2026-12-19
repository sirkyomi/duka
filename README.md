<h1 align="center">duka.</h1>

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/readme-hero-still.webp">
    <img src="docs/images/readme-hero.gif" width="860" alt="Point it out. See it change. The duka website demo cycles through Select, Sketch and Review.">
  </picture>
</p>

<p align="center">
  <a href="#quick-start"><strong>Install duka</strong></a> ·
  <a href="https://duka.regbr.de/#demo">Watch demo</a> ·
  <a href="#with-and-without-duka">With and without duka</a>
</p>

## Quick start

### 1. Install duka

You’ll need Git, Node.js 22.20+ with npm, and an agent that supports skills, such as Codex or Claude Code.

```sh
npx skills@latest add Sirkyomi/duka --skill duka -g
```

Choose your agent and restart it.

### 2. Create a screen

Open your project and paste this into your agent chat.

```text
/duka Design a revenue dashboard with a chart and fictional data.
```

Open the preview link. To reopen an existing design, send `/duka` on its own.

![The revenue dashboard open on the duka canvas](docs/images/live-canvas.webp)

### 3. Request a change

Write your request in the project chat. Type `@` to choose an element, or click an element or use **Sketch** on the canvas to insert a reference at the cursor. For example, `Make @title shorter and move @button below the price.` Set **Variants** in the canvas toolbar if you want options, then click **Send to agent**.

Drag the chat by its handle to dock it on either side. The project keeps the chat history and dock position when you reopen it.

![The revenue figure selected and a change request ready to send](website/public/demo/duka-live-poster.png)

### 4. Pick a version

Pick a version and click **Accept**. **Undo accepted change** restores the previous design as a new draft in the same live session. Ready to build? Ask your agent in chat to approve and implement the chosen version.

![Three variants side by side, with the green version selected and Accept below](docs/images/live-compare.webp)

![duka workflow: Prompt, Preview, Feedback, Review, then approve in chat and Build. To refine, return from Review to Feedback.](docs/images/readme-workflow.png)

[Setup and updates](docs/installation.md) · [Troubleshooting](docs/technical-reference.md#troubleshooting) · [Technical reference](docs/technical-reference.md) · [Releases](https://github.com/sirkyomi/duka/releases)

## With and without duka

Two illustrative takes on a fictional morning shift use the same
[fleet dispatch prompt](docs/fleet-comparison.md). The duka design highlights
affected routes and puts dispatch decisions in departure order.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="website/public/demo/fleet/with-duka.webp">
  <img src="docs/images/fleet-comparison.gif" width="860" alt="The same fleet dashboard switches between a direct HTML design and a duka design that highlights affected routes and orders decisions by departure.">
</picture>

[Try the comparison slider](https://duka.regbr.de/#compare) · [Without duka, still image](website/public/demo/fleet/without-duka.webp) · [With duka, still image](website/public/demo/fleet/with-duka.webp)

## License

duka is licensed under the [MIT License](LICENSE). Third-party dependencies and bundled fonts retain their own licenses (see [website/public/licenses/](website/public/licenses/)).
