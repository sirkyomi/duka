import template from "./overview.html";
import liveTemplate from "./live.html";
import geist from "@fontsource-variable/geist/files/geist-latin-wght-normal.woff2";
import mono from "@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2";
import geistLicense from "../website/public/licenses/geist.txt";
import monoLicense from "../website/public/licenses/ibm-plex-mono.txt";
import lucideLicense from "../website/public/licenses/lucide.txt";

function escapeText(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

// The two banks of curves in the project header use different spans on mobile.
function waves(width, height, span, spread) {
  const paths = Array.from({ length: 13 }, (_, i) => {
    const y = (spread * i) / 12;
    const end = 111 + i * 0.05;
    const left = `M0 ${82 + y} C${span * 0.25} ${18 + y} ${span * 0.66} ${37 + y * 0.4} ${span} ${end}`;
    const right = `M${width - span} ${end} C${width - span * 0.69} ${37 + y * 0.4} ${width - span * 0.26} ${18 + y} ${width} ${82 + y}`;
    return `<path opacity="${0.11 + i / 150}" d="${left} ${right}"/>`;
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" fill="none" stroke="#346DFF">${paths.join("")}</svg>`;
  return Buffer.from(svg).toString("base64");
}

function card({ name, width, height, svg }) {
  return `<button class="card ${height > width ? "portrait" : "landscape"}" data-width="${width}" data-height="${height}">
    <span class="card-heading">
      <span><strong>${escapeText(name)}</strong><span class="meta">${width} × ${height}</span></span>
      <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M7 7h10v10"/><path d="M7 17 17 7"/>
      </svg>
    </span>
    <span class="card-art"><img alt="" src="data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}"></span>
  </button>`;
}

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
    project: escapeText(name),
    count: views.length === 1 ? "1 view" : `${views.length} views`,
    rows: rows.join("\n"),
    geist,
    mono,
    desktop: waves(1200, 170, 492, 39),
    mobile: waves(390, 142, 117, 16),
    licenses: [geistLicense, monoLicense, lucideLicense].join("\n"),
  };
  // Only substitute template fields once. Project text never enters script or CSS.
  return template.replace(/{{(\w+)}}/g, (_, field) => fields[field]);
}

export function liveOverview(name) {
  const fields = {
    project: escapeText(name),
    geist,
    mono,
    desktop: waves(1200, 170, 492, 39),
    mobile: waves(390, 142, 117, 16),
    licenses: [geistLicense, monoLicense, lucideLicense].join("\n"),
  };
  return liveTemplate.replace(/{{(\w+)}}/g, (_, field) => fields[field]);
}
