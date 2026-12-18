# duka. website

This static Astro site demonstrates the engine using a fictional Forma project. It needs no API, server-side runtime, tracking scripts or external font requests. Sample documents, images and the social card are in public/. Everything in that directory is included in the deployed artifact.

## Preview

From this directory, use Node.js 24 with npm.

```sh
npm ci
npm run check
npm run build
npm run preview
```

Visit the printed server address. For live editing run `npm run dev`. Check the automatic Select, Sketch and Review cycle, pause and manual selection, video playback, copy buttons and reduced motion. Check narrow and wide layouts.

## GitHub Pages

The [workflow](../.github/workflows/pages.yml) builds and checks the site on pull requests, pushes to main and manual runs. **Publication is off by default.** Pull requests never deploy.

1. Confirm Pages access for this repository and account. Decide on visibility before enabling hosting. Private repository contents and published site visibility are separate concerns. Review every file under public/ and all links first.
2. In repository settings choose GitHub Actions as the Pages source. Keep the environment restricted to main.
3. After the site changes land on main and publication is authorized, set the repository Actions variable PUBLISH_PAGES to true and run the Website workflow on main. Future main pushes will deploy automatically while the variable remains true.
4. Verify the deployment URL, assets, social preview, downloads and links. Setting the variable to false stops future automatic deployments. It does not remove a published site.

The configuration targets https://duka.regbr.de/. Adjust site and base in astro.config.mjs together if the repository moves or a custom domain is used. The client bundles local Plus Jakarta Sans, IBM Plex Sans and IBM Plex Mono font files, with license files in public/licenses/.
