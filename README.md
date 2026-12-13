# duka.

![Design first. Code second. Two skills and one local engine.](website/public/cover.png)

**Design screens with your AI agent and build from the version you approve.** Describe an interface, look at the previews and ask for changes in the same conversation. Each screen stays editable in your project, even when you switch agents.

[Quick start](#quick-start) · [Example workflow](#your-first-design) · [Engine reference](skills/duka/references/engine.md) · [Troubleshooting](#troubleshooting) · [Website](website/README.md)

> [Website](https://duka.regbr.de/) · [Download v0.1.0](https://github.com/Sirkyomi/duka/releases/tag/v0.1.0)

## Quick start

You need a client that can load local skills, run local commands and read and write your project. Image support lets you review screens in chat. The packaged engine includes its runtime.

### 1. Install the two skills

Copy the complete [duka-init](https://github.com/Sirkyomi/duka/tree/v0.1.0/skills/duka-init) and [duka](https://github.com/Sirkyomi/duka/tree/v0.1.0/skills/duka) folders from `v0.1.0` into the skills location used by your client. Keep the scripts and references inside each folder. Reload skills if necessary.

### 2. Get the engine

Download your archive and the corresponding `.sha256` file from [v0.1.0](https://github.com/Sirkyomi/duka/releases/tag/v0.1.0).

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

<details>
<summary>Automatic download using GitHub CLI</summary>

Leave DUKA_PACKAGES unset and make sure the GitHub CLI is authenticated with read access to [Releases](https://github.com/Sirkyomi/duka/releases). The setup skill downloads the matching package, compares its checksum and runs a rendering test. Only use artifacts from a trusted source. A matching checksum alone does not establish who built the archive.

</details>

#### Switching from a preview build

Use both skills from this release. Update `DUKA_PACKAGES` or unset it for automatic installation. The installer uses a version-specific folder. Keep the project’s `.duka/` folder intact and verify your screens after reopening the project.

### 3. Open your project

Run this in your agent's **chat** from the project root.

```text
/duka-init
```

The first run installs the engine in your user directory and creates `.duka/project.json`. Running it again reopens the existing project. With a client that has no slash commands, say “Use the duka-init skill in this project.” The design skill can also request setup on first use.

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

## How it works

The **agent** interprets your request. The **skills** describe how to design, review and hand off screens. The **engine** runs locally on demand, applies edits, checks layouts and renders PNG and SVG files. It needs no separate AI key or background server. Your agent's own costs and data-sharing settings still apply.

| Inside `.duka/` | Purpose |
| --- | --- |
| `project.json` | Stable screen IDs, project revision, latest and approved versions |
| `design-system.json` | Named colors, typography, spacing, radii and shadows |
| `components/` | Reusable frames such as a sidebar |
| `screens/` | Current resolved vector documents |
| `previews/` | Overviews, individual screen previews and comparisons |
| `history/` | Editable source, resolved design, preview, SVG and audit per revision |
| `approvals/` | Receipts for exact versions and document hashes |

Keep the entire folder in Git if you want to share the project. Check for sensitive data before committing. Use the engine for changes so the index and history remain consistent. Each write checks the project revision. A stale write fails safely. [See the engine protocol](skills/duka/references/engine.md) for all operations and file limits.

## Migrating older designs

Back up the originals. Find the desired numbered `design.duka` in the old store, or use a standalone file. Ask the agent to import each top-level frame into an unused screen ID. Imported and restored screens start as independent snapshots with their original tokens. Reconnect shared styles deliberately.

The importer handles text and vector layers. It does not import server history, approvals or image layers. Check wrapping and effects after migration. Use the PNG as a visual reference when SVG text layout differs.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| The client ignores the command | Reload both skill folders, then invoke the skill by name. |
| Release unavailable | Check GitHub access or use the local package from step 2. |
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

Open `.duka/previews/overview.png` to see the result. For release maintainers, the approved v0.1.0 tag triggers a draft with the packages. Review them before publication.

## Contributing

Keep changes focused. Include a reproducible example, tests for behavior changes and before/after previews for visual changes. Use fictional data. Run the relevant checks before opening a pull request.

## License

This repository currently has no project-wide license file. Ask the owner before redistributing it. Third-party dependencies and bundled fonts retain their own licenses.
