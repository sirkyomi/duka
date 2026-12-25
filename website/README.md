# Duka Studio Website

<p>
  <a href="https://duka.regbr.de/en/"><strong>duka.regbr.de/en/ (EN)</strong></a> ·
  <a href="https://duka.regbr.de/"><strong>duka.regbr.de (DE)</strong></a>
</p>

<table>
  <tr>
    <th align="center">Duka Desktop Showcase</th>
    <th align="center">Offline <code>overview.html</code> Showcase</th>
  </tr>
  <tr>
    <td align="center">
      <img src="public/media/en/desktop-inspect-compare-poster.webp" width="420" alt="Duka Desktop showcase poster">
    </td>
    <td align="center">
      <img src="public/media/en/offline-overview-poster.webp" width="420" alt="Offline overview.html showcase poster">
    </td>
  </tr>
</table>

Static Astro website built on the shared Duka Studio design system (`../design-system/tokens.css`), matching **Duka Desktop** and the offline **`overview.html`** preview. It showcases both workflows — **with** and **without Duka Desktop** — along with real MP4 videos and looping GIFs captured inside and outside the app.

Zero external runtime requests, zero tracking scripts, and bundled local fonts (`Plus Jakarta Sans`, `IBM Plex Sans`, `IBM Plex Mono`).

## Commands

From `website/` (Node.js 22.23.4+ or 24):

```sh
npm ci
npm run check
npm run build
npm run preview
```

For local editing, run `npm run dev`. German is served at `/` and English at `/en/`.

## Re-recording Workflow Videos & GIFs

Requires the root engine build (`dist/duka.mjs`), local Chromium (Playwright cache or `CHROME_PATH`), and `ffmpeg` on `PATH`:

```sh
npm run record
```

Outputs MP4, GIF, and WebP poster files into `public/media/`:
- `desktop-live-stream.{mp4,gif}` — Real `LiveCanvas` streaming with agent cursor & element highlights
- `desktop-inspect-compare.{mp4,gif}` — Real click-to-context, Inspector, Slider compare, Approve & Export
- `cli-agent-workflow.{mp4,gif}` — Terminal replay backed by real `dist/duka.mjs` engine output
- `offline-overview.{mp4,gif}` — Real `.duka/previews/overview.html` infinite canvas, Views panel & Grid detail

## GitHub Pages

The workflow [../.github/workflows/pages.yml](../.github/workflows/pages.yml) runs `check` and `build` on pull requests and pushes to `main`. Deployment stays gated by the `PUBLISH_PAGES` repository variable (`true`).
