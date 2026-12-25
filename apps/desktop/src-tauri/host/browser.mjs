import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { createServer as createNetServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";
import { killProcessTree } from "./cli.mjs";
import { findBrowser, isPublicUrl } from "./webreference.mjs";

const MAX_IMAGE_BYTES = 1024 * 1024;
const MAX_BASE64_DATA_URL_LENGTH = 1_400_000;
const MAX_RAW_ASSET_BYTES = 4 * 1024 * 1024;
const MAX_STORED_ASSETS = 30;
const MAX_PAGE_ASSETS = 12;
const BROWSER_START_TIMEOUT_MS = 10_000;
const PAGE_LOAD_TIMEOUT_MS = 12_000;
const SETTLE_MS = 900;
const FRAME_THROTTLE_MS = 90;
const ASSET_FETCH_TIMEOUT_MS = 8_000;
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36";

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = createNetServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      server.close(() => resolve(port));
    });
  });
}

function sleep(ms, signal) {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function detectImageMime(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 3) return null;
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  if (buffer.length >= 6) {
    const header = buffer.toString("ascii", 0, 6);
    if (header === "GIF87a" || header === "GIF89a") return "image/gif";
  }
  if (
    buffer.length >= 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "image/webp";
  }
  const head = buffer.subarray(0, 256).toString("utf8").trimStart();
  if (head.startsWith("<svg") || (head.startsWith("<?xml") && head.includes("<svg"))) {
    return "image/svg+xml";
  }
  return null;
}

export function normalizeNavigationUrl(raw, { allowLocal = false } = {}) {
  const input = typeof raw === "string" ? raw.trim() : "";
  if (!input) throw Error("Bitte eine URL oder einen Suchbegriff eingeben.");

  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(input);
  if (hasScheme && !/^https?:\/\//i.test(input)) {
    throw Error("Nur HTTP- und HTTPS-Adressen werden unterstützt.");
  }

  if (
    !hasScheme &&
    (input.includes(" ") ||
      (!input.includes(".") &&
        !/^localhost(:\d+)?(\/|$)/i.test(input)))
  ) {
    return `https://html.duckduckgo.com/html/?q=${encodeURIComponent(input)}`;
  }

  let candidate = input;
  if (!hasScheme) {
    const isLocalHost = /^(localhost|127\.0\.0\.1|\[\:\:1\])(:\d+)?(\/|$)/i.test(
      input,
    );
    candidate = (isLocalHost ? "http://" : "https://") + input;
  }

  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    throw Error("Ungültige URL.");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw Error("Nur HTTP- und HTTPS-Adressen werden unterstützt.");
  }
  if (!allowLocal && !isPublicUrl(parsed.toString())) {
    throw Error("Lokale oder private URLs sind im Browser deaktiviert.");
  }
  return parsed.toString();
}

