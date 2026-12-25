<p align="center">
  <img src="../../design-system/mark.svg" width="40" height="40" alt="Duka mark">
</p>

<h1 align="center">Duka Desktop</h1>

<p align="center">
  <strong>v0.8.0 · EN / DE UI · Windows, macOS &amp; Linux</strong><br>
  Native Tauri desktop studio for local UI design with bundled engine, skill, and offline fonts.
</p>

<p align="center">
  <a href="https://github.com/sirkyomi/duka/releases/latest"><strong>Download Windows Installer (v0.8.0)</strong></a> ·
  <a href="https://duka.regbr.de/en/">Website</a> ·
  <a href="../../docs/desktop-roadmap.md">Roadmap</a> ·
  <a href="#development">Build from Source</a>
</p>

<table>
  <tr>
    <th align="center">Live Canvas Streaming</th>
    <th align="center">Inspector, Slider Compare &amp; Export</th>
  </tr>
  <tr>
    <td align="center">
      <picture>
        <source media="(prefers-reduced-motion: reduce)" srcset="../../website/public/media/en/desktop-live-stream-poster.webp">
        <img src="../../website/public/media/en/desktop-live-stream.gif" width="430" alt="Live canvas streaming inside Duka Desktop">
      </picture>
    </td>
    <td align="center">
      <picture>
        <source media="(prefers-reduced-motion: reduce)" srcset="../../website/public/media/en/desktop-inspect-compare-poster.webp">
        <img src="../../website/public/media/en/desktop-inspect-compare.gif" width="430" alt="Inspector, version slider comparison, and export in Duka Desktop">
      </picture>
    </td>
  </tr>
</table>

## Supported agents

| Agent | Default mode (subscription) | Isolated API-key mode |
| :--- | :--- | :--- |
| **Codex** | Local `codex` CLI &amp; browser login (`codex login`) | Explicit key / `DUKA_CODEX` |
| **Claude Code** | Local `claude` login (`--safe-mode`, zero tools) | `ANTHROPIC_API_KEY` (`--bare` disposable profile) |
| **OpenCode** | Local OpenCode profile over ACP (deny-all tools) | `OPENCODE_API_KEY` or `DUKA_OPENCODE_ISOLATED=1` |
| **Google Antigravity** | Local `agy` / `antigravity` ACP (`--sandbox`) | `GEMINI_API_KEY` (disposable `duka-google` profile) |

## Workspace & Editing

The desktop app opens local project folders. Use **New project** to initialize a folder without a .duka directory. Use **Open project** to choose the parent of an existing .duka directory. Select a screen by its title. Click the preview or choose a layer to reference it in the prompt. Click an inline reference to remove it. Enter sends, Shift+Enter adds a line. Each successful edit produces a new engine revision.

Clicking a fully transparent image pixel, unused contain padding or a dash gap selects the layer below. The engine provides an optional one-bit coverage mask in screen coordinates. Masks use row-major order, least significant bit first, up to 16 megapixels per preview (4096²). Layers exceeding the remaining budget use geometry alone. Layers remain selectable in **Layers**. Older revisions without the optional opaqueImages hint compute image coverage on demand.

On reopening a project Duka restores its last viewed screen if available. Only the screen ID is stored in the separate local views folder. This never grants permission to share prior messages. In the version viewer select a different screen under **Other screens** to compare its latest version with the active design. Approval and restore actions are hidden for other screens.

Select an element on the canvas or in **Layers** to see its screen coordinates, size and available style properties. Use the pencil to edit opacity, uniform radius, text size, line height, letter spacing or a single solid fill. The current engine also exposes editable text (up to 8192 characters), local X/Y, fixed dimensions and rotation. The screen root has no geometry controls. Children managed by automatic layout only expose rotation. Local coordinates are relative to the parent. **Save** writes one new version via the engine. A competing edit leaves the open form in place until you dismiss it. Copy unsaved values before closing. Changing a token color sets a local override on the selected element. Locked elements, component instances and style-bound elements remain read-only. Closing the inspector preserves the inline chat reference. Older engines without inspection support show geometry only.

