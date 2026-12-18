# Technical reference

[Back to the README](../README.md)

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

Commit `.duka/` to Git to share editable designs with your team (excluding runtime logs if preferred, and always check for sensitive data before committing). Always modify designs through the engine so the index, history, and revision locks stay consistent. [See the engine protocol](../skills/duka/references/engine.md) for all operations and file limits.

## Migrating older designs

Back up the originals first. Locate the desired `design.duka` file and ask `/duka` to import each top-level frame into an unused screen ID. Imported and restored screens start as independent snapshots with their original tokens; reconnect shared styles deliberately.

The importer handles text, vector, and embedded raster image layers (`data:image/(png|jpeg|webp|gif);base64,...`, up to 1 MB per image / 4 MB per screen) and does not import server history, approvals, or external image URLs. Check text wrapping and effects after migration and keep the original PNG as visual reference where needed.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| The client ignores `/duka` | Reload the `duka` skill folder, remove any retired `duka-init` copy, then invoke `/duka`. |
| Live preview shows **Copy for chat** | Your agent is not currently running a background `live-wait` listener (for example after a 30-minute idle timeout or in a client without reactive background tasks). Run `/duka` again to reattach, or click **Copy for chat**, paste into your agent chat, and keep the tab open so `Accept` / `Discard` appears automatically after the edit. |
| Live preview does not open or connect | Check `.duka/live/server.log` for the bound `http://127.0.0.1:<port>` URL or run `/duka` again to restart the background server on a free port. |
| Release unavailable | Check GitHub connectivity or use the [offline installation instructions](installation.md#offline-installation-and-manual-downloads). |
| Archive missing or checksum mismatch | Confirm OS, CPU, and folder path. Download a fresh matching `.tar.gz` + `.sha256` pair. Never skip verification. |
| Project revision conflict | Reload the screen list and reconcile edits before retrying. |
| A lock remains after an interruption | Verify no engine process is running, back up `.duka/`, and compare pending changes with Git before clearing a stale lock. |
| A screen cannot be imported | Select a single top-level frame with only embedded `data:image/(png|jpeg|webp|gif);base64,...` images (<= 1 MB each, <= 4 MB total, no external URLs), under 3,000 layers and 4,096 px per side. |

## Development

Use Node.js 22.14+ and npm for the engine. The [website](../website/README.md) uses Astro 7 and Node.js 24.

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

For release maintainers: pushing the approved release tag after merging to `main` triggers `.github/workflows/ci.yml` (`Engine/release`), which builds the platform packages and creates a GitHub draft release for final review and publication.

## Contributing

Keep changes focused. Include a reproducible example, tests for behavior changes, and before/after previews for visual changes. Use fictional data and run the relevant checks before opening a pull request.
