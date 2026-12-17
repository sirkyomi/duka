# duka.

![duka. Point. Sketch. Ship live.](website/public/cover.png)

**Point. Sketch. Ship live.** One slash command creates real `.duka` screens and opens live mode automatically. Click any element in your browser, sketch or write feedback, watch your AI agent update the files in place, and build from the exact revision you approve. Each screen stays editable in your project, even when you switch agents.

[Quick start](#quick-start) · [Workflow](#your-first-design) · [What's new in v0.5.1](#whats-new-in-v051) · [Engine reference](skills/duka/references/engine.md) · [Troubleshooting](#troubleshooting)

> [Website](https://duka.regbr.de/) · [Download v0.5.1](https://github.com/Sirkyomi/duka/releases/tag/v0.5.1)

## Quick start

You need a client that can load local skills, run local commands, and read and write your project. Image support lets you review screens directly in chat. The packaged engine includes its own Node.js runtime and bundled fonts.

### 1. Install the skill globally

Use Git and Node.js 22.20+ with npm and npx. Run this in your terminal, choose your agent, and restart it.

```sh
npx skills@latest add Sirkyomi/duka --skill duka -g
```

The skill follows `main` and pins a released engine version (`v0.5.1`). **Migrating from an older two-skill setup?** Remove the retired setup skill in your agent's skill manager (or run `npx skills remove duka-init -g`) and run the single-skill command above — `/duka` now handles setup and live preview automatically. See [switching from an older installation](docs/installation.md#switch-from-an-older-installation).

[Supported agents](https://github.com/vercel-labs/skills/blob/main/docs/agents.md) include Codex and Claude Code. If your client is missing or you prefer to skip `npx`, copy the complete [duka skill folder](https://github.com/Sirkyomi/duka/tree/main/skills/duka) into its skills directory. For OpenBot, import the `duka` skill with its scripts and references.

### 2. Open your project and send a prompt in the agent chat

```text
/duka Design a calm daily task app with a Today view and an Inbox view. Use fictional data.
```

On the first run, `/duka` automatically:

1. Detects your OS and CPU architecture (`macOS` Apple silicon or Intel, `Linux x64` with glibc, or `Windows x64`).
2. Downloads the matching `v0.5.1` engine archive over HTTPS (no GitHub login required) and verifies its SHA-256 checksum before extraction.
3. Initializes `.duka/project.json` in your project.
4. Designs and renders your screens, runs layout/contrast and anti-slop checks, and launches the local live preview server (`http://127.0.0.1:<port>`) in the background.

Subsequent runs reuse the installed engine and project. Send `/duka` without a prompt in an existing project to reopen the live preview and inspect current screen revisions and approvals. If your agent has no slash commands, ask it to use the `duka` skill.

**Updating later?** Run this in your terminal to update all global skills:

```sh
npx skills update -g
```

Restart your agent and run `/duka` in your project to load the matching engine. To update only `duka`, repeat step 1 instead. See the [installation and update guide](docs/installation.md) for project-only installs (`-p`) and offline setups.

<details>
<summary>Offline installation and manual downloads</summary>

Copy the `skills/duka` folder from the same release. Download your archive and its matching `.sha256` file from [v0.5.1](https://github.com/Sirkyomi/duka/releases/tag/v0.5.1).

| Your machine | Artifact |
| --- | --- |
| macOS, Apple silicon | `duka-darwin-arm64.tar.gz` |
| macOS, Intel | `duka-darwin-x64.tar.gz` |
| Windows, x64 | `duka-win32-x64.tar.gz` |
| Linux, x64 with glibc | `duka-linux-x64.tar.gz` |

Keep the `.tar.gz` archive and its `.sha256` checksum together in a trusted folder. Set `DUKA_PACKAGES` to that folder's absolute path in your agent's environment.

**macOS or Linux**

```sh
export DUKA_PACKAGES="$HOME/Downloads/duka-package"
```

**Windows PowerShell**

```powershell
$env:DUKA_PACKAGES = "$HOME\Downloads\duka-package"
```

For a graphical client, set the variable in its environment and restart it. The installer uses `sh`, `tar`, and `sha256sum` or `shasum` on macOS and Linux, or PowerShell and `tar` on Windows. Use only trusted packages — the checksum catches corruption, not publisher identity. Then run `/duka <prompt>` (or `/duka`) in your agent.

</details>

## What's new in v0.5.1

- **Original comparison & `Accept` guard in review:** Adds `beforeView` snapshots to `GET /api/state` and browser SSE (omitted from `pending.json`, agent SSE, and POST responses) and places an **`Orig`** tab on the left of the review bar (`Orig | V1` for single-variant reviews, `Orig | V1`–`V4` for multi-variant reviews). Viewing `Orig` displays the full pre-edit screen (`Original (before edit)`) and disables **Accept** (`Pick a variant or Discard`) while keeping **Discard** active.
- **Toggleable `Compare` before/after slider:** Overlays the original (left) and active variant (right) with a draggable divider and handle starting at `50%`, supporting mouse, touch, and keyboard controls (`ArrowLeft`/`ArrowRight`/`Home`/`End`, with focus handed to the handle on pointer down). Uses `clip-path` top-left alignment with an opaque white backing on the original side so mismatched sizes never stretch or bleed through, and updates live when switching variants.
- **Full-viewport detail view & slim 44px header:** Removes the `1200px` max-width cap and tall vertical deduction in the live detail view so screens fill nearly `100vw` × `100dvh`. Replaces the detail header with a slim 44px bar showing only Overview, title, and dimensions (no `agent ready` / `no agent` pill in detail view; Overview and the `Copy for chat` fallback remain unchanged).
- **Floating dock & `Shift` pass-through mode:** Floats both the bottom tool dock and review bar over the preview across `1440px`, `760px`, and `390px` viewports (with bottom scroll padding and the mobile feedback bottom sheet stacked above the dock). Holding **`Shift`** outside text inputs (or dragging a sketch stroke underneath) fades the floating overlay to pass-through mode (`opacity: 0.18`, `pointer-events: none`) so elements underneath stay directly selectable, resetting cleanly on `keyup`, `blur`, `visibilitychange`, `pointerup`, and `focusin`.

## Your first design

Send one prompt at a time. Names, data, and revision numbers below are illustrative.

### 1. Design with `/duka <prompt>`

```text
/duka Design a revenue dashboard with an overview and a payments screen sharing one sidebar. Use fictional data.
```

The agent commits to an Art Direction brief, creates the screens and shared components, runs the technical and anti-slop review, and shares your local live preview URL (`http://127.0.0.1:<port>`) plus the offline `.duka/previews/overview.html`.

### 2. Point, sketch, and watch it update live

Open the local live URL in your browser:

- **Point** at any component (for example `#progress_strip`) to inspect its bounds and tokens.
- **Sketch** an arrow or write a short note right on the canvas (for example `"Make bar thicker & show 40%"`) and send it to your local agent.
- **Ship live** as the agent generates the new revision in place with a live scanning overlay, shows the diff, and lets you **Restore** or **Accept** cleanly.

![Live duka workflow: /duka prompt, sketch note, generating scan-beam, and live diff](docs/images/workflow.gif)

You can see this full loop in action on [duka.regbr.de](https://duka.regbr.de/).

### 3. Refine and compare in chat

You can also iterate directly in chat at any time:

```text
/duka On the overview only, smooth the line, highlight June 20, and add a trend to each metric. Compare v1 with v2.
```

Sample artifacts from the repo: [Original PNG](website/public/demo/before.png) · [Refined PNG](website/public/demo/after.png) · [Payments PNG](website/public/demo/payments.png) · [Editable overview `.duka`](website/public/demo/after.duka) · [Today sample `.duka`](website/public/demo/today.duka) ([PNG](website/public/demo/today.png))

### 4. Review, approve, and implement

```text
/duka Show all screens, their latest versions, and the versions already approved.
```

Changing a shared component produces new drafts of linked screens while local edits leave other screens untouched. When a revision looks right, approve only the version you reviewed:

```text
/duka Approve overview v2 and implement only that screen. Leave payments as a draft.
```

The agent reads the saved geometry, shared components, and design tokens for that exact revision, implements the screen in your project's stack, and verifies the rendered result against the approved preview. A later draft never overwrites an approved revision.

## How it works

The **agent** interprets your prompt and live feedback. The **skill** (`skills/duka/`) defines the art direction, anti-slop rules, layout review, and implementation handoff. The **engine** runs locally on your machine, applies edits, audits contrast and layout, renders PNG/SVG/`overview.html`, and serves the local live preview on `127.0.0.1`. It requires no separate AI key or cloud account; your agent's own model and privacy settings apply.

| Inside `.duka/` | Purpose |
| --- | --- |
| `project.json` | Stable screen IDs, project revision, latest and approved versions |
| `design-system.json` | Named colors, typography, spacing, radii, and shadows |
| `components/` | Reusable frames such as a shared sidebar or header |
| `screens/` | Current resolved vector documents |
| `previews/` | Interactive offline `overview.html`, individual PNGs, and comparisons |
| `history/` | Editable source, resolved design, PNG, SVG, and audit per revision |
| `approvals/` | Receipts pinning exact versions and document hashes |
| `live/` | Local live preview server state, feedback queue, and `server.log` |

Commit `.duka/` to Git to share editable designs with your team (excluding runtime logs if preferred, and always check for sensitive data before committing). Always modify designs through the engine so the index, history, and revision locks stay consistent. [See the engine protocol](skills/duka/references/engine.md) for all operations and file limits.

## Migrating older designs

Back up the originals first. Locate the desired `design.duka` file and ask `/duka` to import each top-level frame into an unused screen ID. Imported and restored screens start as independent snapshots with their original tokens; reconnect shared styles deliberately.

The importer handles text and vector layers and does not import server history, approvals, or bitmap image layers. Check text wrapping and effects after migration and keep the original PNG as visual reference where needed.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| The client ignores `/duka` | Reload the `duka` skill folder, remove any retired `duka-init` copy, then invoke `/duka`. |
| Live preview shows `no agent` or **Copy for chat** | Your agent is not currently running a background `live-wait` listener (for example after a 30-minute idle timeout or in a client without reactive background tasks). Run `/duka` again to reattach, or click **Copy for chat**, paste into your agent chat, and keep the tab open so `Accept` / `Discard` appears automatically after the edit. |
| Live preview does not open or connect | Check `.duka/live/server.log` for the bound `http://127.0.0.1:<port>` URL or run `/duka` again to restart the background server on a free port. |
| Release unavailable | Check GitHub connectivity or use the offline `DUKA_PACKAGES` instructions above. |
| Archive missing or checksum mismatch | Confirm OS, CPU, and folder path. Download a fresh matching `.tar.gz` + `.sha256` pair. Never skip verification. |
| Project revision conflict | Reload the screen list and reconcile edits before retrying. |
| A lock remains after an interruption | Verify no engine process is running, back up `.duka/`, and compare pending changes with Git before clearing a stale lock. |
| A screen cannot be imported | Select a single top-level frame without bitmap images, under 3,000 layers and 4,096 px per side. |

## Development

Use Node.js 22.14+ and npm for the engine. The [website](website/README.md) uses Astro 7 and Node.js 24.

```sh
npm ci
npm test
npm run pack:engine
```

The packaged archive and `.sha256` checksum are written to `dist/`. For a direct developer smoke test in a **new scratch directory** (using the internal engine subcommands):

```sh
node /path/to/duka/dist/duka.mjs init
node /path/to/duka/dist/duka.mjs edit /path/to/duka/examples/dashboard.json
```

Open `.duka/previews/overview.html` in a browser to inspect embedded vector previews and bundled fonts offline (zoom, pan, `+`/`-`/`0`, arrow keys, `Escape` to return to overview). Individual PNGs are written to `.duka/previews/screens/`.

For release maintainers: pushing the approved `v0.5.1` tag after merging to `main` triggers `.github/workflows/ci.yml` (`Engine/release`), which builds the platform packages and creates a GitHub draft release for final review and publication.

## Contributing

Keep changes focused. Include a reproducible example, tests for behavior changes, and before/after previews for visual changes. Use fictional data and run the relevant checks before opening a pull request.

## License

This repository currently has no project-wide license file. Ask the owner before redistributing it. Third-party dependencies and bundled fonts retain their own licenses (see [website/public/licenses/](website/public/licenses/)).
