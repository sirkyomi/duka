// Reproducible multi-locale demo recorder for Duka Studio website.
// Generates 4 real MP4 videos, 4 looping GIFs, and 4 WebP posters per locale
// in website/public/media/de/ and website/public/media/en/ using:
//   - real dist/duka.mjs engine
//   - real apps/desktop React UI (localized via duka.language.v1)
//   - real overview.html
//   - local Chromium via CDP (Node built-in WebSocket) + ffmpeg
//
// Usage:
//   node scripts/record-demos.mjs                     (all locales, all clips)
//   node scripts/record-demos.mjs --lang=en           (English only)
//   node scripts/record-demos.mjs --lang=de --only=live
import { spawn, execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = fileURLToPath(new URL(".", import.meta.url));
const websiteRoot = resolve(__dirname, "..");
const repoRoot = resolve(websiteRoot, "..");
const desktopRoot = join(repoRoot, "apps/desktop");
const enginePath = join(repoRoot, "dist/duka.mjs");

const ONLY_ARG =
  process.argv.find((a) => a.startsWith("--only="))?.slice(7) || "";
const LANG_ARG =
  process.argv.find((a) => a.startsWith("--lang="))?.slice(7) || "all";
const shouldRun = (name) => !ONLY_ARG || ONLY_ARG === name;
const targetLocales =
  LANG_ARG === "all" ? ["de", "en"] : [LANG_ARG];

for (const loc of targetLocales) {
  if (loc !== "de" && loc !== "en") {
    throw new Error(`Unsupported --lang=${loc}. Use de, en, or all.`);
  }
}

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  join(
    process.env.LOCALAPPDATA || "",
    "ms-playwright/chromium-1228/chrome-win64/chrome.exe",
  ),
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
].filter(Boolean);

const chromePath = CHROME_CANDIDATES.find((p) => existsSync(p));
if (!chromePath) {
  throw new Error(
    "Chromium binary not found. Set CHROME_PATH or install Playwright Chromium.",
  );
}
if (!existsSync(enginePath)) {
  throw new Error(
    `Engine build missing at ${enginePath}. Run 'npm run build' at repo root.`,
  );
}

const workDir = mkdtempSync(join(tmpdir(), "duka-record-"));
console.log("Work dir:", workDir);
console.log("Chromium:", chromePath);
console.log("Locales:", targetLocales.join(", "));

const LOCALE_COPY = {
  de: {
    htmlLang: "de",
    navOverview: "Übersicht",
    navProjects: "Projekte",
    navInvoices: "Rechnungen",
    navTeam: "Team",
    pageTitle: "Monatsüberblick",
    pageSub: "Beispieldaten · Dezember 2026",
    cta: "Bericht exportieren",
    kpi1Label: "Monatsumsatz",
    kpi1Val: "€48.200",
    kpi1ValV2: "€54.800",
    kpi1Delta: "+13,7 % vs. November",
    kpi2Label: "Aktive Projekte",
    kpi2Delta: "3 vor Abnahme",
    kpi3Label: "Offene Posten",
    kpi3Val: "€4.950",
    kpi3Delta: "1 Position fällig",
    tableTitle: "Aktuelle Rechnungen",
    row1Name: "Alpenbahn Mobilität GmbH",
    row1Amt: "€12.400",
    row1Status: "Bezahlt",
    row2Name: "Nordlicht Energie AG",
    row2Amt: "€4.950",
    row2Status: "Fällig 3d",
    row2StatusV2: "Prüfen",
    row3Name: "Hafenwerk Logistik",
    row3Amt: "€9.800",
    row3Status: "Bezahlt",
    pageTitleV2: "Finanzen & Abnahme",
    mobileItem1: "Alpenbahn Mobilität",
    mobileItem1Val: "€12.400 · Bezahlt",
    mobileItem2: "Nordlicht Energie AG",
    mobileItem2Val: "€4.950 · Prüfen",
    streamPhaseGen: "Entwurf wird erstellt …",
    streamThought:
      "Strukturiere Navigation, KPI-Zeile und Rechnungsliste im Duka-Studio-Raster …",
    streamPhaseRender: "Vorschau wird gerendert …",
    livePrompt:
      "Entwirf ein Finanz-Dashboard für Forma mit KPI-Karten und Rechnungsliste.",
    liveNote:
      "Ich habe den ersten Entwurf „Forma Dashboard“ mit Navigation, drei KPI-Karten und Rechnungsliste erstellt.",
    v1Prompt: "Erstelle das Forma Finanz-Dashboard.",
    v1Note: "Version 1 erstellt.",
    v2Prompt:
      "Setze den Terrakotta-Akzent auf KPI 1 und die aktive Navigation.",
    v2Note: "Version 2 mit klarem Akzent und Delta-Zeilen gespeichert.",
    cliHeader: "Duka CLI (ohne Desktop-App)",
    cliBadge: ".duka/ lokal",
    cliPrompt1: "/duka Entwirf ein Finanz-Dashboard mit KPI-Karten",
    cliOutInit: "→ engine init   .duka/project.json angelegt (Protokoll 1)",
    cliOutEdit: "→ edit          forma-dashboard · v1 · 32 Ebenen · 0 Geometriefehler",
    cliOutPreview: "→ preview       .duka/previews/overview.html (offline, eigenständig)",
    cliOutRev2: "→ revision 2    forma-dashboard · v2 · Delta-Zeilen ergänzt",
    cliOutExport: "✓ Exportiert: FormaDashboard.jsx",
    cliOutExportTail: " · bereit für React + Tailwind",
    screenName: "Forma Dashboard",
    mobileName: "Forma Mobile",
    sidebarName: "Sidebar",
    cardName: "Umsatz Karte",
    tableCardName: "Tabelle Karte",
    kpi1Name: "KPI Umsatz",
    kpi2Name: "KPI Projekte",
    kpi3Name: "KPI Offen",
    ctaName: "Primärbutton",
    ctaLabelName: "Button-Text",
  },
  en: {
    htmlLang: "en",
    navOverview: "Overview",
    navProjects: "Projects",
    navInvoices: "Invoices",
    navTeam: "Team",
    pageTitle: "Monthly Overview",
    pageSub: "Sample data · December 2026",
    cta: "Export Report",
    kpi1Label: "Monthly Revenue",
    kpi1Val: "$48,200",
    kpi1ValV2: "$54,800",
    kpi1Delta: "+13.7% vs. November",
    kpi2Label: "Active Projects",
    kpi2Delta: "3 pending sign-off",
    kpi3Label: "Open Invoices",
    kpi3Val: "$4,950",
    kpi3Delta: "1 item due",
    tableTitle: "Recent Invoices",
    row1Name: "Alpenbahn Mobility GmbH",
    row1Amt: "$12,400",
    row1Status: "Paid",
    row2Name: "Nordlicht Energy AG",
    row2Amt: "$4,950",
    row2Status: "Due 3d",
    row2StatusV2: "Review",
    row3Name: "Hafenwerk Logistics",
    row3Amt: "$9,800",
    row3Status: "Paid",
    pageTitleV2: "Finance & Sign-off",
    mobileItem1: "Alpenbahn Mobility",
    mobileItem1Val: "$12,400 · Paid",
    mobileItem2: "Nordlicht Energy AG",
    mobileItem2Val: "$4,950 · Review",
    streamPhaseGen: "Creating draft…",
    streamThought:
      "Structuring navigation, KPI row, and invoice list on the Duka studio grid…",
    streamPhaseRender: "Rendering preview…",
    livePrompt:
      "Design a finance dashboard for Forma with KPI cards and a recent invoices list.",
    liveNote:
      "Created the initial “Forma Dashboard” draft with sidebar navigation, three KPI cards, and an invoices list.",
    v1Prompt: "Create the Forma finance dashboard.",
    v1Note: "Version 1 created.",
    v2Prompt:
      "Apply the terracotta accent to KPI 1 and the active nav item.",
    v2Note: "Version 2 saved with accent highlights and delta rows.",
    cliHeader: "Duka CLI (without Desktop app)",
    cliBadge: ".duka/ local",
    cliPrompt1: "/duka Design a finance dashboard with KPI cards",
    cliOutInit: "→ engine init   .duka/project.json created (protocol 1)",
    cliOutEdit: "→ edit          forma-dashboard · v1 · 32 layers · 0 geometry issues",
    cliOutPreview: "→ preview       .duka/previews/overview.html (offline, self-contained)",
    cliOutRev2: "→ revision 2    forma-dashboard · v2 · delta rows added",
    cliOutExport: "✓ Exported FormaDashboard.jsx",
    cliOutExportTail: " · ready for React + Tailwind",
    screenName: "Forma Dashboard",
    mobileName: "Forma Mobile",
    sidebarName: "Sidebar",
    cardName: "Revenue Card",
    tableCardName: "Invoices Card",
    kpi1Name: "KPI Revenue",
    kpi2Name: "KPI Projects",
    kpi3Name: "KPI Open",
    ctaName: "Primary Button",
    ctaLabelName: "Button Label",
  },
};

