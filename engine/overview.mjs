import template from "./overview.html";
import liveTemplate from "./live.html";
import sans400 from "@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-400-normal.woff2";
import sans500 from "@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-500-normal.woff2";
import sans600 from "@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-600-normal.woff2";
import sans700 from "@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-700-normal.woff2";
import mono400 from "@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2";
import mono600 from "@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-600-normal.woff2";
import sansLicense from "../website/public/licenses/ibm-plex-sans.txt";
import monoLicense from "../website/public/licenses/ibm-plex-mono.txt";
import lucideLicense from "../website/public/licenses/lucide.txt";

function escapeText(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function card({ name, width, height, svg, version }) {
  const versionAttr = Number.isInteger(version) && version > 0 ? ` data-version="v${version}"` : "";
  return `<button class="card ${height > width ? "portrait" : "landscape"}" data-width="${width}" data-height="${height}"${versionAttr}>
    <span class="card-heading">
      <span><strong>${escapeText(name)}</strong><span class="meta">${width} x ${height}</span></span>
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M7 7h10v10"/><path d="M7 17 17 7"/>
      </svg>
    </span>
    <span class="card-art"><img alt="" src="data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}"></span>
  </button>`;
}

const fontFields = {
  sans400,
  sans500,
  sans600,
  sans700,
  mono400,
  mono600,
  licenses: [sansLicense, monoLicense, lucideLicense].join("\n"),
};

export function overview(name, views) {
  const rows = [];
  for (let i = 0; i < views.length; i += 2) {
    rows.push(
      `<div class="row">${views
        .slice(i, i + 2)
        .map(card)
        .join("\n")}</div>`,
    );
  }
  const fields = {
    ...fontFields,
    project: escapeText(name),
    count: views.length === 1 ? "1 view" : `${views.length} views`,
    rows: rows.join("\n"),
  };
  // Only substitute template fields once. Project text never enters script or CSS.
  return template.replace(/{{(\w+)}}/g, (_, field) => fields[field]);
}

export function liveOverview(name) {
  const fields = {
    ...fontFields,
    project: escapeText(name),
  };
  return liveTemplate.replace(/{{(\w+)}}/g, (_, field) => fields[field]);
}
