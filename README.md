# duka.

Turn a prompt into an editable screen. Open it in your browser, point or sketch where you want a change, and compare the results before asking your agent to build it.

[Quick start](#quick-start) · [See the workflow](#see-the-workflow) · [Watch the demo](https://duka.regbr.de/) · [Releases](https://github.com/Sirkyomi/duka/releases)

## Quick start

**1. Install duka once.** You need Git, Node.js 22.20 or newer with npm, and an AI coding agent that supports skills, such as Codex or Claude Code. Run this in your terminal, select your agent, and restart it.

```sh
npx skills@latest add Sirkyomi/duka --skill duka -g
```

**2. Ask for a screen.** Open your project in your agent and send this in the agent chat. The first run sets up duka automatically.

```text
/duka Design a revenue dashboard with a chart and three key figures. Use fictional data.
```

**3. Open the preview and give feedback.** Click the preview link your agent shares. Select an element or use **Sketch** to draw where you want a change. Describe the change and click **Send to agent**.

Already installed? Send `/duka` on its own in your project to reopen an existing design. If your client has no slash commands, ask your agent to use the **duka** skill.

## See the workflow

```mermaid
flowchart LR
    A["Describe your screen in chat"] --> B["Open the browser preview"]
    B --> C["Select or sketch a change"]
    C --> D["Review the result"]
    D -->|Refine| C
    D -->|Ready to build| E["Approve the version in chat"]
```

### Open your design

The preview shows your screen as it was designed. Use **Views** to switch between screens if your project has more than one.

![duka browser preview of the example revenue dashboard, with the Views menu in the top right and editing tools at the bottom](docs/images/live-canvas.webp)

### Ask for a change

Click the part you want to change and say what should happen. For example, “Make the revenue stand out. Try blue, green and plum.” Use the **Variants** slider to ask for multiple options. If you see **Copy for chat**, paste the copied feedback into your agent chat and keep the preview open.

![The revenue figure is selected, and the feedback box shows the requested change and the Send to agent button](website/public/demo/duka-live-poster.png)

### Compare and choose

Click **All 3** to see three options side by side, or use **Compare** to check one version against the original. Pick the version you want and click **Accept** to keep it, or **Discard** to return to the previous design.

![Three revenue color variants displayed side by side, with the green version selected and Accept and Discard below](docs/images/live-compare.webp)

When you’re ready to build, ask your agent in chat to approve the version you reviewed and implement it. Your editable designs stay in the project’s `.duka/` folder.

## Help and documentation

- [Installation and updates](docs/installation.md) covers project-only installs, switching from an older setup, and offline use.
- [Troubleshooting](docs/technical-reference.md#troubleshooting) covers setup, connection, and preview issues.
- [Technical reference](docs/technical-reference.md) covers project files, migration, and development.
- [Engine reference](skills/duka/references/engine.md) describes the commands and file formats.

## License

This repository currently has no project-wide license file. Ask the owner before redistributing it. Third-party dependencies and bundled fonts retain their own licenses (see [website/public/licenses/](website/public/licenses/)).