function runEngine(cwd, command, input) {
  const args = [enginePath, command];
  if (input !== undefined) args.push("-");
  const out = execFileSync(process.execPath, args, {
    cwd,
    input: input !== undefined ? JSON.stringify(input) : undefined,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  return JSON.parse(out);
}

function normalizeOps(ops) {
  return ops.map((op) => {
    if (op.op === "update") {
      const patch = { ...(op.changes || op.patch) };
      if (patch.stroke && typeof patch.stroke.width === "number") {
        patch.strokes = [{ type: "solid", color: patch.stroke.color }];
        patch.strokeWidth = patch.stroke.width;
        delete patch.stroke;
      }
      return { op: "update", nodeId: op.id || op.nodeId, patch };
    }
    const node = { ...op.node };
    if (node.stroke === null) delete node.stroke;
    if (node.type === "rect" || node.type === "frame") {
      if (node.stroke && typeof node.stroke.width === "number") {
        node.strokes = [{ type: "solid", color: node.stroke.color }];
        node.strokeWidth = node.stroke.width;
        delete node.stroke;
      }
      if (typeof node.radius === "number") {
        node.cornerRadius = node.radius;
        delete node.radius;
      }
    }
    return {
      op: "insert",
      parentId: op.parentId === null ? "root_main" : op.parentId,
      node,
    };
  });
}

function buildFormaOpsV1(L) {
  return [
    { op: "insert", parentId: null, node: { id: "screen", type: "frame", name: L.screenName, x: 0, y: 0, width: 960, height: 600, fills: [{ type: "solid", color: "#f5f5f2" }], stroke: null, radius: 0, opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "sidebar", type: "rect", name: L.sidebarName, x: 0, y: 0, width: 212, height: 600, fills: [{ type: "solid", color: "#fafaf8" }], stroke: { color: "#dddfd9", width: 1 }, radius: 0, opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "brand-mark", type: "rect", name: "Brand Mark", x: 24, y: 26, width: 18, height: 18, fills: [{ type: "solid", color: "#ff5434" }], stroke: null, radius: 5, opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "brand-name", type: "text", name: "Brand Name", x: 50, y: 23, width: 120, height: 24, content: "Forma", fontFamily: "Plus Jakarta Sans", fontSize: 18, fontWeight: 700, lineHeight: 1.2, letterSpacing: -0.4, textAlign: "left", fills: [{ type: "solid", color: "#1f231f" }], opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "nav-active-bg", type: "rect", name: "Active Nav", x: 16, y: 78, width: 180, height: 36, fills: [{ type: "solid", color: "#e9ebe5" }], stroke: null, radius: 8, opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "nav-1", type: "text", name: `Nav ${L.navOverview}`, x: 30, y: 87, width: 140, height: 18, content: L.navOverview, fontFamily: "IBM Plex Sans", fontSize: 13.5, fontWeight: 600, lineHeight: 1.3, letterSpacing: 0, textAlign: "left", fills: [{ type: "solid", color: "#1f231f" }], opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "nav-2", type: "text", name: `Nav ${L.navProjects}`, x: 30, y: 130, width: 140, height: 18, content: L.navProjects, fontFamily: "IBM Plex Sans", fontSize: 13.5, fontWeight: 500, lineHeight: 1.3, letterSpacing: 0, textAlign: "left", fills: [{ type: "solid", color: "#606560" }], opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "nav-3", type: "text", name: `Nav ${L.navInvoices}`, x: 30, y: 168, width: 140, height: 18, content: L.navInvoices, fontFamily: "IBM Plex Sans", fontSize: 13.5, fontWeight: 500, lineHeight: 1.3, letterSpacing: 0, textAlign: "left", fills: [{ type: "solid", color: "#606560" }], opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "nav-4", type: "text", name: `Nav ${L.navTeam}`, x: 30, y: 206, width: 140, height: 18, content: L.navTeam, fontFamily: "IBM Plex Sans", fontSize: 13.5, fontWeight: 500, lineHeight: 1.3, letterSpacing: 0, textAlign: "left", fills: [{ type: "solid", color: "#606560" }], opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "page-title", type: "text", name: "Page Title", x: 248, y: 36, width: 380, height: 36, content: L.pageTitle, fontFamily: "Plus Jakarta Sans", fontSize: 28, fontWeight: 700, lineHeight: 1.2, letterSpacing: -0.6, textAlign: "left", fills: [{ type: "solid", color: "#1f231f" }], opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "page-sub", type: "text", name: "Subtitle", x: 248, y: 74, width: 360, height: 20, content: L.pageSub, fontFamily: "IBM Plex Sans", fontSize: 13, fontWeight: 400, lineHeight: 1.4, letterSpacing: 0, textAlign: "left", fills: [{ type: "solid", color: "#606560" }], opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "cta-btn", type: "rect", name: L.ctaName, x: 760, y: 42, width: 164, height: 38, fills: [{ type: "solid", color: "#1f231f" }], stroke: null, radius: 10, opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "cta-label", type: "text", name: L.ctaLabelName, x: 774, y: 52, width: 136, height: 18, content: L.cta, fontFamily: "IBM Plex Sans", fontSize: 13, fontWeight: 600, lineHeight: 1.2, letterSpacing: 0, textAlign: "center", fills: [{ type: "solid", color: "#ffffff" }], opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "kpi-1", type: "rect", name: L.kpi1Name, x: 248, y: 120, width: 214, height: 108, fills: [{ type: "solid", color: "#ffffff" }], stroke: { color: "#dddfd9", width: 1 }, radius: 12, opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "kpi-1-lbl", type: "text", name: "KPI 1 Label", x: 268, y: 138, width: 170, height: 18, content: L.kpi1Label, fontFamily: "IBM Plex Sans", fontSize: 12.5, fontWeight: 500, lineHeight: 1.3, letterSpacing: 0, textAlign: "left", fills: [{ type: "solid", color: "#606560" }], opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "kpi-1-val", type: "text", name: "KPI 1 Value", x: 268, y: 162, width: 180, height: 36, content: L.kpi1Val, fontFamily: "Plus Jakarta Sans", fontSize: 28, fontWeight: 700, lineHeight: 1.15, letterSpacing: -0.6, textAlign: "left", fills: [{ type: "solid", color: "#1f231f" }], opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "kpi-2", type: "rect", name: L.kpi2Name, x: 478, y: 120, width: 214, height: 108, fills: [{ type: "solid", color: "#ffffff" }], stroke: { color: "#dddfd9", width: 1 }, radius: 12, opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "kpi-2-lbl", type: "text", name: "KPI 2 Label", x: 498, y: 138, width: 170, height: 18, content: L.kpi2Label, fontFamily: "IBM Plex Sans", fontSize: 12.5, fontWeight: 500, lineHeight: 1.3, letterSpacing: 0, textAlign: "left", fills: [{ type: "solid", color: "#606560" }], opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "kpi-2-val", type: "text", name: "KPI 2 Value", x: 498, y: 162, width: 180, height: 36, content: "14", fontFamily: "Plus Jakarta Sans", fontSize: 28, fontWeight: 700, lineHeight: 1.15, letterSpacing: -0.6, textAlign: "left", fills: [{ type: "solid", color: "#1f231f" }], opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "kpi-3", type: "rect", name: L.kpi3Name, x: 708, y: 120, width: 216, height: 108, fills: [{ type: "solid", color: "#ffffff" }], stroke: { color: "#dddfd9", width: 1 }, radius: 12, opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "kpi-3-lbl", type: "text", name: "KPI 3 Label", x: 728, y: 138, width: 170, height: 18, content: L.kpi3Label, fontFamily: "IBM Plex Sans", fontSize: 12.5, fontWeight: 500, lineHeight: 1.3, letterSpacing: 0, textAlign: "left", fills: [{ type: "solid", color: "#606560" }], opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "kpi-3-val", type: "text", name: "KPI 3 Value", x: 728, y: 162, width: 180, height: 36, content: L.kpi3Val, fontFamily: "Plus Jakarta Sans", fontSize: 28, fontWeight: 700, lineHeight: 1.15, letterSpacing: -0.6, textAlign: "left", fills: [{ type: "solid", color: "#1f231f" }], opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "table-card", type: "rect", name: L.tableCardName, x: 248, y: 252, width: 676, height: 312, fills: [{ type: "solid", color: "#ffffff" }], stroke: { color: "#dddfd9", width: 1 }, radius: 14, opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "table-title", type: "text", name: "Table Title", x: 274, y: 276, width: 300, height: 22, content: L.tableTitle, fontFamily: "Plus Jakarta Sans", fontSize: 16, fontWeight: 700, lineHeight: 1.25, letterSpacing: -0.2, textAlign: "left", fills: [{ type: "solid", color: "#1f231f" }], opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "row-1-sep", type: "rect", name: "Divider 1", x: 274, y: 318, width: 624, height: 1, fills: [{ type: "solid", color: "#e9ebe5" }], stroke: null, radius: 0, opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "row-1-name", type: "text", name: "Row 1 Client", x: 274, y: 342, width: 260, height: 20, content: L.row1Name, fontFamily: "IBM Plex Sans", fontSize: 13.5, fontWeight: 600, lineHeight: 1.35, letterSpacing: 0, textAlign: "left", fills: [{ type: "solid", color: "#1f231f" }], opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "row-1-amt", type: "text", name: "Row 1 Amount", x: 680, y: 342, width: 110, height: 20, content: L.row1Amt, fontFamily: "IBM Plex Mono", fontSize: 13, fontWeight: 500, lineHeight: 1.35, letterSpacing: 0, textAlign: "right", fills: [{ type: "solid", color: "#1f231f" }], opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "row-1-pill", type: "rect", name: "Status 1", x: 814, y: 339, width: 84, height: 24, fills: [{ type: "solid", color: "#e7f4eb" }], stroke: null, radius: 12, opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "row-1-pill-txt", type: "text", name: "Status 1 Text", x: 814, y: 344, width: 84, height: 15, content: L.row1Status, fontFamily: "IBM Plex Sans", fontSize: 11.5, fontWeight: 600, lineHeight: 1.2, letterSpacing: 0, textAlign: "center", fills: [{ type: "solid", color: "#1f6a38" }], opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "row-2-sep", type: "rect", name: "Divider 2", x: 274, y: 386, width: 624, height: 1, fills: [{ type: "solid", color: "#e9ebe5" }], stroke: null, radius: 0, opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "row-2-name", type: "text", name: "Row 2 Client", x: 274, y: 410, width: 260, height: 20, content: L.row2Name, fontFamily: "IBM Plex Sans", fontSize: 13.5, fontWeight: 600, lineHeight: 1.35, letterSpacing: 0, textAlign: "left", fills: [{ type: "solid", color: "#1f231f" }], opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "row-2-amt", type: "text", name: "Row 2 Amount", x: 680, y: 410, width: 110, height: 20, content: L.row2Amt, fontFamily: "IBM Plex Mono", fontSize: 13, fontWeight: 500, lineHeight: 1.35, letterSpacing: 0, textAlign: "right", fills: [{ type: "solid", color: "#1f231f" }], opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "row-2-pill", type: "rect", name: "Status 2", x: 814, y: 407, width: 84, height: 24, fills: [{ type: "solid", color: "#fdf3dc" }], stroke: null, radius: 12, opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "row-2-pill-txt", type: "text", name: "Status 2 Text", x: 814, y: 412, width: 84, height: 15, content: L.row2Status, fontFamily: "IBM Plex Sans", fontSize: 11.5, fontWeight: 600, lineHeight: 1.2, letterSpacing: 0, textAlign: "center", fills: [{ type: "solid", color: "#8a5200" }], opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "row-3-sep", type: "rect", name: "Divider 3", x: 274, y: 454, width: 624, height: 1, fills: [{ type: "solid", color: "#e9ebe5" }], stroke: null, radius: 0, opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "row-3-name", type: "text", name: "Row 3 Client", x: 274, y: 478, width: 260, height: 20, content: L.row3Name, fontFamily: "IBM Plex Sans", fontSize: 13.5, fontWeight: 600, lineHeight: 1.35, letterSpacing: 0, textAlign: "left", fills: [{ type: "solid", color: "#1f231f" }], opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "row-3-amt", type: "text", name: "Row 3 Amount", x: 680, y: 478, width: 110, height: 20, content: L.row3Amt, fontFamily: "IBM Plex Mono", fontSize: 13, fontWeight: 500, lineHeight: 1.35, letterSpacing: 0, textAlign: "right", fills: [{ type: "solid", color: "#1f231f" }], opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "row-3-pill", type: "rect", name: "Status 3", x: 814, y: 475, width: 84, height: 24, fills: [{ type: "solid", color: "#e7f4eb" }], stroke: null, radius: 12, opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "row-3-pill-txt", type: "text", name: "Status 3 Text", x: 814, y: 480, width: 84, height: 15, content: L.row3Status, fontFamily: "IBM Plex Sans", fontSize: 11.5, fontWeight: 600, lineHeight: 1.2, letterSpacing: 0, textAlign: "center", fills: [{ type: "solid", color: "#1f6a38" }], opacity: 1, visible: true, locked: false } },
  ];
}

function buildFormaOpsV2(L) {
  return [
    { op: "update", id: "nav-active-bg", changes: { fills: [{ type: "solid", color: "#fcece7" }], stroke: { color: "#ecc8be", width: 1 } } },
    { op: "update", id: "nav-1", changes: { fills: [{ type: "solid", color: "#a73120" }] } },
    { op: "update", id: "cta-btn", changes: { fills: [{ type: "solid", color: "#a73120" }] } },
    { op: "update", id: "kpi-1", changes: { fills: [{ type: "solid", color: "#ffffff" }], stroke: { color: "#ecc8be", width: 1.5 } } },
    { op: "update", id: "kpi-1-val", changes: { content: L.kpi1ValV2, fills: [{ type: "solid", color: "#a73120" }] } },
    { op: "insert", parentId: "screen", node: { id: "kpi-1-delta", type: "text", name: "KPI 1 Delta", x: 268, y: 198, width: 170, height: 16, content: L.kpi1Delta, fontFamily: "IBM Plex Mono", fontSize: 11, fontWeight: 500, lineHeight: 1.2, letterSpacing: 0, textAlign: "left", fills: [{ type: "solid", color: "#1f6a38" }], opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "kpi-2-delta", type: "text", name: "KPI 2 Delta", x: 498, y: 198, width: 170, height: 16, content: L.kpi2Delta, fontFamily: "IBM Plex Mono", fontSize: 11, fontWeight: 500, lineHeight: 1.2, letterSpacing: 0, textAlign: "left", fills: [{ type: "solid", color: "#606560" }], opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "kpi-3-delta", type: "text", name: "KPI 3 Delta", x: 728, y: 198, width: 170, height: 16, content: L.kpi3Delta, fontFamily: "IBM Plex Mono", fontSize: 11, fontWeight: 500, lineHeight: 1.2, letterSpacing: 0, textAlign: "left", fills: [{ type: "solid", color: "#8a5200" }], opacity: 1, visible: true, locked: false } },
    { op: "update", id: "page-title", changes: { content: L.pageTitleV2 } },
    { op: "update", id: "row-2-pill", changes: { fills: [{ type: "solid", color: "#fcece7" }] } },
    { op: "update", id: "row-2-pill-txt", changes: { content: L.row2StatusV2, fills: [{ type: "solid", color: "#a73120" }] } },
  ];
}

function buildMobileOps(L) {
  return [
    { op: "insert", parentId: null, node: { id: "screen", type: "frame", name: L.mobileName, x: 0, y: 0, width: 390, height: 844, fills: [{ type: "solid", color: "#f5f5f2" }], stroke: null, radius: 0, opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "m-mark", type: "rect", name: "Brand Mark", x: 24, y: 36, width: 18, height: 18, fills: [{ type: "solid", color: "#ff5434" }], stroke: null, radius: 5, opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "m-brand", type: "text", name: "Brand", x: 50, y: 33, width: 120, height: 24, content: "Forma", fontFamily: "Plus Jakarta Sans", fontSize: 18, fontWeight: 700, lineHeight: 1.2, letterSpacing: -0.4, textAlign: "left", fills: [{ type: "solid", color: "#1f231f" }], opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "m-title", type: "text", name: "Title", x: 24, y: 84, width: 342, height: 36, content: L.pageTitle, fontFamily: "Plus Jakarta Sans", fontSize: 28, fontWeight: 700, lineHeight: 1.15, letterSpacing: -0.6, textAlign: "left", fills: [{ type: "solid", color: "#1f231f" }], opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "m-kpi", type: "rect", name: L.cardName, x: 24, y: 144, width: 342, height: 126, fills: [{ type: "solid", color: "#ffffff" }], stroke: { color: "#ecc8be", width: 1.5 }, radius: 14, opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "m-kpi-lbl", type: "text", name: "Label", x: 46, y: 166, width: 240, height: 18, content: L.kpi1Label, fontFamily: "IBM Plex Sans", fontSize: 13, fontWeight: 500, lineHeight: 1.3, letterSpacing: 0, textAlign: "left", fills: [{ type: "solid", color: "#606560" }], opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "m-kpi-val", type: "text", name: "Value", x: 46, y: 192, width: 280, height: 40, content: L.kpi1ValV2, fontFamily: "Plus Jakarta Sans", fontSize: 34, fontWeight: 700, lineHeight: 1.1, letterSpacing: -0.8, textAlign: "left", fills: [{ type: "solid", color: "#a73120" }], opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "m-kpi-delta", type: "text", name: "Delta", x: 46, y: 236, width: 220, height: 18, content: L.kpi1Delta, fontFamily: "IBM Plex Mono", fontSize: 12, fontWeight: 500, lineHeight: 1.2, letterSpacing: 0, textAlign: "left", fills: [{ type: "solid", color: "#1f6a38" }], opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "m-list", type: "rect", name: "List", x: 24, y: 294, width: 342, height: 240, fills: [{ type: "solid", color: "#ffffff" }], stroke: { color: "#dddfd9", width: 1 }, radius: 14, opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "m-item-1", type: "text", name: "Item 1", x: 46, y: 322, width: 220, height: 20, content: L.mobileItem1, fontFamily: "IBM Plex Sans", fontSize: 14, fontWeight: 600, lineHeight: 1.3, letterSpacing: 0, textAlign: "left", fills: [{ type: "solid", color: "#1f231f" }], opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "m-item-1-v", type: "text", name: "Item 1 Val", x: 46, y: 346, width: 220, height: 18, content: L.mobileItem1Val, fontFamily: "IBM Plex Mono", fontSize: 12, fontWeight: 500, lineHeight: 1.3, letterSpacing: 0, textAlign: "left", fills: [{ type: "solid", color: "#1f6a38" }], opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "m-item-2", type: "text", name: "Item 2", x: 46, y: 400, width: 220, height: 20, content: L.mobileItem2, fontFamily: "IBM Plex Sans", fontSize: 14, fontWeight: 600, lineHeight: 1.3, letterSpacing: 0, textAlign: "left", fills: [{ type: "solid", color: "#1f231f" }], opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "m-item-2-v", type: "text", name: "Item 2 Val", x: 46, y: 424, width: 220, height: 18, content: L.mobileItem2Val, fontFamily: "IBM Plex Mono", fontSize: 12, fontWeight: 500, lineHeight: 1.3, letterSpacing: 0, textAlign: "left", fills: [{ type: "solid", color: "#a73120" }], opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "m-cta", type: "rect", name: "Button", x: 24, y: 562, width: 342, height: 46, fills: [{ type: "solid", color: "#a73120" }], stroke: null, radius: 10, opacity: 1, visible: true, locked: false } },
    { op: "insert", parentId: "screen", node: { id: "m-cta-t", type: "text", name: "Button Text", x: 24, y: 576, width: 342, height: 20, content: L.cta, fontFamily: "IBM Plex Sans", fontSize: 14, fontWeight: 600, lineHeight: 1.2, letterSpacing: 0, textAlign: "center", fills: [{ type: "solid", color: "#ffffff" }], opacity: 1, visible: true, locked: false } },
  ];
}

class CDP {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.events = new Map();
  }
  async open() {
    await new Promise((res, rej) => {
      this.ws.addEventListener("open", res, { once: true });
      this.ws.addEventListener("error", rej, { once: true });
    });
    this.ws.addEventListener("message", (evt) => {
      const msg = JSON.parse(evt.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method && this.events.has(msg.method)) {
        for (const fn of this.events.get(msg.method)) fn(msg.params);
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() {
    try {
      this.ws.close();
    } catch {}
  }
}

async function launchChrome(port) {
  const userData = mkdtempSync(join(tmpdir(), "duka-chrome-"));
  const proc = spawn(
    chromePath,
    [
      "--headless=new",
      "--disable-gpu-sandbox",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-extensions",
      "--disable-background-networking",
      "--disable-sync",
      "--window-size=1280,800",
      "--force-device-scale-factor=1",
      "--hide-scrollbars",
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${userData}`,
      "about:blank",
    ],
    { stdio: "ignore" },
  );
  let target;
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      const list = await res.json();
      target = list.find((t) => t.type === "page");
      if (target) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  if (!target) {
    proc.kill();
    throw new Error("Could not connect to Chromium CDP.");
  }
  const cdp = new CDP(target.webSocketDebuggerUrl);
  await cdp.open();
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: 1280,
    height: 800,
    deviceScaleFactor: 1,
    mobile: false,
  });
  return {
    cdp,
    close: async () => {
      cdp.close();
      try {
        proc.kill();
      } catch {}
      await new Promise((r) => setTimeout(r, 400));
      try {
        rmSync(userData, { recursive: true, force: true, maxRetries: 5 });
      } catch {}
    },
  };
}

class Recorder {
  constructor(cdp, locale, name, mediaDir) {
    this.cdp = cdp;
    this.locale = locale;
    this.name = name;
    this.mediaDir = mediaDir;
    this.dir = join(workDir, `frames-${locale}-${name}`);
    mkdirSync(this.dir, { recursive: true });
    this.index = 0;
  }
  async snap(count = 1) {
    const { data } = await this.cdp.send("Page.captureScreenshot", {
      format: "png",
    });
    const buf = Buffer.from(data, "base64");
    for (let i = 0; i < count; i++) {
      const file = join(
        this.dir,
        `f-${String(this.index++).padStart(5, "0")}.png`,
      );
      writeFileSync(file, buf);
    }
  }
  async waitAndSnap(ms, fps = 12) {
    const steps = Math.max(1, Math.round((ms / 1000) * fps));
    const interval = ms / steps;
    for (let i = 0; i < steps; i++) {
      const t0 = Date.now();
      await this.snap(1);
      const elapsed = Date.now() - t0;
      if (elapsed < interval) {
        await new Promise((r) => setTimeout(r, interval - elapsed));
      }
    }
  }
  encode(posterFrame = Math.floor(this.index * 0.55), fps = 12) {
    const mp4 = join(this.mediaDir, `${this.name}.mp4`);
    const gif = join(this.mediaDir, `${this.name}.gif`);
    const poster = join(this.mediaDir, `${this.name}-poster.webp`);
    const palette = join(workDir, `${this.locale}-${this.name}-palette.png`);
    const pattern = join(this.dir, "f-%05d.png");

    execFileSync(
      "ffmpeg",
      [
        "-y",
        "-framerate",
        String(fps),
        "-i",
        pattern,
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-preset",
        "medium",
        "-crf",
        "23",
        "-movflags",
        "+faststart",
        mp4,
      ],
      { stdio: "ignore" },
    );
    execFileSync(
      "ffmpeg",
      [
        "-y",
        "-framerate",
        String(fps),
        "-i",
        pattern,
        "-vf",
        "fps=10,scale=860:-1:flags=lanczos,palettegen=max_colors=128:stats_mode=diff",
        palette,
      ],
      { stdio: "ignore" },
    );
    execFileSync(
      "ffmpeg",
      [
        "-y",
        "-framerate",
        String(fps),
        "-i",
        pattern,
        "-i",
        palette,
        "-lavfi",
        "fps=10,scale=860:-1:flags=lanczos [x]; [x][1:v] paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle",
        gif,
      ],
      { stdio: "ignore" },
    );
    const pIdx = Math.min(this.index - 1, Math.max(0, posterFrame));
    const posterSrc = join(this.dir, `f-${String(pIdx).padStart(5, "0")}.png`);
    execFileSync(
      "ffmpeg",
      [
        "-y",
        "-i",
        posterSrc,
        "-vf",
        "scale=1280:-1:flags=lanczos",
        "-quality",
        "82",
        poster,
      ],
      { stdio: "ignore" },
    );
    console.log(`Encoded [${this.locale}] ${this.name} (${this.index} frames)`);
  }
}

async function mouseMove(cdp, x, y) {
  await cdp.send("Input.dispatchMouseEvent", {
    type: "mouseMoved",
    x,
    y,
    button: "none",
  });
}

async function mouseClick(cdp, x, y) {
  await mouseMove(cdp, x, y);
  await cdp.send("Input.dispatchMouseEvent", {
    type: "mousePressed",
    x,
    y,
    button: "left",
    clickCount: 1,
  });
  await new Promise((r) => setTimeout(r, 40));
  await cdp.send("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    x,
    y,
    button: "left",
    clickCount: 1,
  });
}

async function evalJs(cdp, expression) {
  const { result, exceptionDetails } = await cdp.send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (exceptionDetails) {
    throw new Error(
      `Eval failed: ${exceptionDetails.exception?.description || exceptionDetails.text}`,
    );
  }
  return result?.value;
}

function makeTauriMockScript(payload) {
  return `
(() => {
  const DATA = ${JSON.stringify(payload)};
  localStorage.setItem("duka.language.v1", DATA.locale);
  localStorage.setItem("duka.setupCompleted.v1", "1");
  localStorage.setItem("duka.enabledProviders.v1", JSON.stringify(["Codex", "Claude Code", "Google"]));
  localStorage.setItem("duka.selectedModel.v1", JSON.stringify({ provider: "Codex", modelId: "gpt-6.2-sol", effort: "medium" }));
  localStorage.setItem("duka.panelCollapsed.v1", "0");

  const callbacks = new Map();
  let cbSeq = 1;
  let currentProject = DATA.initialProject;

  function sendChannel(channelRef, msg, end = false) {
    if (typeof channelRef !== "string" || !channelRef.startsWith("__CHANNEL__:")) return;
    const id = Number(channelRef.slice("__CHANNEL__:".length));
    const entry = callbacks.get(id);
    if (!entry) return;
    if (end) entry.fn({ index: entry.seq++, end: true });
    else entry.fn({ index: entry.seq++, message: msg });
  }

  window.isTauri = true;
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main" } },
    transformCallback(fn) {
      const id = cbSeq++;
      callbacks.set(id, { fn, seq: 0 });
      return id;
    },
    unregisterCallback(id) {
      callbacks.delete(id);
    },
    convertFileSrc(path) { return path; },
    async invoke(cmd, args) {
      if (cmd !== "request") return null;
      const { action, data = {}, progress } = args || {};
      const emit = (obj) => sendChannel(progress, "\\u001e" + JSON.stringify(obj));

      if (action === "recent") return [DATA.projectPath];
      if (action === "systemStatus") return DATA.systemStatus;
      if (action === "models") return DATA.models[data.provider] || DATA.models.Codex;
      if (action === "open" || action === "reopen" || action === "create" || action === "refresh") {
        sendChannel(progress, "", true);
        return currentProject;
      }
      if (action === "versionPreview") {
        const v = Number(data.version);
        return DATA.versionPreviews[v] || DATA.versionPreviews[1];
      }
      if (action === "approve") {
        currentProject = {
          ...currentProject,
          revision: currentProject.revision + 1,
          screens: currentProject.screens.map((s) =>
            s.id === data.id ? { ...s, approved: data.version } : s
          ),
        };
        sendChannel(progress, "", true);
        return currentProject;
      }
      if (action === "export") {
        sendChannel(progress, "", true);
        return "Forma-Dashboard-v2." + (data.format || "jsx");
      }
      if (action === "generate") {
        emit({ type: "phase", phase: "generating", label: DATA.streamPhaseGen });
        emit({ type: "thought", text: DATA.streamThought });
        emit({
          type: "stream_init",
          round: 1,
          screenId: "forma-dashboard",
          tokens: DATA.tokens,
          document: null,
          requestedIntent: "new",
        });
        emit({ type: "stream_intent", intent: "new" });
        const ops = DATA.streamOps;
        for (let i = 0; i < ops.length; i++) {
          await new Promise((r) => setTimeout(r, i === 0 ? 120 : 105));
          emit({ type: "stream_op", op: ops[i] });
          emit({ type: "ops", count: i + 1 });
        }
        await new Promise((r) => setTimeout(r, 380));
        emit({ type: "phase", phase: "rendering", label: DATA.streamPhaseRender });
        await new Promise((r) => setTimeout(r, 320));
        emit({
          type: "round_commit",
          png: DATA.afterProject.preview.png,
          width: DATA.afterProject.preview.width,
          height: DATA.afterProject.preview.height,
          version: 1,
          screenId: "forma-dashboard",
        });
        await new Promise((r) => setTimeout(r, 220));
        currentProject = DATA.afterProject;
        sendChannel(progress, "", true);
        return currentProject;
      }
      sendChannel(progress, "", true);
      return null;
    },
  };
})();
`;
}

const commonModels = {
  Codex: [{ id: "gpt-6.2-sol", name: "GPT-6.2 Sol", efforts: ["low", "medium", "high"], standard: "medium", preferred: true }],
  "Claude Code": [{ id: "claude-sonnet-4-6", name: "Sonnet 4.6", efforts: ["low", "medium", "high"], standard: "medium" }],
  Google: [{ id: "gemini-4-neon", name: "Gemini 4 Neon", efforts: ["low", "medium", "high"], standard: "medium" }],
  OpenCode: [{ id: "opencode/fixture-free", name: "OpenCode Free", efforts: ["auto"], standard: "auto" }],
};

const commonSystemStatus = {
  engine: { ready: true, installedInShared: true, protocol: 1, revision: "local", path: "~/.local/share/duka/engine" },
  skill: { bundledReady: true, globalInstalled: true, globalUpToDate: true, referenceCount: 8, globalPath: "~/.agents/skills/duka" },
  cli: { installed: true, path: "~/.local/share/duka/bin/duka" },
  allCoreReady: true,
  providers: {
    Codex: { cliInstalled: true, managedByDuka: false, canAutoInstall: false, installHint: "" },
    "Claude Code": { cliInstalled: true, managedByDuka: false, canAutoInstall: false, installHint: "" },
    Google: { cliInstalled: true, managedByDuka: false, canAutoInstall: false, installHint: "" },
    OpenCode: { cliInstalled: true, managedByDuka: false, canAutoInstall: false, installHint: "" },
  },
};

const viteProc = spawn(
  process.platform === "win32" ? "cmd.exe" : "npx",
  process.platform === "win32"
    ? ["/d", "/s", "/c", "npx vite --host 127.0.0.1 --port 1425 --strictPort"]
    : ["vite", "--host", "127.0.0.1", "--port", "1425", "--strictPort"],
  { cwd: desktopRoot, stdio: "ignore" },
);

async function waitForServer(url) {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Vite server did not respond at ${url}`);
}

async function recordLocale(locale) {
  const L = LOCALE_COPY[locale];
  const mediaDir = join(websiteRoot, "public/media", locale);
  mkdirSync(mediaDir, { recursive: true });

  const projDir = join(workDir, `forma-project-${locale}`);
  mkdirSync(projDir, { recursive: true });
  runEngine(projDir, "init");

  const opsV1 = normalizeOps(buildFormaOpsV1(L));
  const opsV2 = normalizeOps(buildFormaOpsV2(L));
  const opsMobile = normalizeOps(buildMobileOps(L));

  const r1 = runEngine(projDir, "edit", { base: 0, id: "forma-dashboard", operations: opsV1 });
  const previewV1 = runEngine(projDir, "preview", { id: "forma-dashboard", version: 1, format: "svg" });
  const r2 = runEngine(projDir, "edit", { base: r1.revision, id: "forma-dashboard", operations: opsV2 });
  const previewV2 = runEngine(projDir, "preview", { id: "forma-dashboard", version: 2, format: "svg" });
  const r3 = runEngine(projDir, "edit", { base: r2.revision, id: "forma-mobile", operations: opsMobile });
  const previewMobile = runEngine(projDir, "preview", { id: "forma-mobile", version: 1, format: "svg" });
  const readV2 = runEngine(projDir, "read", { id: "forma-dashboard" });
  runEngine(projDir, "approve", { base: r3.revision, id: "forma-dashboard", version: 2, sha256: readV2.sha256 });
  const exportOut = runEngine(projDir, "export", { id: "forma-dashboard", version: 2, format: "jsx", widthMode: "adaptive" });
  const overviewPath = join(projDir, ".duka/previews/overview.html");
  const exportBytes =
    exportOut.content?.length ??
    exportOut.code?.length ??
    exportOut.output?.length ??
    (exportOut.path && existsSync(exportOut.path) ? readFileSync(exportOut.path).length : 0);

  console.log(`Built real engine project [${locale}]`, { revision: r3.revision, exportBytes });

  // DEMO 1: desktop-live-stream
  if (shouldRun("live")) {
    const projectEmpty = {
      name: "Forma Studio",
      id: "forma-studio",
      openedPath: "C:\\Projects\\Forma Studio",
      recent: ["C:\\Projects\\Forma Studio"],
      revision: 0,
      screens: [],
      preview: null,
      previews: {},
      history: [],
    };
    const projectAfter = {
      name: "Forma Studio",
      id: "forma-dashboard",
      openedPath: "C:\\Projects\\Forma Studio",
      recent: ["C:\\Projects\\Forma Studio"],
      revision: 1,
      screens: [{ id: "forma-dashboard", name: L.screenName, version: 1, approved: null, undo: true, redo: false, sha256: "abc123" }],
      preview: { ...previewV1, id: "forma-dashboard", name: L.screenName, version: 1 },
      previews: { "forma-dashboard": { ...previewV1, id: "forma-dashboard", name: L.screenName, version: 1 } },
      history: [
        {
          screen: "forma-dashboard",
          revision: 1,
          provider: "Codex",
          model: "gpt-6.2-sol",
          prompt: L.livePrompt,
          note: L.liveNote,
          operations: opsV1.length,
        },
      ],
    };

    const { cdp, close } = await launchChrome(9331);
    try {
      await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
        source: makeTauriMockScript({
          locale,
          projectPath: "C:\\Projects\\Forma Studio",
          initialProject: projectEmpty,
          afterProject: projectAfter,
          tokens: readV2.tokens || null,
          streamOps: opsV1,
          streamPhaseGen: L.streamPhaseGen,
          streamThought: L.streamThought,
          streamPhaseRender: L.streamPhaseRender,
          versionPreviews: { 1: previewV1, 2: previewV2 },
          models: commonModels,
          systemStatus: commonSystemStatus,
        }),
      });
      await cdp.send("Page.navigate", { url: "http://127.0.0.1:1425/" });
      await new Promise((r) => setTimeout(r, 1200));
      for (let i = 0; i < 20; i++) {
        const clicked = await evalJs(
          cdp,
          `(() => { const btn = document.querySelector('.recents button'); if (btn) { btn.click(); return true; } return false; })()`,
        );
        if (clicked) break;
        await new Promise((r) => setTimeout(r, 200));
      }
      await new Promise((r) => setTimeout(r, 900));

      const rec = new Recorder(cdp, locale, "desktop-live-stream", mediaDir);
      await rec.waitAndSnap(500, 12);
      for (let i = 0; i < L.livePrompt.length; i += 4) {
        const slice = L.livePrompt.slice(0, i);
        await evalJs(
          cdp,
          `(() => {
            const ed = document.querySelector('[contenteditable="true"]');
            if (!ed) return;
            ed.textContent = ${JSON.stringify(slice)};
            ed.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
          })()`,
        );
        await rec.snap(1);
      }
      await evalJs(
        cdp,
        `(() => {
          const ed = document.querySelector('[contenteditable="true"]');
          if (!ed) return;
          ed.textContent = ${JSON.stringify(L.livePrompt)};
          ed.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
        })()`,
      );
      await rec.waitAndSnap(300, 12);
      await evalJs(cdp, `document.querySelector('button.send')?.click()`);
      await rec.waitAndSnap(5400, 12);
      await rec.waitAndSnap(1400, 12);
      rec.encode(Math.floor(rec.index * 0.52), 12);
    } finally {
      await close();
    }
  }

  // DEMO 2: desktop-inspect-compare
  if (shouldRun("inspect")) {
    const projectTwoVersions = {
      name: "Forma Studio",
      id: "forma-dashboard",
      openedPath: "C:\\Projects\\Forma Studio",
      recent: ["C:\\Projects\\Forma Studio"],
      revision: 2,
      screens: [
        { id: "forma-dashboard", name: L.screenName, version: 2, approved: null, undo: true, redo: false, sha256: readV2.sha256 },
        { id: "forma-mobile", name: L.mobileName, version: 1, approved: null, undo: true, redo: false, sha256: "mob123" },
      ],
      preview: { ...previewV2, id: "forma-dashboard", name: L.screenName, version: 2 },
      previews: {
        "forma-dashboard": { ...previewV2, id: "forma-dashboard", name: L.screenName, version: 2 },
        "forma-mobile": { ...previewMobile, id: "forma-mobile", name: L.mobileName, version: 1 },
      },
      history: [
        { screen: "forma-dashboard", revision: 2, provider: "Codex", model: "gpt-6.2-sol", prompt: L.v2Prompt, note: L.v2Note, operations: opsV2.length },
        { screen: "forma-dashboard", revision: 1, provider: "Codex", model: "gpt-6.2-sol", prompt: L.v1Prompt, note: L.v1Note, operations: opsV1.length },
      ],
    };

    const { cdp, close } = await launchChrome(9332);
    try {
      await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
        source: makeTauriMockScript({
          locale,
          projectPath: "C:\\Projects\\Forma Studio",
          initialProject: projectTwoVersions,
          afterProject: projectTwoVersions,
          tokens: readV2.tokens || null,
          streamOps: opsV2,
          streamPhaseGen: L.streamPhaseGen,
          streamThought: L.streamThought,
          streamPhaseRender: L.streamPhaseRender,
          versionPreviews: { 1: previewV1, 2: previewV2 },
          models: commonModels,
          systemStatus: commonSystemStatus,
        }),
      });
      await cdp.send("Page.navigate", { url: "http://127.0.0.1:1425/" });
      await new Promise((r) => setTimeout(r, 1200));
      for (let i = 0; i < 20; i++) {
        const clicked = await evalJs(
          cdp,
          `(() => { const btn = document.querySelector('.recents button'); if (btn) { btn.click(); return true; } return false; })()`,
        );
        if (clicked) break;
        await new Promise((r) => setTimeout(r, 200));
      }
      await new Promise((r) => setTimeout(r, 1100));

      const rec = new Recorder(cdp, locale, "desktop-inspect-compare", mediaDir);
      await rec.waitAndSnap(800, 12);

      const artRect = await evalJs(
        cdp,
        `(() => {
          const art = document.querySelector('.art');
          if (!art) return null;
          const r = art.getBoundingClientRect();
          return { x: r.x, y: r.y, w: r.width, h: r.height };
        })()`,
      );
      if (artRect) {
        const clickX = artRect.x + artRect.w * 0.36;
        const clickY = artRect.y + artRect.h * 0.28;
        await mouseMove(cdp, clickX, clickY);
        await rec.waitAndSnap(350, 12);
        await mouseClick(cdp, clickX, clickY);
        await rec.waitAndSnap(1200, 12);
      }

      // Open VersionPopover and start Slider Compare via language-agnostic selector
      await evalJs(cdp, `document.querySelector('.version-trigger')?.click()`);
      await rec.waitAndSnap(650, 12);
      await evalJs(
        cdp,
        `document.querySelector('.version-popover-action[data-action="slider"]')?.click()`,
      );
      await rec.waitAndSnap(700, 12);

      const sliderBox = await evalJs(
        cdp,
        `(() => {
          const el = document.querySelector('.compare-slider-art');
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return { x: r.x, y: r.y, w: r.width, h: r.height };
        })()`,
      );
      if (sliderBox) {
        const cy = sliderBox.y + sliderBox.h * 0.5;
        const startX = sliderBox.x + sliderBox.w * 0.5;
        await mouseMove(cdp, startX, cy);
        await cdp.send("Input.dispatchMouseEvent", {
          type: "mousePressed",
          x: startX,
          y: cy,
          button: "left",
          clickCount: 1,
        });
        for (const frac of [0.42, 0.32, 0.22, 0.3, 0.45, 0.62, 0.78, 0.64, 0.48]) {
          await mouseMove(cdp, sliderBox.x + sliderBox.w * frac, cy);
          await rec.waitAndSnap(140, 12);
        }
        await cdp.send("Input.dispatchMouseEvent", {
          type: "mouseReleased",
          x: sliderBox.x + sliderBox.w * 0.48,
          y: cy,
          button: "left",
          clickCount: 1,
        });
      }
      await rec.waitAndSnap(500, 12);
      await evalJs(cdp, `document.querySelector('.header-export-btn')?.click()`);
      await rec.waitAndSnap(1400, 12);
      rec.encode(Math.floor(rec.index * 0.58), 12);
    } finally {
      await close();
    }
  }

  // DEMO 3: offline-overview
  if (shouldRun("overview")) {
    const { cdp, close } = await launchChrome(9333);
    try {
      await cdp.send("Page.navigate", { url: pathToFileURL(overviewPath).href });
      await new Promise((r) => setTimeout(r, 900));

      const rec = new Recorder(cdp, locale, "offline-overview", mediaDir);
      await rec.waitAndSnap(800, 12);
      await evalJs(cdp, `document.querySelector('#btn-views-toggle')?.click()`);
      await rec.waitAndSnap(800, 12);
      await evalJs(cdp, `document.querySelectorAll('.view-row')[1]?.click()`);
      await rec.waitAndSnap(1000, 12);
      await evalJs(cdp, `document.querySelectorAll('.view-row')[0]?.click()`);
      await rec.waitAndSnap(800, 12);
      await evalJs(cdp, `document.querySelector('#btn-mode-grid')?.click()`);
      await rec.waitAndSnap(1200, 12);
      await evalJs(cdp, `document.querySelector('.card')?.click()`);
      await rec.waitAndSnap(1200, 12);
      await evalJs(cdp, `document.querySelector('.back')?.click()`);
      await rec.waitAndSnap(700, 12);
      rec.encode(Math.floor(rec.index * 0.25), 12);
    } finally {
      await close();
    }
  }

  // DEMO 4: cli-agent-workflow
  if (shouldRun("cli")) {
    const termHtml = join(workDir, `terminal-${locale}.html`);
    const steps = [
      { kind: "cmd", prompt: "~", text: "npx skills@latest add Sirkyomi/duka --skill duka -g" },
      { kind: "out", text: "✓ Installed skill duka → ~/.agents/skills/duka" },
      { kind: "gap" },
      { kind: "cmd", prompt: "~/forma", text: L.cliPrompt1 },
      { kind: "out", text: L.cliOutInit },
      { kind: "out", text: L.cliOutEdit },
      { kind: "out", text: L.cliOutPreview },
      { kind: "gap" },
      { kind: "cmd", prompt: "~/forma", text: "duka edit forma-dashboard --accent #a73120" },
      { kind: "out", text: L.cliOutRev2 },
      { kind: "out", text: "→ approve       v2 sha256:" + String(readV2.sha256).slice(0, 12) + "… ✓" },
      { kind: "gap" },
      { kind: "cmd", prompt: "~/forma", text: "duka export forma-dashboard --format jsx --width-mode adaptive" },
      { kind: "ok", text: L.cliOutExport + (exportBytes ? " (" + exportBytes + " bytes)" : "") + L.cliOutExportTail },
    ];
    writeFileSync(
      termHtml,
      `<!doctype html>
<html lang="${L.htmlLang}"><head><meta charset="utf-8">
<style>
  *{box-sizing:border-box}
  body{
    margin:0;width:1280px;height:800px;overflow:hidden;
    display:grid;place-items:center;
    font-family:"IBM Plex Sans",system-ui,sans-serif;
    background:radial-gradient(circle at 1px 1px,rgba(31,35,31,0.085) 1px,transparent 0) 0 0/24px 24px,#f2f2ee;
    color:#1f231f;
  }
  .window{
    width:1060px;border-radius:16px;overflow:hidden;
    background:#ffffff;border:1px solid #c4c8bf;
    box-shadow:0 18px 48px rgba(20,26,22,0.12),0 2px 6px rgba(20,26,22,0.05);
  }
  .bar{
    height:48px;padding:0 18px;display:flex;align-items:center;justify-content:space-between;
    background:#fafaf8;border-bottom:1px solid #dddfd9;
  }
  .bar-l{display:flex;align-items:center;gap:10px;font-size:13px;font-weight:600;color:#4e534e}
  .badge{
    display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:99px;
    background:#e7f4eb;color:#1f6a38;font-size:12px;font-weight:600;
  }
  .term{
    padding:28px 32px;min-height:540px;
    font-family:"IBM Plex Mono",Consolas,monospace;font-size:16px;line-height:1.78;
    background:#191c19;color:#e8eae5;
  }
  .line{white-space:pre-wrap;min-height:1.3em}
  .gap{height:14px}
  .prompt{color:#ff785c;font-weight:600;margin-right:10px}
  .cmd{color:#ffffff;font-weight:500}
  .out{color:#a8afa6}
  .ok{color:#86d9a0;font-weight:500}
  .caret{display:inline-block;width:9px;height:1.15em;vertical-align:-3px;background:#ff5434;margin-left:3px}
</style></head>
<body>
  <div class="window">
    <div class="bar">
      <div class="bar-l">
        <svg width="16" height="16" viewBox="0 0 64 64"><path fill="#ff5434" d="M4 4H28Q60 4 60 32Q60 60 28 60H4L24 32Z"/></svg>
        <span>${L.cliHeader}</span>
      </div>
      <div class="badge">${L.cliBadge}</div>
    </div>
    <div class="term" id="t"></div>
  </div>
  <script>
    const t = document.getElementById('t');
    window.__render = (state) => {
      t.innerHTML = '';
      for (const line of state) {
        const div = document.createElement('div');
        if (line.kind === 'gap') { div.className = 'gap'; t.appendChild(div); continue; }
        div.className = 'line';
        if (line.kind === 'cmd') {
          div.innerHTML = '<span class="prompt">' + line.prompt + ' $</span><span class="cmd"></span>' + (line.caret ? '<span class="caret"></span>' : '');
          div.querySelector('.cmd').textContent = line.text;
        } else if (line.kind === 'ok') {
          div.className = 'line ok';
          div.textContent = line.text;
        } else {
          div.className = 'line out';
          div.textContent = line.text;
        }
        t.appendChild(div);
      }
    };
  </script>
</body></html>`,
    );

    const { cdp, close } = await launchChrome(9334);
    try {
      await cdp.send("Page.navigate", { url: pathToFileURL(termHtml).href });
      await new Promise((r) => setTimeout(r, 400));
      const rec = new Recorder(cdp, locale, "cli-agent-workflow", mediaDir);
      const shown = [];
      for (const step of steps) {
        if (step.kind === "gap") {
          shown.push(step);
          await evalJs(cdp, `window.__render(${JSON.stringify(shown)})`);
          await rec.snap(2);
        } else if (step.kind === "cmd") {
          const entry = { kind: "cmd", prompt: step.prompt, text: "", caret: true };
          shown.push(entry);
          for (let i = 0; i < step.text.length; i += 4) {
            entry.text = step.text.slice(0, i);
            await evalJs(cdp, `window.__render(${JSON.stringify(shown)})`);
            await rec.snap(1);
          }
          entry.text = step.text;
          entry.caret = false;
          await evalJs(cdp, `window.__render(${JSON.stringify(shown)})`);
          await rec.snap(4);
        } else {
          shown.push(step);
          await evalJs(cdp, `window.__render(${JSON.stringify(shown)})`);
          await rec.snap(5);
        }
      }
      await rec.waitAndSnap(1400, 12);
      rec.encode(rec.index - 2, 12);
    } finally {
      await close();
    }
  }
}

try {
  await waitForServer("http://127.0.0.1:1425/");
  console.log("Desktop Vite server ready on :1425");
  for (const locale of targetLocales) {
    await recordLocale(locale);
  }
} finally {
  try {
    if (process.platform === "win32") {
      execFileSync("taskkill.exe", ["/T", "/F", "/PID", String(viteProc.pid)], {
        stdio: "ignore",
      });
    } else {
      viteProc.kill();
    }
  } catch {}
  rmSync(workDir, { recursive: true, force: true, maxRetries: 3 });
}

console.log("All requested locale recordings complete!");