Open **Show versions** in **Chat** or click the version above the canvas. Select an earlier version, then **Compare side by side** (or **Slider compare**) to see it alongside the current design. Previewing does not modify the project. Confirm **Restore** to save an older snapshot as a new version. Restored snapshots are detached from shared components and token changes. Close with Escape or × to return to the same draft.

Select **Approve** in the version viewer and confirm to mark a single version for local handoff. This replaces the previous approval for this screen. New edits leave the approved version available as a separate export in the project menu. No files are published.

Use the project menu to export the displayed screen as PNG, SVG, HTML or JSX. Choose a new filename in the native save dialog. Existing files are never overwritten.

After the first design, the selected agent infers whether to edit the active screen, create another screen or generate a variant. Variants are separate designs with independent history. An ambiguous or missing intent opens a choice before any write. Picking an option sends a second request, which may incur provider charges. Automatic mode uses the displayed screen and, if enabled, its recent conversation to interpret the request. To force a new screen, choose **New screen** from the plus menu or screen title. The next request sends the displayed screen as a visual reference without previous turns. A successful response creates and selects a separate screen. Click the chip to return to automatic mode before sending. Switch screens using their titles.

The desktop start screen lists three recent projects. The project menu shows up to six, excluding the current project. Paths stay in the local Duka data directory (recent.json). Removing a shortcut leaves project files and history untouched. To reconnect a moved folder, use **Open project**, then remove the stale entry.

Drop up to four PNG, JPEG or WebP references into the workspace, paste a screenshot, or use the plus menu. Each file can be up to 1 MiB and 4096 pixels per side. The original bytes, including any metadata, go to the selected provider on send. The host checks them with the engine, uses temporary filenames and removes the temporary directory after the turn. No image is added to the design by attaching it.

## Working across screens

Use the grid icon for up to six current previews per page. Select a card to return to its canvas. Undo and redo (Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z or Ctrl+Y outside text inputs) write new versions without changing previous approvals. Each screen keeps up to 100 undo steps. A new edit clears redo. Shared design-system or component changes form a boundary. Existing projects start tracking undo on their next edit. Engine selection polygons account for nested rotation and rectangular clipping. They approximate curved corners, transparency and arbitrary paths.

## Agent connections

Duka prefers your locally installed CLIs and existing subscriptions. Optional API keys remain supported and switch the adapter into an isolated profile.

Codex uses a native executable from PATH (including resolving npm-installed `codex.cmd` on Windows directly to the native `codex.exe`) or an explicit `DUKA_CODEX` path. When it is missing, the app offers to fetch the pinned platform archive from the npm registry, check its SHA-512 digest, extract the native executable with system tar and validate its version. The browser sign-in runs through `codex login`. Installed files live under `duka/agents`. The bundled Codex model catalog can differ from account entitlements.

OpenCode uses ACP over standard input/output with `opencode` on PATH or an absolute `DUKA_OPENCODE`. Without `OPENCODE_API_KEY` (and without `DUKA_OPENCODE_ISOLATED=1`), it uses your local OpenCode profile and subscriptions while still running in a disposable empty directory with no project path, MCP server or filesystem capability. With `OPENCODE_API_KEY` or `DUKA_OPENCODE_ISOLATED=1`, it uses a fresh temporary profile. Effort is automatic. The adapter requests deny-all permissions, stops on tool requests and accepts only complete JSON responses. This is not an operating-system sandbox. Use trusted agent binaries only.