async function readLimitedBuffer(response, maxBytes) {
  const reader = response.body?.getReader();
  if (!reader) {
    const ab = await response.arrayBuffer();
    if (ab.byteLength > maxBytes) throw Error("Datei zu groß.");
    return Buffer.from(ab);
  }
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      throw Error("Datei zu groß.");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

const SNAPSHOT_SCRIPT = `(() => {
  const cs = (el) => el ? getComputedStyle(el) : null;
  const pick = (s, keys) => {
    if (!s) return undefined;
    const out = {};
    for (const k of keys) if (s[k]) out[k] = s[k];
    return out;
  };
  const body = cs(document.body);
  const root = cs(document.documentElement);
  const nav = document.querySelector("header, nav");
  const h1 = document.querySelector("h1");
  const btn = [...document.querySelectorAll("a, button")].find((el) => {
    const r = el.getBoundingClientRect();
    const s = cs(el);
    return r.width > 60 && r.height > 26 && s.backgroundColor && !s.backgroundColor.endsWith(", 0)");
  });
  const colorCounts = new Map();
  const bump = (c) => {
    if (!c || c === "transparent" || c.endsWith(", 0)")) return;
    colorCounts.set(c, (colorCounts.get(c) || 0) + 1);
  };
  const els = document.querySelectorAll("body, header, nav, main, section, footer, h1, h2, p, a, button, div");
  for (let i = 0; i < Math.min(els.length, 250); i++) {
    const s = cs(els[i]);
    bump(s.backgroundColor);
    bump(s.color);
    if (parseFloat(s.borderTopWidth) > 0) bump(s.borderTopColor);
  }
  const palette = [...colorCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([color]) => color);
  const headings = [...document.querySelectorAll("h1, h2, h3")]
    .map((el) => (el.innerText || "").trim().replace(/\\s+/g, " "))
    .filter((t) => t && t.length <= 120)
    .slice(0, 8);
  const cssVars = {};
  let varCount = 0;
  try {
    for (const sheet of document.styleSheets) {
      let rules;
      try { rules = sheet.cssRules; } catch { continue; }
      for (const rule of rules) {
        if (!rule.style) continue;
        for (let i = 0; i < rule.style.length; i++) {
          const prop = rule.style[i];
          if (prop.startsWith("--") && /color|bg|background|fg|surface|accent|primary|brand|text|border|font|radius/i.test(prop)) {
            if (!(prop in cssVars)) {
              cssVars[prop] = rule.style.getPropertyValue(prop).trim().slice(0, 80);
              if (++varCount >= 24) break;
            }
          }
        }
        if (varCount >= 24) break;
      }
      if (varCount >= 24) break;
    }
  } catch {}
  const bodyText = (document.body?.innerText || "").replace(/\\s+/g, " ").trim().slice(0, 1600);
  const links = [];
  const seenLinks = new Set();
  for (const a of document.querySelectorAll("a[href]")) {
    const r = a.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    const text = (a.innerText || a.getAttribute("aria-label") || "").trim().replace(/\\s+/g, " ").slice(0, 80);
    const href = a.href;
    if (!text || !href || !/^https?:/i.test(href) || seenLinks.has(href)) continue;
    seenLinks.add(href);
    links.push({ text, url: href });
    if (links.length >= 16) break;
  }
  return {
    url: location.href,
    title: (document.title || "").slice(0, 120),
    textSummary: bodyText,
    links,
    computedStyles: {
      body: pick(body, ["backgroundColor", "color", "fontFamily", "fontSize"]),
      rootBackground: root?.backgroundColor !== "rgba(0, 0, 0, 0)" ? root?.backgroundColor : undefined,
      headerBackground: nav ? cs(nav).backgroundColor : undefined,
      headingStyle: pick(cs(h1), ["fontFamily", "fontSize", "fontWeight", "letterSpacing", "lineHeight", "color"]),
      buttonStyle: pick(cs(btn), ["backgroundColor", "color", "borderRadius", "fontFamily", "fontSize", "fontWeight"]),
      palette: palette.length ? palette : undefined,
      headings: headings.length ? headings : undefined,
      cssVariables: Object.keys(cssVars).length ? cssVars : undefined,
    },
  };
})()`;

const DDG_RESULTS_SCRIPT = `(() => {
  const results = [];
  const items = document.querySelectorAll(".result, .web-result");
  for (const el of items) {
    const link = el.querySelector("a.result__a, h2 a");
    if (!link) continue;
    let href = link.getAttribute("href") || link.href || "";
    try {
      const parsed = new URL(href, location.href);
      const uddg = parsed.searchParams.get("uddg");
      if (uddg) href = uddg;
      else href = parsed.href;
    } catch {}
    if (!/^https?:\\/\\//i.test(href)) continue;
    const title = (link.textContent || "").trim().replace(/\\s+/g, " ").slice(0, 140);
    const snippetEl = el.querySelector(".result__snippet, .result-snippet");
    const snippet = (snippetEl?.textContent || "").trim().replace(/\\s+/g, " ").slice(0, 260);
    if (!title) continue;
    results.push({ title, url: href, snippet });
    if (results.length >= 8) break;
  }
  return results;
})()`;

const EXTRACT_ASSETS_SCRIPT = `(async () => {
  const isVisible = (el, minW, minH, maxW = 4096, maxH = 4096) => {
    const r = el.getBoundingClientRect();
    if (r.width < minW || r.height < minH || r.width > maxW || r.height > maxH) return null;
    const s = getComputedStyle(el);
    if (s.display === "none" || s.visibility === "hidden" || parseFloat(s.opacity) === 0) return null;
    return {
      x: Math.max(0, r.left + window.scrollX),
      y: Math.max(0, r.top + window.scrollY),
      vx: Math.max(0, r.left),
      vy: Math.max(0, r.top),
      width: Math.round(r.width),
      height: Math.round(r.height),
      inViewport: r.bottom > 0 && r.right > 0 && r.top < window.innerHeight && r.left < window.innerWidth,
    };
  };

  const renderSvgToPng = async (svgEl, rect) => {
    try {
      const clone = svgEl.cloneNode(true);
      const rootColor = getComputedStyle(svgEl).color || "#111111";
      clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      const rawW = Math.max(16, Math.round(rect.width));
      const rawH = Math.max(12, Math.round(rect.height));
      if (!clone.getAttribute("viewBox")) {
        clone.setAttribute("viewBox", "0 0 " + rawW + " " + rawH);
      }
      const scale = Math.min(3, Math.max(2, 320 / Math.max(rawW, rawH)));
      const outW = Math.min(512, Math.max(32, Math.round(rawW * scale)));
      const outH = Math.min(512, Math.max(24, Math.round(rawH * scale)));
      clone.setAttribute("width", String(outW));
      clone.setAttribute("height", String(outH));

      const walk = (orig, copy) => {
        if (!orig || !copy || orig.nodeType !== 1) return;
        const cs = getComputedStyle(orig);
        const fill = copy.getAttribute("fill");
        const stroke = copy.getAttribute("stroke");
        if (fill === "currentColor") copy.setAttribute("fill", cs.color || rootColor);
        else if (!fill && cs.fill && cs.fill !== "none" && cs.fill !== "rgb(0, 0, 0)") {
          copy.setAttribute("fill", cs.fill);
        } else if (!fill && cs.fill === "rgb(0, 0, 0)" && orig.tagName.toLowerCase() === "path") {
          copy.setAttribute("fill", cs.fill);
        }
        if (stroke === "currentColor") copy.setAttribute("stroke", cs.color || rootColor);
        for (let i = 0; i < Math.min(orig.children.length, copy.children.length); i++) {
          walk(orig.children[i], copy.children[i]);
        }
      };
      walk(svgEl, clone);

      const svgPaths = [...clone.querySelectorAll("path[d]")].slice(0, 12).map((p) => ({
        d: p.getAttribute("d") || "",
        fill: p.getAttribute("fill") || rootColor,
      })).filter((p) => p.d.length > 0 && p.d.length < 4000);

      const svgStr = new XMLSerializer().serializeToString(clone);
      const blob = new Blob([svgStr], { type: "image/svg+xml;charset=utf-8" });
      const blobUrl = URL.createObjectURL(blob);
      try {
        const img = new Image();
        const loaded = await new Promise((resolve) => {
          const timer = setTimeout(() => resolve(false), 1800);
          img.onload = () => { clearTimeout(timer); resolve(true); };
          img.onerror = () => { clearTimeout(timer); resolve(false); };
          img.src = blobUrl;
        });
        if (!loaded) return { dataUrl: null, svgPaths, outW, outH };
        const canvas = document.createElement("canvas");
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext("2d");
        ctx.clearRect(0, 0, outW, outH);
        ctx.drawImage(img, 0, 0, outW, outH);
        return { dataUrl: canvas.toDataURL("image/png"), svgPaths, outW, outH };
      } finally {
        URL.revokeObjectURL(blobUrl);
      }
    } catch {
      return { dataUrl: null, svgPaths: [], outW: rect.width, outH: rect.height };
    }
  };

  const candidates = [];
  const seenEls = new Set();

  // 1. Inline SVG logo candidates
  const svgSelectors = [
    'header a[href="/"] svg',
    'header [class*="logo" i] svg',
    'header [id*="logo" i] svg',
    'header [aria-label*="logo" i] svg',
    'nav a[href="/"] svg',
    'nav [class*="logo" i] svg',
    '[class*="brand" i] svg',
    '[class*="logo" i] svg',
    '[id*="logo" i] svg',
    'header svg',
    'nav svg',
  ];
  for (const sel of svgSelectors) {
    for (const el of document.querySelectorAll(sel)) {
      if (seenEls.has(el)) continue;
      if (el.closest('button[aria-label*="menu" i], button[aria-label*="search" i], button[aria-label*="close" i]')) continue;
      const rect = isVisible(el, 16, 14, 520, 220);
      if (!rect) continue;
      const hasPaths = el.querySelectorAll("path, circle, rect, polygon, ellipse, polyline").length;
      if (!hasPaths) continue;
      // Avoid tiny UI chevrons outside explicit logo/home containers
      const explicitBrand = el.closest('a[href="/"], [class*="logo" i], [id*="logo" i], [class*="brand" i], [aria-label*="logo" i]');
      if (!explicitBrand && rect.width <= 24 && rect.height <= 24) continue;
      seenEls.add(el);
      const rendered = await renderSvgToPng(el, rect);
      const labelSource =
        el.getAttribute("aria-label") ||
        el.querySelector("title")?.textContent ||
        explicitBrand?.getAttribute("aria-label") ||
        explicitBrand?.getAttribute("title") ||
        (explicitBrand?.innerText || "").trim().slice(0, 40) ||
        (document.title.split(/[|—–-]/)[0] || "Logo").trim();
      candidates.push({
        kind: "logo",
        sourceType: "inline-svg",
        label: (labelSource || "Logo").slice(0, 60),
        width: rendered.outW || rect.width,
        height: rendered.outH || rect.height,
        rect,
        dataUrl: rendered.dataUrl,
        svgPaths: rendered.svgPaths.length ? rendered.svgPaths : undefined,
        sourceUrl: location.href + "#svg-logo-" + candidates.length,
      });
      if (candidates.filter((c) => c.kind === "logo").length >= 4) break;
    }
    if (candidates.filter((c) => c.kind === "logo").length >= 4) break;
  }

  // 2. Raster/SVG <img> logo candidates
  const imgLogoSelectors = [
    'header a[href="/"] img',
    'header img[alt*="logo" i]',
    'header img[src*="logo" i]',
    'header img[class*="logo" i]',
    'nav a[href="/"] img',
    'img[alt*="logo" i]',
    'img[src*="logo" i]',
    'img[class*="logo" i]',
    'img[id*="logo" i]',
    'header img',
  ];
  for (const sel of imgLogoSelectors) {
    for (const el of document.querySelectorAll(sel)) {
      if (seenEls.has(el)) continue;
      const src = el.currentSrc || el.getAttribute("src") || "";
      if (!src || src.startsWith("data:image/svg+xml;")) {
        // Still allow data URLs below
      }
      if (!src) continue;
      const rect = isVisible(el, 16, 14, 600, 260);
      if (!rect) continue;
      seenEls.add(el);
      candidates.push({
        kind: "logo",
        sourceType: "img",
        label: (el.alt || el.getAttribute("aria-label") || (document.title.split(/[|—–-]/)[0] || "Logo")).trim().slice(0, 60),
        width: el.naturalWidth || rect.width,
        height: el.naturalHeight || rect.height,
        rect,
        sourceUrl: src,
      });
      if (candidates.filter((c) => c.kind === "logo").length >= 6) break;
    }
    if (candidates.filter((c) => c.kind === "logo").length >= 6) break;
  }

  // 3. Favicon / touch icon
  const iconLinks = [...document.querySelectorAll('link[rel*="apple-touch-icon" i], link[rel*="icon" i]')];
  for (const link of iconLinks.slice(0, 3)) {
    const href = link.href;
    if (!href) continue;
    candidates.push({
      kind: "icon",
      sourceType: "link",
      label: (document.title.split(/[|—–-]/)[0] || "Icon").trim().slice(0, 40) + " Icon",
      width: 64,
      height: 64,
      sourceUrl: href,
    });
  }

  // 4. Prominent content / hero images
  const contentImgs = [];
  for (const el of document.querySelectorAll("img")) {
    if (seenEls.has(el)) continue;
    const src = el.currentSrc || el.getAttribute("src") || "";
    if (!src || /^data:/i.test(src)) continue;
    const rect = isVisible(el, 120, 80);
    if (!rect) continue;
    seenEls.add(el);
    contentImgs.push({
      area: rect.width * rect.height,
      item: {
        kind: "image",
        sourceType: "img",
        label: (el.alt || "Bild").trim().slice(0, 60),
        width: el.naturalWidth || rect.width,
        height: el.naturalHeight || rect.height,
        rect,
        sourceUrl: src,
      },
    });
  }
  contentImgs.sort((a, b) => b.area - a.area);
  for (const entry of contentImgs.slice(0, 6)) {
    candidates.push(entry.item);
  }

  return candidates;
})()`;

async function rasterizeDataUrlInBrowser(send, dataUrl, maxSide = 768) {
  const expr = `(async () => {
    const img = new Image();
    const ok = await new Promise((resolve) => {
      const t = setTimeout(() => resolve(false), 3000);
      img.onload = () => { clearTimeout(t); resolve(true); };
      img.onerror = () => { clearTimeout(t); resolve(false); };
      img.src = ${JSON.stringify(dataUrl)};
    });
    if (!ok || !img.naturalWidth || !img.naturalHeight) return null;
    const srcW = img.naturalWidth;
    const srcH = img.naturalHeight;
    const scale = Math.min(1, ${maxSide} / Math.max(srcW, srcH));
    const w = Math.max(1, Math.round(srcW * scale));
    const h = Math.max(1, Math.round(srcH * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0, w, h);
    let out = canvas.toDataURL("image/png");
    let mime = "image/png";
    if (out.length > ${MAX_BASE64_DATA_URL_LENGTH}) {
      out = canvas.toDataURL("image/jpeg", 0.85);
      mime = "image/jpeg";
    }
    if (out.length > ${MAX_BASE64_DATA_URL_LENGTH}) {
      out = canvas.toDataURL("image/jpeg", 0.65);
      mime = "image/jpeg";
    }
    return { dataUrl: out, mimeType: mime, width: w, height: h };
  })()`;
  const res = await send("Runtime.evaluate", {
    expression: expr,
    awaitPromise: true,
    returnByValue: true,
  });
  return res?.result?.value ?? null;
}

export async function fetchAndConvertImageAsset(
  url,
  { browserController, referer = "", signal, allowLocal = false } = {},
) {
  if (typeof url !== "string") throw Error("Ungültige Bild-URL.");
  if (!/^https?:\/\//i.test(url)) throw Error("Nur HTTP/HTTPS Bild-URLs erlaubt.");
  if (!allowLocal && !isPublicUrl(url)) {
    throw Error("Private Bild-URL nicht erlaubt.");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ASSET_FETCH_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort, { once: true });
  let buffer;
  let contentType = "";
  try {
    const res = await fetch(url, {
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "image/avif,image/webp,image/png,image/jpeg,image/svg+xml,image/*,*/*;q=0.8",
        ...(referer ? { Referer: referer } : {}),
      },
    });
    if (!res.ok) throw Error(`HTTP ${res.status}`);
    contentType = (res.headers.get("content-type") || "").toLowerCase();
    buffer = await readLimitedBuffer(res, MAX_RAW_ASSET_BYTES);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }

  const detectedMime =
    detectImageMime(buffer) ||
    (contentType.includes("svg") ? "image/svg+xml" : null) ||
    (contentType.includes("png") ? "image/png" : null) ||
    (contentType.includes("jpeg") || contentType.includes("jpg") ? "image/jpeg" : null) ||
    (contentType.includes("webp") ? "image/webp" : null) ||
    (contentType.includes("gif") ? "image/gif" : null) ||
    (contentType.includes("icon") ? "image/x-icon" : null);

  if (
    detectedMime &&
    ["image/png", "image/jpeg", "image/webp", "image/gif"].includes(detectedMime) &&
    buffer.length <= MAX_IMAGE_BYTES
  ) {
    const dataUrl = `data:${detectedMime};base64,${buffer.toString("base64")}`;
    if (dataUrl.length <= MAX_BASE64_DATA_URL_LENGTH) {
      return { dataUrl, mimeType: detectedMime };
    }
  }

  const fallbackMime = detectedMime || "image/png";
  const rawDataUrl = `data:${fallbackMime};base64,${buffer.toString("base64")}`;
  if (browserController?.rasterizeDataUrl) {
    const converted = await browserController.rasterizeDataUrl(rawDataUrl, 512);
    if (converted?.dataUrl && converted.dataUrl.length <= MAX_BASE64_DATA_URL_LENGTH) {
      return converted;
    }
  }

  throw Error("Bildformat konnte nicht konvertiert werden.");
}

export function createBrowserController({
  onEvent = () => {},
  browserPath = findBrowser(),
} = {}) {
  const state = {
    open: false,
    running: false,
    url: "",
    title: "",
    loading: false,
    canGoBack: false,
    canGoForward: false,
    agentControlled: false,
    actionLabel: "",
    viewport: { width: 1280, height: 800 },
    browserAvailable: Boolean(browserPath),
    error: "",
  };

  /** @type {Map<string, any>} */
  const assets = new Map();
  let assetSeq = 0;
  let tempDir = null;
  let child = null;
  let ws = null;
  let launchPromise = null;
  let nextId = 1;
  let latestFrame = null;
  let lastFrameEmit = 0;
  const pending = new Map();
  const waiters = [];

  function publicAsset(asset) {
    return {
      id: asset.id,
      kind: asset.kind,
      label: asset.label,
      width: asset.width,
      height: asset.height,
      aspectRatio: asset.aspectRatio,
      sourceUrl: asset.sourceUrl,
      mimeType: asset.mimeType,
      dataUrl: asset.dataUrl,
      ...(asset.svgPaths ? { svgPaths: asset.svgPaths } : {}),
    };
  }

  function publicAssetList() {
    return [...assets.values()].map(publicAsset);
  }

  function emitState() {
    onEvent({ event: "state", ...state });
  }

  function emitActivity(actor, action, detail = "") {
    onEvent({
      event: "activity",
      actor,
      action,
      detail,
      timestamp: Date.now(),
    });
  }

  function emitAssets() {
    onEvent({ event: "assets", assets: publicAssetList() });
  }

  function registerAsset(entry) {
    const hash = createHash("sha256")
      .update(entry.dataUrl || entry.sourceUrl || "")
      .digest("hex")
      .slice(0, 16);
    for (const existing of assets.values()) {
      if (existing._hash === hash) return existing;
    }
    assetSeq += 1;
    const prefix = entry.kind === "logo" ? "logo" : entry.kind === "icon" ? "icon" : "img";
    const id = `asset_${prefix}_${assetSeq}`;
    const width = Math.max(1, Math.round(entry.width || 64));
    const height = Math.max(1, Math.round(entry.height || 64));
    const record = {
      id,
      _hash: hash,
      kind: entry.kind || "image",
      label: String(entry.label || id).slice(0, 60),
      width,
      height,
      aspectRatio: Number((width / height).toFixed(3)),
      sourceUrl: entry.sourceUrl || "",
      mimeType: entry.mimeType || "image/png",
      dataUrl: entry.dataUrl,
      ...(entry.svgPaths ? { svgPaths: entry.svgPaths } : {}),
    };
    assets.set(id, record);
    while (assets.size > MAX_STORED_ASSETS) {
      const oldest = assets.keys().next().value;
      assets.delete(oldest);
    }
    return record;
  }

  function send(method, params = {}, timeoutMs = PAGE_LOAD_TIMEOUT_MS) {
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(Error("Browser nicht verbunden."));
    }
    return new Promise((resolve, reject) => {
      const id = nextId++;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(Error(`CDP-Timeout: ${method}`));
      }, timeoutMs);
      pending.set(id, {
        resolve: (val) => {
          clearTimeout(timer);
          resolve(val);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  function waitEvent(method, timeoutMs) {
    return new Promise((resolve) => {
      const waiter = {
        method,
        resolve: (val) => {
          clearTimeout(timer);
          resolve(val);
        },
      };
      const timer = setTimeout(() => {
        const idx = waiters.indexOf(waiter);
        if (idx >= 0) waiters.splice(idx, 1);
        resolve(null);
      }, timeoutMs);
      waiters.push(waiter);
    });
  }

  async function refreshHistoryState() {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    try {
      const hist = await send("Page.getNavigationHistory", {}, 4000);
      if (hist && Array.isArray(hist.entries)) {
        state.canGoBack = hist.currentIndex > 0;
        state.canGoForward = hist.currentIndex < hist.entries.length - 1;
        const cur = hist.entries[hist.currentIndex];
        if (cur?.url && cur.url !== "about:blank") state.url = cur.url;
        if (typeof cur?.title === "string" && cur.title) state.title = cur.title;
      }
    } catch {}
  }

  async function waitForPageTarget(port) {
    const deadline = Date.now() + BROWSER_START_TIMEOUT_MS;
    while (Date.now() < deadline) {
      try {
        const res = await fetch(`http://127.0.0.1:${port}/json/list`, {
          signal: AbortSignal.timeout(1500),
        });
        if (res.ok) {
          const list = await res.json();
          const page = list.find(
            (item) => item.type === "page" && item.webSocketDebuggerUrl,
          );
          if (page) return page.webSocketDebuggerUrl;
        }
      } catch {}
      await sleep(150);
    }
    return null;
  }

  async function ensureLaunched() {
    if (state.running && ws && ws.readyState === WebSocket.OPEN) return;
    if (launchPromise) return launchPromise;
    launchPromise = (async () => {
      if (!browserPath) {
        state.error =
          "Kein Chromium-Browser (Chrome, Edge oder Brave) gefunden.";
        emitState();
        throw Error(state.error);
      }
      if (typeof globalThis.WebSocket !== "function") {
        state.error = "WebSocket wird in dieser Laufzeit nicht unterstützt.";
        emitState();
        throw Error(state.error);
      }
      state.error = "";
      tempDir = mkdtempSync(join(tmpdir(), "duka-browser-"));
      const port = await getFreePort();
      const args = [
        "--headless=new",
        "--disable-gpu",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-extensions",
        "--disable-sync",
        "--disable-background-networking",
        "--mute-audio",
        `--user-data-dir=${tempDir}`,
        `--window-size=${state.viewport.width},${state.viewport.height}`,
        `--remote-debugging-port=${port}`,
        "about:blank",
      ];
      child = spawn(browserPath, args, {
        windowsHide: true,
        stdio: "ignore",
      });
      child.once("close", () => {
        state.running = false;
        state.loading = false;
        ws = null;
        for (const p of pending.values()) p.reject(Error("Browser geschlossen."));
        pending.clear();
        emitState();
      });

      const wsUrl = await waitForPageTarget(port);
      if (!wsUrl) {
        await close();
        state.error = "Browser konnte nicht gestartet werden.";
        emitState();
        throw Error(state.error);
      }

      ws = new WebSocket(wsUrl);
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Error("CDP-Verbindungs-Timeout")), 5000);
        ws.addEventListener("open", () => {
          clearTimeout(timer);
          resolve();
        });
        ws.addEventListener("error", (err) => {
          clearTimeout(timer);
          reject(err);
        });
      });

      ws.addEventListener("message", (event) => {
        let msg;
        try {
          msg = JSON.parse(String(event.data));
        } catch {
          return;
        }
        if (msg.id && pending.has(msg.id)) {
          const { resolve, reject } = pending.get(msg.id);
          pending.delete(msg.id);
          if (msg.error) reject(Error(msg.error.message));
          else resolve(msg.result);
          return;
        }
        if (!msg.method) return;
        for (let i = waiters.length - 1; i >= 0; i--) {
          if (waiters[i].method === msg.method) {
            const [w] = waiters.splice(i, 1);
            w.resolve(msg.params);
          }
        }
        if (msg.method === "Page.screencastFrame" && msg.params?.data) {
          send("Page.screencastFrameAck", {
            sessionId: msg.params.sessionId,
          }).catch(() => {});
          latestFrame = msg.params.data;
          const now = Date.now();
          if (now - lastFrameEmit >= FRAME_THROTTLE_MS) {
            lastFrameEmit = now;
            onEvent({
              event: "frame",
              data: msg.params.data,
              width: msg.params.metadata?.deviceWidth || state.viewport.width,
              height: msg.params.metadata?.deviceHeight || state.viewport.height,
              timestamp: now,
            });
          }
        } else if (msg.method === "Page.frameStartedLoading") {
          state.loading = true;
          emitState();
        } else if (msg.method === "Page.frameStoppedLoading") {
          state.loading = false;
          void refreshHistoryState().then(emitState);
        } else if (
          msg.method === "Page.frameNavigated" &&
          !msg.params?.frame?.parentId
        ) {
          const nextUrl = msg.params?.frame?.url;
          if (nextUrl && nextUrl !== "about:blank") {
            state.url = nextUrl;
            emitState();
          }
        }
      });

      await send("Page.enable");
      await send("Runtime.enable");
      await send("Emulation.setDeviceMetricsOverride", {
        width: state.viewport.width,
        height: state.viewport.height,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await send("Page.startScreencast", {
        format: "jpeg",
        quality: 76,
        maxWidth: state.viewport.width,
        maxHeight: state.viewport.height,
        everyNthFrame: 1,
      }).catch(() => {});

      state.running = true;
      emitState();
    })().finally(() => {
      launchPromise = null;
    });
    return launchPromise;
  }

  async function captureFrame({ quality = 78 } = {}) {
    if (!ws || ws.readyState !== WebSocket.OPEN) return null;
    for (const q of [quality, 60]) {
      try {
        const shot = await send(
          "Page.captureScreenshot",
          { format: "jpeg", quality: q },
          8000,
        );
        if (!shot?.data) continue;
        latestFrame = shot.data;
        onEvent({
          event: "frame",
          data: shot.data,
          width: state.viewport.width,
          height: state.viewport.height,
          timestamp: Date.now(),
        });
        const dataUrl = `data:image/jpeg;base64,${shot.data}`;
        if (dataUrl.length <= MAX_BASE64_DATA_URL_LENGTH) {
          return dataUrl;
        }
      } catch {}
    }
    return null;
  }

  async function extractPageAssets({ allowLocal = false } = {}) {
    if (!ws || ws.readyState !== WebSocket.OPEN) return [];
    let candidates = [];
    try {
      const res = await send(
        "Runtime.evaluate",
        {
          expression: EXTRACT_ASSETS_SCRIPT,
          awaitPromise: true,
          returnByValue: true,
        },
        10_000,
      );
      if (Array.isArray(res?.result?.value)) candidates = res.result.value;
    } catch {
      return [];
    }

    const newlyRegistered = [];
    for (const cand of candidates.slice(0, MAX_PAGE_ASSETS)) {
      try {
        if (
          cand.sourceType === "inline-svg" &&
          typeof cand.dataUrl === "string" &&
          cand.dataUrl.startsWith("data:image/png;base64,") &&
          cand.dataUrl.length <= MAX_BASE64_DATA_URL_LENGTH
        ) {
          const rec = registerAsset({
            kind: cand.kind || "logo",
            label: cand.label,
            width: cand.width,
            height: cand.height,
            sourceUrl: cand.sourceUrl,
            mimeType: "image/png",
            dataUrl: cand.dataUrl,
            svgPaths: cand.svgPaths,
          });
          newlyRegistered.push(publicAsset(rec));
          continue;
        }

        if (cand.sourceType === "inline-svg" && cand.rect?.inViewport) {
          const shot = await send(
            "Page.captureScreenshot",
            {
              format: "png",
              omitBackground: true,
              clip: {
                x: Math.max(0, cand.rect.x),
                y: Math.max(0, cand.rect.y),
                width: Math.max(12, Math.min(600, cand.rect.width)),
                height: Math.max(12, Math.min(300, cand.rect.height)),
                scale: 2,
              },
            },
            5000,
          ).catch(() => null);
          if (shot?.data) {
            const dataUrl = `data:image/png;base64,${shot.data}`;
            if (dataUrl.length <= MAX_BASE64_DATA_URL_LENGTH) {
              const rec = registerAsset({
                kind: cand.kind || "logo",
                label: cand.label,
                width: cand.width,
                height: cand.height,
                sourceUrl: cand.sourceUrl,
                mimeType: "image/png",
                dataUrl,
                svgPaths: cand.svgPaths,
              });
              newlyRegistered.push(publicAsset(rec));
            }
          }
          continue;
        }

        if (typeof cand.sourceUrl === "string" && /^https?:\/\//i.test(cand.sourceUrl)) {
          try {
            const fetched = await fetchAndConvertImageAsset(cand.sourceUrl, {
              browserController: controllerApi,
              referer: state.url,
              allowLocal,
            });
            const rec = registerAsset({
              kind: cand.kind || "image",
              label: cand.label,
              width: fetched.width || cand.width,
              height: fetched.height || cand.height,
              sourceUrl: cand.sourceUrl,
              mimeType: fetched.mimeType,
              dataUrl: fetched.dataUrl,
            });
            newlyRegistered.push(publicAsset(rec));
          } catch {
            if (cand.rect?.inViewport && cand.kind === "logo") {
              const shot = await send(
                "Page.captureScreenshot",
                {
                  format: "png",
                  omitBackground: true,
                  clip: {
                    x: Math.max(0, cand.rect.x),
                    y: Math.max(0, cand.rect.y),
                    width: Math.max(12, Math.min(600, cand.rect.width)),
                    height: Math.max(12, Math.min(300, cand.rect.height)),
                    scale: 2,
                  },
                },
                5000,
              ).catch(() => null);
              if (shot?.data) {
                const dataUrl = `data:image/png;base64,${shot.data}`;
                if (dataUrl.length <= MAX_BASE64_DATA_URL_LENGTH) {
                  const rec = registerAsset({
                    kind: "logo",
                    label: cand.label,
                    width: cand.width,
                    height: cand.height,
                    sourceUrl: cand.sourceUrl,
                    mimeType: "image/png",
                    dataUrl,
                  });
                  newlyRegistered.push(publicAsset(rec));
                }
              }
            }
          }
        }
      } catch {}
    }

    if (newlyRegistered.length > 0) emitAssets();
    return newlyRegistered;
  }

  async function buildSnapshot({ includeAssets = true, allowLocal = false } = {}) {
    if (!state.running || !state.url || state.url === "about:blank") return null;
    let info = null;
    try {
      const res = await send(
        "Runtime.evaluate",
        { expression: SNAPSHOT_SCRIPT, returnByValue: true },
        8000,
      );
      info = res?.result?.value ?? null;
    } catch {}
    const newAssets = includeAssets
      ? await extractPageAssets({ allowLocal })
      : [];
    const screenshot = await captureFrame();
    if (info?.url) state.url = info.url;
    if (info?.title) state.title = info.title;
    await refreshHistoryState();
    emitState();
    return {
      url: info?.url || state.url,
      title: info?.title || state.title,
      computedStyles: info?.computedStyles,
      textSummary: info?.textSummary,
      links: info?.links,
      screenshot,
      assets: publicAssetList(),
      newAssets,
    };
  }

  async function navigate({
    url,
    actor = "user",
    label,
    allowLocal = false,
  }) {
    const normalized = normalizeNavigationUrl(url, { allowLocal });
    state.open = true;
    state.loading = true;
    state.error = "";
    if (actor === "agent") {
      state.agentControlled = true;
      state.actionLabel = label || `Öffnet ${normalized}`;
    }
    emitState();
    emitActivity(actor, "navigate", normalized);

    await ensureLaunched();
    const loaded = waitEvent("Page.loadEventFired", PAGE_LOAD_TIMEOUT_MS);
    await send("Page.navigate", { url: normalized });
    await loaded;
    await sleep(SETTLE_MS);
    state.loading = false;
    return buildSnapshot({ includeAssets: true, allowLocal });
  }

  async function search({ query, actor = "agent" }) {
    const q = typeof query === "string" ? query.trim() : "";
    if (!q) throw Error("Suchbegriff fehlt.");
    const searchUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`;
    state.open = true;
    state.loading = true;
    state.error = "";
    if (actor === "agent") {
      state.agentControlled = true;
      state.actionLabel = `Sucht: ${q}`;
    }
    emitState();
    emitActivity(actor, "search", q);

    await ensureLaunched();
    const loaded = waitEvent("Page.loadEventFired", PAGE_LOAD_TIMEOUT_MS);
    await send("Page.navigate", { url: searchUrl });
    await loaded;
    await sleep(700);
    state.loading = false;

    let results = [];
    try {
      const res = await send(
        "Runtime.evaluate",
        { expression: DDG_RESULTS_SCRIPT, returnByValue: true },
        6000,
      );
      if (Array.isArray(res?.result?.value)) results = res.result.value;
    } catch {}
    const screenshot = await captureFrame();
    await refreshHistoryState();
    emitState();
    return {
      query: q,
      url: state.url,
      title: state.title || `Suche: ${q}`,
      results,
      screenshot,
    };
  }

  async function historyStep(direction) {
    await ensureLaunched();
    const hist = await send("Page.getNavigationHistory");
    const targetIdx = hist.currentIndex + direction;
    if (targetIdx < 0 || targetIdx >= hist.entries.length) return buildSnapshot({ includeAssets: false });
    const entry = hist.entries[targetIdx];
    const loaded = waitEvent("Page.loadEventFired", PAGE_LOAD_TIMEOUT_MS);
    await send("Page.navigateToHistoryEntry", { entryId: entry.id });
    await loaded;
    await sleep(600);
    return buildSnapshot({ includeAssets: true });
  }

  async function reload() {
    await ensureLaunched();
    state.loading = true;
    emitState();
    const loaded = waitEvent("Page.loadEventFired", PAGE_LOAD_TIMEOUT_MS);
    await send("Page.reload");
    await loaded;
    await sleep(600);
    state.loading = false;
    return buildSnapshot({ includeAssets: true });
  }

  async function click({ x, y, selector, text, actor = "user" }) {
    await ensureLaunched();
    if (Number.isFinite(x) && Number.isFinite(y)) {
      const cx = Math.max(0, Math.min(state.viewport.width, x));
      const cy = Math.max(0, Math.min(state.viewport.height, y));
      await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: cx, y: cy });
      await send("Input.dispatchMouseEvent", {
        type: "mousePressed",
        x: cx,
        y: cy,
        button: "left",
        clickCount: 1,
      });
      await send("Input.dispatchMouseEvent", {
        type: "mouseReleased",
        x: cx,
        y: cy,
        button: "left",
        clickCount: 1,
      });
      if (actor === "agent") {
        emitActivity(actor, "click", `${Math.round(cx)}, ${Math.round(cy)}`);
      }
      await sleep(500);
      return actor === "agent" ? buildSnapshot({ includeAssets: true }) : { ok: true };
    }

    const expr = `(async () => {
      const selector = ${JSON.stringify(selector || "")};
      const text = ${JSON.stringify((text || "").toLowerCase())};
      let target = null;
      if (selector) {
        try { target = document.querySelector(selector); } catch {}
      }
      if (!target && text) {
        const candidates = [...document.querySelectorAll("a, button, [role='button'], [role='link']")];
        target = candidates.find((el) => (el.innerText || el.getAttribute("aria-label") || "").toLowerCase().includes(text));
      }
      if (!target) return { found: false };
      target.scrollIntoView({ behavior: "instant", block: "center" });
      const prevOutline = target.style.outline;
      target.style.outline = "3px solid #2563eb";
      await new Promise((r) => setTimeout(r, 350));
      target.style.outline = prevOutline;
      target.click();
      return { found: true, label: (target.innerText || target.getAttribute("aria-label") || selector).trim().slice(0, 60) };
    })()`;
    const evalRes = await send("Runtime.evaluate", {
      expression: expr,
      awaitPromise: true,
      returnByValue: true,
    });
    if (evalRes?.result?.value?.found) {
      emitActivity(actor, "click", evalRes.result.value.label || selector || text || "");
      await sleep(750);
    }
    return buildSnapshot({ includeAssets: true });
  }

  async function wheel({ x = 640, y = 400, deltaX = 0, deltaY = 0 }) {
    if (!state.running) return { ok: false };
    await send("Input.dispatchMouseEvent", {
      type: "mouseWheel",
      x: Math.max(0, Math.min(state.viewport.width, x)),
      y: Math.max(0, Math.min(state.viewport.height, y)),
      deltaX,
      deltaY,
    });
    return { ok: true };
  }

  async function scroll({ deltaY = 600, actor = "agent" }) {
    await ensureLaunched();
    if (actor === "agent") {
      state.agentControlled = true;
      state.actionLabel = deltaY >= 0 ? "Scrollt nach unten …" : "Scrollt nach oben …";
      emitState();
      emitActivity(actor, "scroll", `${deltaY}px`);
    }
    await send("Runtime.evaluate", {
      expression: `window.scrollBy(0, ${Number(deltaY) || 600})`,
    });
    await sleep(350);
    return buildSnapshot({ includeAssets: true });
  }

  async function key({ key: k, code, text, modifiers = 0 }) {
    if (!state.running) return { ok: false };
    await send("Input.dispatchKeyEvent", {
      type: text ? "keyDown" : "rawKeyDown",
      key: k,
      code: code || undefined,
      text: text || undefined,
      modifiers,
    });
    await send("Input.dispatchKeyEvent", {
      type: "keyUp",
      key: k,
      code: code || undefined,
      modifiers,
    });
    return { ok: true };
  }

  async function type({ text }) {
    if (!state.running || typeof text !== "string") return { ok: false };
    await send("Input.insertText", { text });
    return { ok: true };
  }

  async function fetchAsset({
    url,
    name = "Asset",
    kind = "image",
    allowLocal = false,
  }) {
    emitActivity("agent", "fetch_asset", name || url);
    const fetched = await fetchAndConvertImageAsset(url, {
      browserController: controllerApi,
      referer: state.url,
      allowLocal,
    });
    const rec = registerAsset({
      kind,
      label: name,
      width: fetched.width || 64,
      height: fetched.height || 64,
      sourceUrl: url,
      mimeType: fetched.mimeType,
      dataUrl: fetched.dataUrl,
    });
    emitAssets();
    return publicAsset(rec);
  }

  async function close() {
    if (ws && ws.readyState === WebSocket.OPEN) {
      await send("Page.stopScreencast", {}, 600).catch(() => {});
      await send("Browser.close", {}, 600).catch(() => {});
      try {
        ws.close();
      } catch {}
    }
    ws = null;
    if (child && child.exitCode === null) {
      const closed = new Promise((resolve) => {
        const t = setTimeout(resolve, 1500);
        child.once("close", () => {
          clearTimeout(t);
          resolve();
        });
      });
      killProcessTree(child);
      await closed;
    }
    child = null;
    state.running = false;
    state.loading = false;
    state.agentControlled = false;
    state.actionLabel = "";
    emitState();
    if (tempDir) {
      try {
        rmSync(tempDir, {
          recursive: true,
          force: true,
          maxRetries: 5,
          retryDelay: 100,
        });
      } catch {}
      tempDir = null;
    }
    return { ok: true };
  }

  const controllerApi = {
    status: () => ({
      ...state,
      assets: publicAssetList(),
      frame: latestFrame,
    }),
    open: async ({ url, actor = "user", allowLocal = true } = {}) => {
      state.open = true;
      emitState();
      if (url) return navigate({ url, actor, allowLocal });
      return { ...state, assets: publicAssetList(), frame: latestFrame };
    },
    setOpen: ({ open }) => {
      state.open = Boolean(open);
      emitState();
      return { ...state };
    },
    navigate,
    search,
    back: () => historyStep(-1),
    forward: () => historyStep(1),
    reload,
    click,
    wheel,
    scroll,
    key,
    type,
    setAgentControl: ({ active, label = "" } = {}) => {
      state.agentControlled = Boolean(active);
      state.actionLabel = active ? String(label || "") : "";
      emitState();
      return { ...state };
    },
    getSnapshot: () => buildSnapshot({ includeAssets: true }),
    listAssets: () => publicAssetList(),
    getAsset: (id) => {
      const found = assets.get(id);
      return found ? publicAsset(found) : null;
    },
    fetchAsset,
    rasterizeDataUrl: (dataUrl, maxSide = 768) =>
      ensureLaunched().then(() => rasterizeDataUrlInBrowser(send, dataUrl, maxSide)),
    close,
  };

  return controllerApi;
}

async function handleAction(controller, action, data = {}) {
  switch (action) {
    case "status":
      return controller.status();
    case "open":
      return controller.open(data);
    case "setOpen":
      return controller.setOpen(data);
    case "navigate":
      return controller.navigate(data);
    case "search":
      return controller.search(data);
    case "back":
      return controller.back();
    case "forward":
      return controller.forward();
    case "reload":
      return controller.reload();
    case "click":
      return controller.click(data);
    case "wheel":
      return controller.wheel(data);
    case "scroll":
      return controller.scroll(data);
    case "key":
      return controller.key(data);
    case "type":
      return controller.type(data);
    case "setAgentControl":
      return controller.setAgentControl(data);
    case "getSnapshot":
      return controller.getSnapshot();
    case "listAssets":
      return controller.listAssets();
    case "getAsset":
      return controller.getAsset(data.id);
    case "fetchAsset":
      return controller.fetchAsset(data);
    case "shutdown":
      return controller.close();
    default:
      throw Error(`Unbekannte Browser-Aktion: ${action}`);
  }
}

async function startDaemon() {
  const token = randomBytes(24).toString("hex");
  const emit = (payload) => {
    process.stdout.write(JSON.stringify(payload) + "\n");
  };
  const controller = createBrowserController({ onEvent: emit });

  const server = createHttpServer((req, res) => {
    if (req.method !== "POST" || req.url !== "/rpc") {
      res.writeHead(404);
      res.end();
      return;
    }
    if (req.headers["x-duka-token"] !== token) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Unauthorized" }));
      return;
    }
    let body = "";
    req.setEncoding("utf8");
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 2_000_000) req.destroy();
    });
    req.on("end", async () => {
      try {
        const { action, data } = JSON.parse(body || "{}");
        const result = await handleAction(controller, action, data);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ result }));
      } catch (e) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: e?.message || String(e) }));
      }
    });
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  emit({ event: "ready", port, token });

  let shuttingDown = false;
  async function shutdown() {
    if (shuttingDown) return;
    shuttingDown = true;
    server.close();
    await controller.close().catch(() => {});
    process.exit(0);
  }

  const lines = createInterface({ input: process.stdin });
  lines.on("line", async (line) => {
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      return;
    }
    const { id, action, data } = msg || {};
    if (action === "shutdown") {
      try {
        await controller.close();
        emit({ id, result: { ok: true } });
      } finally {
        await shutdown();
      }
      return;
    }
    try {
      const result = await handleAction(controller, action, data);
      if (id !== undefined) emit({ id, result });
    } catch (e) {
      if (id !== undefined) emit({ id, error: e?.message || String(e) });
    }
  });
  lines.on("close", () => void shutdown());
  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  void startDaemon();
}
