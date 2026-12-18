<h1 align="center">duka.</h1>

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/readme-hero-still.webp">
    <img src="docs/images/readme-hero.gif" width="860" alt="Point it out. See it change. The duka website demo cycles through Select, Sketch and Review.">
  </picture>
</p>

<p align="center">
  <a href="#quick-start"><strong>Install duka</strong></a> ·
  <a href="https://duka.regbr.de/#demo">Watch demo</a>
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

Click an element or use **Sketch**. Describe the change, set **Variants** if you want options, then click **Send to agent**.

![The revenue figure selected and a change request ready to send](website/public/demo/duka-live-poster.png)

### 4. Pick a version

Pick a version and click **Accept**. Ready to build? Ask your agent in chat to approve and implement it.

![Three variants side by side, with the green version selected and Accept below](docs/images/live-compare.webp)

![duka workflow: Prompt, Preview, Feedback, Review, then approve in chat and Build. To refine, return from Review to Feedback.](docs/images/readme-workflow.png)

[Setup and updates](docs/installation.md) · [Troubleshooting](docs/technical-reference.md#troubleshooting) · [Technical reference](docs/technical-reference.md) · [Releases](https://github.com/sirkyomi/duka/releases)

## License

This repository currently has no project-wide license file. Ask the owner before redistributing it. Third-party dependencies and bundled fonts retain their own licenses (see [website/public/licenses/](website/public/licenses/)).
