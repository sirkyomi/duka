<p align="center">
  <img src="design-system/mark.svg" width="44" height="44" alt="Duka mark">
</p>

<h1 align="center">duka.</h1>

<p align="center">
  <strong>Local-first UI design studio, vector engine, and agent skill.</strong><br>
  Design, inspect, compare, and export real screens with <strong>Codex</strong>, <strong>Claude Code</strong>, <strong>OpenCode</strong>, and <strong>Google Antigravity</strong> — 100% offline in <code>.duka/</code>.
</p>

<p align="center">
  <a href="https://github.com/sirkyomi/duka/releases/latest"><strong>Download for Windows (v0.8.0)</strong></a> ·
  <a href="https://duka.regbr.de/en/">Live Website</a> (<a href="https://duka.regbr.de/">DE</a>) ·
  <a href="#option-2--cli--agent-skill-no-app-required">Install CLI Skill</a> ·
  <a href="apps/desktop/README.md">Desktop Guide</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="website/public/media/en/desktop-inspect-compare-poster.webp">
    <img src="website/public/media/en/desktop-inspect-compare.gif" width="900" alt="Duka Desktop: click-to-reference elements, live Inspector, Version 1 vs Version 2 slider compare, and adaptive export">
  </picture>
</p>

---

## Same prompt. Different craft.

Both designs below came from the same fleet dispatch brief — one generated directly, the other crafted through Duka's anti-slop skill and deterministic layout engine.

<table>
  <tr>
    <th align="center">Without Duka</th>
    <th align="center">With Duka</th>
  </tr>
  <tr>
    <td align="center">
      <img src="website/public/demo/fleet/without-duka.webp" width="440" alt="Fleet dispatch dashboard generated without Duka">
    </td>
    <td align="center">
      <img src="website/public/demo/fleet/with-duka.webp" width="440" alt="Fleet dispatch dashboard designed with Duka">
    </td>
  </tr>
</table>

<p align="center">
  <a href="https://duka.regbr.de/en/#compare"><strong>Try the interactive slider on duka.regbr.de →</strong></a>
</p>

---

## Two workflows, one local engine

### Option 1 — Duka Desktop (Windows, macOS, Linux)

Download **`Duka_0.8.0_x64-setup.exe`** (with `.sha256` checksum) from the **[latest GitHub Release](https://github.com/sirkyomi/duka/releases/latest)**.

Duka Desktop bundles Node.js, the design engine, the Duka skill, and local fonts (`Plus Jakarta Sans`, `IBM Plex Sans`, `IBM Plex Mono`, `Instrument Serif`). The interface supports **English & German (EN / DE)** and connects directly to your existing local CLI subscriptions (**Codex**, **Claude Code**, **OpenCode**, **Google Antigravity**) or optional API keys.

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="website/public/media/en/desktop-live-stream-poster.webp">
    <img src="website/public/media/en/desktop-live-stream.gif" width="860" alt="Duka Desktop streaming live design operations onto the canvas with agent cursor and element highlights">
  </picture>
</p>

### Option 2 — CLI & Agent Skill (no app required)

Install the skill in any agent that supports skills:

```sh
npx skills@latest add Sirkyomi/duka --skill duka -g
```

Then open your project and run:

```text
/duka Design a finance dashboard with KPI cards and recent invoices
```

<table>
  <tr>
    <th align="center">Terminal &amp; CLI Export</th>
    <th align="center">Offline <code>overview.html</code> Canvas</th>
  </tr>
  <tr>
    <td align="center">
      <picture>
        <source media="(prefers-reduced-motion: reduce)" srcset="website/public/media/en/cli-agent-workflow-poster.webp">
        <img src="website/public/media/en/cli-agent-workflow.gif" width="440" alt="Terminal workflow running the Duka CLI skill, SHA-256 approval, and adaptive JSX export">
      </picture>
    </td>
    <td align="center">
      <picture>
        <source media="(prefers-reduced-motion: reduce)" srcset="website/public/media/en/offline-overview-poster.webp">
        <img src="website/public/media/en/offline-overview.gif" width="440" alt="Offline overview.html infinite canvas with Views sidebar, grid mode, and zoom controls">
      </picture>
    </td>
  </tr>
</table>

---

## Why people switch to Duka

| Feature | What it gives you |
| :--- | :--- |
| **Live Canvas & Click-to-Reference** | Pixel-accurate hit-testing (transparent pixels, rotation & clipping), inline `@element` chips, and up to 4 image attachments per prompt. |
| **Visual Inspector** | Tweak text, position, size, rotation, radius, spacing, opacity, and solid fills directly — every save writes an atomic engine revision. |
| **Version Compare & SHA-256 Approvals** | Slider and side-by-side diffs, 100-step undo/redo, safe rollback, and cryptographic handoff approvals. |
| **Adaptive Code Export** | Export PNG, SVG, HTML, or React + Tailwind JSX with `widthMode: "adaptive"`. |
| **100% Local & Private** | Everything lives in your project's `.duka/` folder — no forced cloud, no telemetry, offline bundled fonts. |

---

## Repository overview

| Path | Description |
| :--- | :--- |
| [`apps/desktop/README.md`](apps/desktop/README.md) | Duka Desktop app (Tauri / Rust / React / TypeScript), agent adapters, security & packaging |
| [`skills/duka/SKILL.md`](skills/duka/SKILL.md) | Agent skill definition and v4 anti-slop craft workflow |
| [`skills/duka/references/engine.md`](skills/duka/references/engine.md) | Engine CLI commands for editing, reviewing, approving, and exporting |
| [`design-system/tokens.css`](design-system/tokens.css) | Shared design tokens unifying Desktop, website, and offline `overview.html` |
| [`website/README.md`](website/README.md) | Static Astro site deployed to [duka.regbr.de/en/](https://duka.regbr.de/en/) |
| [`docs/desktop-roadmap.md`](docs/desktop-roadmap.md) | Acceptance status, platform notes, and desktop roadmap |

---

## Build from source

Use Node.js 22+ and npm (and Rust / Tauri 2 prerequisites for Desktop):

```sh
# 1. Engine (builds dist/duka.mjs and runs schema + engine tests)
npm ci
npm test

# 2. Duka Desktop
cd apps/desktop
npm ci
npm run stage
npm run tauri -- dev

# 3. Website (Node.js 22.23.4+ / 24)
cd ../../website
npm ci
npm run dev
```

From any design project, run the built engine directly:

```sh
node /path/to/duka/dist/duka.mjs init
node /path/to/duka/dist/duka.mjs list
```

---

## License

Duka is licensed under the [MIT License](LICENSE). Third-party dependencies and bundled fonts retain their own licenses (see [website/public/licenses/](website/public/licenses/)).