Claude Code uses a trusted `claude` executable on PATH or an absolute `DUKA_CLAUDE` path. Without `ANTHROPIC_API_KEY`, it uses your existing Claude subscription login (checked via `claude auth status`, with in-app `claude auth login` if signed out) and runs in [CLI print mode](https://code.claude.com/docs/en/cli-reference) with `--safe-mode` (falling back to `--setting-sources ""`), `--disable-slash-commands`, empty tool list, strict MCP configuration and no session persistence. When `ANTHROPIC_API_KEY` is set, it runs with `--bare` and a disposable profile. Other providers' API keys are never passed through. Model aliases and effort options are local defaults.

Google uses Antigravity ACP with `agy` or `antigravity` on PATH or an absolute `DUKA_ANTIGRAVITY` path. Without `GEMINI_API_KEY`, it uses your existing local Google login (with in-app `agy acp --login` when authentication is required) and runs with `--sandbox`, disabled telemetry, no file/terminal capabilities and no MCP servers. When `GEMINI_API_KEY` is set, it switches to the disposable `duka-google` profile and authenticates via `gemini-api-key`. The model and thinking level must both be acknowledged before sending the prompt.

The adapter rejects permission requests, tool calls and unexpected approval modes. This cannot guarantee isolation of an untrusted executable. Use only a trusted CLI. The local Google integration test uses a mock executable covering both subscription and API-key modes. With explicit provider consent and budget, the optional live test is `npm run test:acceptance -- --online Google MODEL EFFORT`.

The first send per project and after switching providers requires confirmation. The active source, tokens, prompt, references and shared skill go to the selected provider. With fewer than four image attachments a follow-up also includes the current screen as a reduced PNG. The original source may contain embedded images. Provider charges may apply. Stop cancels a running generation before the engine write. It does not roll back a committed edit.

The latest 100 successful prompts and replies per project are stored as plain text in the local Duka data directory under history, separate from the project. Images are excluded. Moving or replacing the project directory may detach its history. Use **Clear history** in the chat panel before moving it to remove the local copy. When sending the first request or in **Chat**, you can opt in to sharing up to five recent successful turns for the active screen (12,000 characters total, oldest first). Previous attachments are excluded. This project-wide choice resets when opening a project or clearing history. Previous turns are filtered by provider. Duka resumes local context with permission and starts independent provider sessions. No persistent provider thread is required.

## Components and trust

After opening a project the CLI starter is available under duka/bin/duka (duka.cmd on Windows) in local application data. The command capabilities works outside projects. An explicitly configured external engine must be trusted before launch. Duka checks protocol 1 and required features, then falls back to the bundled runtime on incompatibility. Manual paths take precedence over managed releases. The active original skill is reread for every prompt.

Signed offline updates require building with DUKA_RELEASE_PUBLIC_KEY pointing to an Ed25519 public PEM. No signing key is supplied in this test build. Place immutable release contents under duka/updates/{engine,skill}/<digest>. Use the inventory function in host/releases.mjs to calculate the digest. Supply next.json with a manifest string and its base64 Ed25519 signature. The signed JSON contains kind, protocol (1), positive increasing sequence, target (Node platform-arch for engine or any for skill) and digest. On the next request the host verifies signature, platform, tree and compatibility before atomically updating accepted.json. Invalid candidates leave the last valid selection in use. The private key stays outside the application. This mechanism consumes local release directories. A hosted feed and signed desktop binaries require release infrastructure.

## Development

Use Node 22, Rust and the Tauri 2 prerequisites for the target platform. Build on that platform with a matching Node binary. Set NODE_LICENSE to the Node distribution license when it is not next to the bin folder.

From the repository root run

```sh
npm ci
npm test
cd apps/desktop
npm ci
npm run stage
npm test
npm run build
npm run tauri -- dev
```

For a Linux test package use

```sh
npm run tauri -- build --debug --bundles deb
```

The packaged application includes a runtime, native canvas, fonts and the repository skill. Project open installs the seed under the local data directory in duka/releases, keyed by its content. A compatible runtime folder containing node, duka.mjs and its dependencies may be selected with DUKA_ENGINE_DIR or duka/current in local data. The engine must support the preview command returning PNG and geometry for a particular version. Use DUKA_SKILL_DIR for an explicit skill folder. Without a managed release the host checks ~/.agents/skills/duka, then duka/current/skill and finally the seed. Skill files are read again on every prompt. Project folders do not supply executable paths.

The automated desktop tests use the real engine and substitute deterministic responses for model generation. For manual acceptance, create a project, request a screen, select an element, send an edit, reopen the folder, and verify both versions. Also check edits from an independent CLI and cancellation during generation.

## Local agent acceptance test

After staging the engine, run `npm run test:agents` from this folder on Linux with CODEX_BIN and OPENCODE_BIN set to absolute paths to the native executables. The initial reference run used Codex 0.179.0 and OpenCode 2.6.6. The test uses disposable profiles, a loopback model endpoint and synthetic dashboard data. It simulates Codex login status and model responses. No user login, external inference or project folder is required.

The test drives the desktop host and both native agent processes through creation, a follow-up with a PNG, a forbidden approval operation, cancellation and reopening. It checks the resulting versions, history, image attachment, absence of advertised tools and number of model requests. OpenCode title generation is disabled because the app discards each ACP session and already displays the local history. The test fails if an auxiliary model request reappears. This check covers the local agent bridge, not provider entitlements, remote inference quality or the native window.

## Native package test

Run the packaged executable with `--self-test` to check the native resource lookup and bundled runtime without opening the window. It needs no agent or system Node. The test uses a temporary folder, creates a project, edits it through the standalone engine, refreshes the desktop host and checks a stale write, undo, redo, reopening and PNG export without overwriting an existing file. Exit status zero means all checks completed. Allow room for one temporary runtime installation.

The desktop workflow checks the extracted Linux package, a relocated macOS app and the unpacked Windows NSIS installer. Each job compares every staged host and seed file with the packaged bytes and checks the native canvas module for the runner architecture before running the native self-test. The Windows job does not run the installation wizard. The self-test does not cover the graphical window, a provider login, code signing or an operating-system uninstall.

## Preparing component updates

Build the engine and run the desktop staging step on the intended engine platform. In apps/desktop, run `node prepare-update.mjs prepare skill 1 ./out` or `node prepare-update.mjs prepare engine 1 ./out`. Use a new increasing sequence per component. Each output directory contains its own payload and manifest. Sign the exact bytes of manifest.json using the release operator’s external Ed25519 signing service. Keep the signing key outside the repository and application.

For example, run `node prepare-update.mjs seal ./out/skill-1 signature.bin public.pem` with the raw detached signature and the public key matching the desktop build. Sealing checks the signature, target and file inventory, and refuses to replace an existing next.json. Copy the digest directory first, preserving executable permissions. Publish next.json last by atomic rename inside the component update directory. Never replace accepted.json. This tool prepares offline updates only.

Run `npm run test:updates` after staging. This exercises the staged runtime, two independent releases with an ephemeral signing key, switching the CLI, using new skill content in a synthetic agent request and recovery after tampering. It uses two disposable runtime copies and leaves production keys and user projects untouched.

## Two-turn acceptance

After staging, run `npm run test:acceptance`. The default path uses local fixture responses, the actual host, temporary project storage and the staged engine. It checks version 1, image feedback to the adapter, an isolated text change, unchanged prior artwork and reopening. The workflow never opts into inference.

Only with provider consent and budget, run `npm run test:acceptance -- --online Codex MODEL EFFORT` or `npm run test:acceptance -- --online OpenCode MODEL auto` using an available model ID. The test validates the model selection before generation. It makes up to two generation calls. It sends the staged skill, synthetic login design prompts, generated design data and a preview to the chosen provider. It does not open existing projects or use a personal skill directory. Provider usage and retention policies apply. The test cleans up its own project and local history. A local login check alone does not confirm online entitlement.

## Distribution archives

See the [desktop roadmap](../../docs/desktop-roadmap.md) for the acceptance status. From this directory use `node desktop-manifest.mjs prepare FILE TARGET MANIFEST` on a finalized archive. Supported target forms are linux-x64 (.deb), win32-x64 (.exe) and darwin-arm64 (.dmg), each with either x64 or arm64. Confirm the artifact's platform and version separately. The tool records the specified target and the local Tauri configuration version. It does not derive them from the binary.

Sign the exact manifest bytes, including the final newline, outside this repository with the distribution Ed25519 key. Run `node desktop-manifest.mjs verify FILE TARGET MANIFEST SIGNATURE TRUSTED_PUBLIC_PEM` against the matching source version with a raw detached signature and an independently trusted public key. Never use a disposable test identity to publish releases. Platform signing, notarization and component update signatures are separate steps.

## Opening large screens

The optional engine feature `list-preview` accepts a string `previewId` on `list`. An empty or unknown ID selects the first screen. An empty project returns a null preview. The response includes the latest preview under the same lock as the project revision. Without the option, list output stays unchanged. The desktop host falls back to a separate pinned preview request for previous engines.

Run `node tests/lifecycle.mjs FIRST [SECOND]` with extracted application roots on the target OS. It removes only disposable copies. Without SECOND it tests reinstallation. With two releases it checks upgrading, standalone CLI access, skill retention, index and PNG equality. The destination must support pixel coverage. A transparent image in the original project checks hit testing after upgrade and again via the retained standalone CLI after removal.

After staging, run `npm run benchmark:open`. Use `npm run benchmark:open -- --images` for eight embedded PNGs and 320 text layers. Linux uses GNU time when available. Other platforms and `--timing-only` report null for peak memory. The default fixture creates a temporary screen with 480 text layers. It discards one warmup, measures five CLI reads and reports median elapsed time, the median peak resident size of a single child process, response bytes and a digest. The benchmark excludes window painting. The React handoff test renders a synthetic approved export using the local React runtime and does not execute user documents.

The handoff test compiles Tailwind CSS 3 from a synthetic approved JSX export and checks the generated utilities. To inspect the rendered page, set DUKA_HANDOFF_PREVIEW to an unused absolute HTML filename before running the handoff test. The local synthetic preview embeds three test fonts and compares 18 element boxes with engine coordinates after the fonts finish loading. It also checks a wrapped row at 100, 215 and 320 px. The default export keeps its design width. The preview also exercises adaptive HTML and JSX at 390, 900 and 1200 px and a mixed-width wrapping frame at 100, 215, 221 and 320 px.

For HTML and JSX, pass `"widthMode":"adaptive"` to the engine export command or enable the width option in the project menu. This caps auto-layout frames at the available width. Horizontal wrapping roots can grow taller. Absolute designs scale down proportionally with CSS container units, trigonometric functions and zoom. Keep Tailwind utilities and inline styles enabled in the target. Older browsers may scroll inside the wrapper. Mixed fill items use the solved design shares as flex bases, so reflow can differ from recalculating the document at another width. Open the file at normal browser zoom and check document.documentElement.dataset.result for pass or fail. The exported application still needs the consuming project to supply the fonts.

On Linux, use `node tests/lifecycle.mjs --deb FIRST.deb SECOND.deb` with trusted local builds as a non-root user. This unpacks, upgrades and removes packages in a disposable dpkg root. Host status hooks still apply. The test does not configure dependencies or launch a graphical session.

Duka checks the bundled copy for missing files, type mismatches and truncation. An incomplete copy is kept alongside its replacement. This size check does not authenticate content. Independently signed updates have their own digest and signature checks.

## Interrupted writes and read-only rescue

Stop active writers and keep an untouched backup of the entire project including the hidden .duka directory. A remaining lock may belong to another process. Never remove lock or pending files as a first step. The normal engine refuses to proceed when it finds an unfinished transaction.

In the project menu choose **Recover screen…**, select the stationary backup and choose a screen and version. Pick an empty folder outside the backup. The bundled engine reads the index without locking, checks its fingerprint and verifies the snapshot hash. The active engine imports the screen as version 1 into a fresh project without history, approvals or component links. Failure to read a version leaves the dialog open to try an earlier one.

On a stationary copy, from the project directory, run `node /path/to/engine/rescue.mjs` to list indexed screens. Supply the screen ID and optionally a positive version number to output a single historical design on stdout. The source utility verifies the snapshot against the index before emitting bytes. It does not modify the project or execute transaction instructions. Save successful output in a new file outside the project. Pass the parsed document to the engine import command in a fresh project. The tool requires the original index and compatible history files. It cannot reconstruct missing bytes or recover a full timeline.

### Additional agent checks

After staging, run `npm run test:claude` with DUKA_CLAUDE pointing to the native executable. It uses a dummy key and a loopback model server. Run `node tests/google-acp.mjs` with ANTIGRAVITY_BIN set to an absolute executable to check initialization, the model catalog and model/effort acknowledgement with a dummy credential. The probe stops before sending a prompt. Neither test needs a paid model.

Run `npm run test:acceptance -- --public-dry-run OpenCode opencode/fixture-free auto` to exercise the exact synthetic skill check and both turns without starting the provider. Unexpected references, the temporary project path in the prompt or a model mismatch stop this test before transmission.

The optional network test `npm run test:acceptance -- --public-test OpenCode opencode/nemotron-3.5-super-vl-free auto` uses synthetic instructions and a disposable project. Check provider terms and availability first. Quota errors leave the test incomplete. Do not retry until the provider interval has elapsed.
