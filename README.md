# duka.

![Design first. Code second. One skill and one local engine.](website/public/cover.png)

**Design screens with your AI agent and build from the version you approve.** Describe an interface, look at the previews and ask for changes in the same conversation. Each screen stays editable in your project, even when you switch agents.

[Quick start](#quick-start) · [Example workflow](#your-first-design) · [Engine reference](skills/duka/references/engine.md) · [Troubleshooting](#troubleshooting) · [Live demos](https://duka.regbr.de/#examples)

> [Website](https://duka.regbr.de/) · [Download v0.2.0](https://github.com/Sirkyomi/duka/releases/tag/v0.2.0)

## Quick start

You need a client that can load local skills, run local commands and read and write your project. Image support lets you review screens in chat. The packaged engine includes its runtime.

### 1. Install the skill globally

Use Git and Node.js 22.20+ with npm and npx. Run this in your terminal, choose your agent and restart it.

```sh
npx skills@latest add Sirkyomi/duka --skill duka -g
```

The skill follows `main` and specifies a released engine version. **Migrating from an older setup with `duka-init`?** Remove the retired `duka-init` skill in your agent's skill manager (or run `npx skills remove duka-init -g`) and run the single-skill command above — `/duka` now handles setup and live preview automatically. [Switching from a project installation or a pinned version](docs/installation.md#switch-from-an-older-installation).

[Supported agents](https://github.com/vercel-labs/skills/blob/main/docs/agents.md) include Codex and Claude Code. If your client is missing or you prefer to skip npx, copy the complete [duka skill folder](https://github.com/Sirkyomi/duka/tree/main/skills/duka) to its skills directory. For OpenBot, import the `duka` skill with its scripts and references.

### 2. Open your project and send a prompt in the agent chat

```text
/duka Design a revenue dashboard with an overview and a payments screen. Use fictional data.
```

On the first run, `/duka` automatically detects your system, downloads the matching engine over HTTPS, verifies its SHA-256 checksum before extraction, initializes `.duka/project.json`, renders your screens, and launches the local live preview server (`http://127.0.0.1:<port>`) in the background. No GitHub login is needed. Use macOS on Intel or Apple silicon, Linux x64 with glibc, or Windows x64. You need tar and either curl with sha256sum or shasum on Unix, or PowerShell on Windows.

Subsequent runs reuse the installed engine and project. Send `/duka` without a prompt in an existing project to open the live preview and screen overview directly. If your agent lacks slash commands, ask it to use the `duka` skill.

**Updating later?** Run this in your terminal to update all global skills, including those from other sources.

```sh
npx skills update -g
```

Restart your agent and run `/duka` in the project to load the matching engine. For duka alone, repeat step 1 instead. See the [installation and update guide](docs/installation.md) for project-only updates and offline setup.

Version 0.2.0 writes an interactive offline overview at `.duka/previews/overview.html` with embedded vector previews, zoom and pan instead of PNG overview sheets. Existing screen PNGs and older overview sheets stay in place.

<details>
<summary>Offline installation and manual downloads</summary>

Copy the `skills/duka` folder from the same release. Download your archive and the corresponding `.sha256` file from [v0.2.0](https://github.com/Sirkyomi/duka/releases/tag/v0.2.0).

| Your machine | Artifact |
| --- | --- |
| macOS, Apple silicon | `duka-darwin-arm64.tar.gz` |
| macOS, Intel | `duka-darwin-x64.tar.gz` |
| Windows, x64 | `duka-win32-x64.tar.gz` |
| Linux, x64 with glibc | `duka-linux-x64.tar.gz` |

Keep the `.tar.gz` file and its `.sha256` checksum together in a trusted folder. Set **DUKA_PACKAGES** to that folder's absolute path in your agent's environment.

For a client launched from a terminal, set it in that same terminal first. Replace the example path with your own.

**macOS or Linux**

```sh
export DUKA_PACKAGES="$HOME/Downloads/duka-package"
```

**Windows PowerShell**

```powershell
$env:DUKA_PACKAGES = "$HOME\Downloads\duka-package"
```

For a graphical client, set the variable in its environment and restart it. The installer uses PowerShell and tar on Windows, or sh, tar and sha256sum or shasum on macOS and Linux.

Use only trusted packages. The checksum catches corruption but cannot identify the publisher. Then run `/duka <prompt>` (or `/duka`) in your agent.

</details>

## Your first design

Send one prompt at a time. Names, data and version numbers in this example are illustrative.

**Design** two screens with one navigation component.

```text
/duka Design a revenue dashboard inspired by Apple.com. Create an overview and a payments screen with a shared sidebar. Use fictional data.
```

**Refine** one screen. Inspect the new preview and the design checks before moving on.

```text
/duka On the overview only, smooth the line, highlight June 20 and add a trend to each metric. Compare v1 with v2.
```

![Forma sample showing the original line chart, the refined chart and both screens together](docs/images/workflow.gif)

[Original PNG](website/public/demo/before.png) · [Refined PNG](website/public/demo/after.png) · [Payments PNG](website/public/demo/payments.png) · [Editable overview](website/public/demo/after.duka)

**Review** the whole project. Changing the shared sidebar produces new drafts of the linked screens. Editing a local chart leaves other screens alone.

```text
/duka Show all screens, their latest versions and the versions already approved.
```

**Approve** only the revisions you reviewed. Substitute the actual screen IDs and version numbers. To postpone coding, ask for approval only.

```text
/duka Approve overview v2 and implement only that screen. Leave payments as a draft.
```

The agent reads the saved layout, components and tokens for that version. It implements the screen in your project's stack and compares the result with the approved preview. A later draft does not replace the approved version. Approval is a workflow record, not a permission barrier for other tools.

## Today · Android task list

[Try the interactive web demo](https://duka.regbr.de/#examples) · [Editable duka design](website/public/demo/today.duka) · [Preview](website/public/demo/today.png)

Add a task, check it off, then filter by status. The progress ring updates as you work. Changes stay in this tab until you reset or reload. The downloadable design contains the original five tasks.

## How it works

The **agent** interprets your request. The **skills** describe how to design, review and hand off screens. The **engine** runs locally on demand, applies edits, checks layouts and renders PNG and SVG files. It needs no separate AI key or background server. Your agent's own costs and data-sharing settings still apply.

| Inside `.duka/` | Purpose |
| --- | --- |
| `project.json` | Stable screen IDs, project revision, latest and approved versions |
| `design-system.json` | Named colors, typography, spacing, radii and shadows |
| `components/` | Reusable frames such as a sidebar |
| `screens/` | Current resolved vector documents |
| `previews/` | Interactive `overview.html`, individual PNGs and comparisons |
| `history/` | Editable source, resolved design, preview, SVG and audit per revision |
| `approvals/` | Receipts for exact versions and document hashes |

Keep the entire folder in Git if you want to share the project. Check for sensitive data before committing. Use the engine for changes so the index and history remain consistent. Each write checks the project revision. A stale write fails safely. [See the engine protocol](skills/duka/references/engine.md) for all operations and file limits.

## Migrating older designs

Back up the originals. Find the desired numbered `design.duka` in the old store, or use a standalone file. Ask the agent to import each top-level frame into an unused screen ID. Imported and restored screens start as independent snapshots with their original tokens. Reconnect shared styles deliberately.

The importer handles text and vector layers. It does not import server history, approvals or image layers. Check wrapping and effects after migration. Use the PNG as a visual reference when SVG text layout differs.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| The client ignores the command | Reload the `duka` skill folder, then invoke `/duka` by name. |
| Release unavailable | Check GitHub access or use the offline instructions above. |
| Archive missing or checksum mismatch | Confirm the OS, CPU and folder path. Download a fresh matching pair. Never skip verification. |
| Project revision conflict | Reload the screen list and reconcile edits before retrying. |
| A lock remains after an interruption | Verify no engine process is active. Back up the folder and compare pending changes with Git before recovering a stale lock. |
| A screen cannot be imported | Select a single top-level frame. Check for images, more than 3,000 layers or a side over 4,096 px. |

## Development

Use Node.js 22.14+ and npm in a fresh checkout for the engine. The [website](website/README.md) has its own dependencies and uses Node.js 24.

```sh
npm ci
npm test
npm run pack:engine
```

The package and checksum appear in `dist/`. For a direct smoke test, run the following in a **new scratch directory** after building. Substitute your checkout path.

```sh
node /path/to/duka/dist/duka.mjs init
node /path/to/duka/dist/duka.mjs edit /path/to/duka/examples/dashboard.json
```

Open `.duka/previews/overview.html` in a browser. The file contains every latest view, including drafts, with embedded vector previews and fonts. You can copy it anywhere and open it offline. Select a view, scroll or pinch to zoom, then drag to pan. With the preview focused, use `+`, `-`, `0` (fit) and the arrow keys. Select **Overview** or press Escape to return.

Individual PNGs remain in `.duka/previews/screens/`. Older engines such as v0.1.3 produce PNG overview sheets. Existing sheets stay on disk when the new engine writes the HTML file.

For release maintainers, the approved v0.2.0 tag triggers a draft with the packages. Review them before publication.

## Contributing

Keep changes focused. Include a reproducible example, tests for behavior changes and before/after previews for visual changes. Use fictional data. Run the relevant checks before opening a pull request.

## License

This repository currently has no project-wide license file. Ask the owner before redistributing it. Third-party dependencies and bundled fonts retain their own licenses.
