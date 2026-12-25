import { spawn } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  rmSync,
  statSync,
} from "node:fs";
import { createServer, isIP } from "node:net";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { findOnPath } from "./cli.mjs";

const MAX_IMAGE_BYTES = 1024 * 1024;
const MAX_BASE64_DATA_URL_LENGTH = 1_400_000;
const MAX_HTML_BYTES = 256 * 1024;
const MAX_CSS_BYTES = 128 * 1024;
const FETCH_TIMEOUT_MS = 6000;
const BROWSER_START_TIMEOUT_MS = 8000;
const PAGE_LOAD_TIMEOUT_MS = 10000;
const SETTLE_MS = 1200;
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36";

const WEB_TLDS = new Set([
  "com",
  "de",
  "io",
  "app",
  "dev",
  "ai",
  "org",
  "net",
  "co",
  "design",
  "site",
  "web",
  "so",
  "me",
  "sh",
  "xyz",
  "eu",
  "ch",
  "at",
  "uk",
  "fr",
  "nl",
  "tech",
  "studio",
  "page",
  "cloud",
  "gg",
  "fm",
  "tv",
  "to",
  "cc",
  "build",
  "land",
  "run",
  "pro",
]);

const URL_REGEX = /https?:\/\/[^\s<>"'`)\]]+/gi;
const BARE_DOMAIN_REGEX =
  /(?:^|[\s([{"'`])((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+([a-z]{2,12})(?:\/[^\s<>"'`)\]]*)?)/gi;

function isPrivateIp(host) {
  const clean = host.replace(/^\[|\]$/g, "").toLowerCase();
  const version = isIP(clean);
  if (version === 4) {
    const [a, b] = clean.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    );
  }
  if (version === 6) {
    if (clean === "::" || clean === "::1") return true;
    if (clean.startsWith("fc") || clean.startsWith("fd")) return true;
    if (/^fe[89ab]/.test(clean)) return true;
    const mapped = clean.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateIp(mapped[1]);
  }
  return false;
}

export function isPublicUrl(raw) {
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return false;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password) return false;
  const host = parsed.hostname.toLowerCase();
  if (!host || !host.includes(".")) {
    if (isIP(host.replace(/^\[|\]$/g, "")) === 6) return !isPrivateIp(host);
    return false;
  }
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".home.arpa")
  )
    return false;
  if (isIP(host.replace(/^\[|\]$/g, "")) && isPrivateIp(host)) return false;
  return true;
}

function stripTrailingPunctuation(raw) {
  return raw.replace(/[.,;:!?'"`)\]]+$/, "");
}

export function extractReferenceUrls(text, maxUrls = 2) {
  if (typeof text !== "string" || !text.trim() || maxUrls <= 0) return [];
  const found = [];
  const seen = new Set();
  const add = (candidate) => {
    const cleaned = stripTrailingPunctuation(candidate);
    if (!cleaned || !isPublicUrl(cleaned)) return;
    let normalized;
    try {
      const parsed = new URL(cleaned);
      parsed.hash = "";
      normalized = parsed.toString();
    } catch {
      return;
    }
    const key = normalized.replace(/\/$/, "").toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    found.push(normalized);
  };

  for (const match of text.matchAll(URL_REGEX)) {
    add(match[0]);
    if (found.length >= maxUrls) return found;
  }

  const withoutFullUrls = text.replace(URL_REGEX, " ");
  for (const match of withoutFullUrls.matchAll(BARE_DOMAIN_REGEX)) {
    const domain = match[1];
    const tld = match[2].toLowerCase();
    if (!WEB_TLDS.has(tld)) continue;
    const idx = (match.index ?? 0) + (match[0].length - domain.length);
    if (idx > 0 && /[@/\\]/.test(withoutFullUrls[idx - 1])) continue;
    add("https://" + domain);
    if (found.length >= maxUrls) return found;
  }
  return found;
}

function isFile(path) {
  try {
    return existsSync(path) && statSync(path).isFile();
  } catch {
    return false;
  }
}

export function findBrowser() {
  const custom = process.env.DUKA_BROWSER?.trim();
  if (custom) return isAbsolute(custom) && isFile(custom) ? custom : null;

  if (process.platform === "win32") {
    const onPath = findOnPath(["chrome", "msedge", "brave", "chromium"]);
    if (onPath) return onPath;
    const roots = [
      process.env.ProgramFiles,
      process.env["ProgramFiles(x86)"],
      process.env.LOCALAPPDATA,
    ].filter(Boolean);
    const relative = [
      "Google/Chrome/Application/chrome.exe",
      "Microsoft/Edge/Application/msedge.exe",
      "BraveSoftware/Brave-Browser/Application/brave.exe",
      "Chromium/Application/chrome.exe",
    ];
    for (const root of roots) {
      for (const rel of relative) {
        const candidate = join(root, rel);
        if (isFile(candidate)) return candidate;
      }
    }
    return null;
  }

  if (process.platform === "darwin") {
    const candidates = [
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
      "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
      "/Applications/Chromium.app/Contents/MacOS/Chromium",
    ];
    return candidates.find(isFile) ?? null;
  }

  return findOnPath([
    "google-chrome",
    "chromium",
    "chromium-browser",
    "brave-browser",
    "microsoft-edge",
  ]);
}

async function readLimitedText(response, maxBytes) {
  const reader = response.body?.getReader();
  if (!reader) return (await response.text()).slice(0, maxBytes);
  const chunks = [];
  let total = 0;
  while (total < maxBytes) {
    const { done, value } = await reader.read();
    if (done) break;
    const remaining = maxBytes - total;
    const slice =
      value.byteLength > remaining ? value.subarray(0, remaining) : value;
    chunks.push(slice);
    total += slice.byteLength;
    if (value.byteLength >= remaining) break;
  }
  await reader.cancel().catch(() => {});
  return Buffer.concat(chunks).toString("utf8");
}

async function safeFetchText(startUrl, { signal, accept, maxBytes }) {
  let current = startUrl;
  for (let hop = 0; hop < 4; hop++) {
    if (!isPublicUrl(current)) return null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    const onAbort = () => controller.abort();
    signal?.addEventListener("abort", onAbort, { once: true });
    try {
      const response = await fetch(current, {
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent": USER_AGENT,
          Accept: accept,
          "Accept-Language": "de,en;q=0.9",
        },
      });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location) return null;
        current = new URL(location, current).toString();
        continue;
      }
      if (!response.ok) return null;
      return {
        url: current,
        text: await readLimitedText(response, maxBytes),
      };
    } catch {
      if (signal?.aborted) throw signal.reason ?? Error("Abgebrochen.");
      return null;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    }
  }
  return null;
}

function decodeHtmlEntities(input) {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeHex(hex) {
  const clean = hex.toLowerCase();
  if (clean.length === 4) {
    return (
      "#" + clean[1] + clean[1] + clean[2] + clean[2] + clean[3] + clean[3]
    );
  }
  if (clean.length === 7) return clean;
  if (clean.length === 9) return clean.slice(0, 7);
  return null;
}

export function extractStyleHints(html, cssTexts = []) {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const descMatch =
    html.match(
      /<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i,
    ) ||
    html.match(
      /<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i,
    );
  const themeMatch =
    html.match(
      /<meta[^>]+name=["']theme-color["'][^>]+content=["']([^"']*)["']/i,
    ) ||
    html.match(
      /<meta[^>]+content=["']([^"']*)["'][^>]+name=["']theme-color["']/i,
    );

  const inlineStyles = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)]
    .map((m) => m[1])
    .join("\n");
  const allCss = [inlineStyles, ...cssTexts].join("\n");

  const fontSet = new Set();
  const skipFonts = new Set([
    "inherit",
    "initial",
    "unset",
    "sans-serif",
    "serif",
    "monospace",
    "system-ui",
    "-apple-system",
    "blinkmacsystemfont",
    "ui-sans-serif",
    "ui-serif",
    "ui-monospace",
    "apple color emoji",
    "segoe ui emoji",
    "segoe ui symbol",
    "noto color emoji",
    "arial",
    "helvetica",
    "helvetica neue",
    "times new roman",
    "courier new",
    "segoe ui",
    "roboto",
    "var",
  ]);
  for (const m of html.matchAll(
    /fonts\.googleapis\.com\/css2?\?[^"'>\s]*family=([^"'&>\s]+)/gi,
  )) {
    const family = decodeURIComponent(m[1]).split(":")[0].replace(/\+/g, " ");
    if (family && !skipFonts.has(family.toLowerCase())) fontSet.add(family);
  }
  for (const m of allCss.matchAll(/font-family\s*:\s*([^;}{]+)[;}{]/gi)) {
    for (const part of m[1].split(",")) {
      const name = part.trim().replace(/^['"]|['"]$/g, "");
      if (
        name &&
        name.length < 48 &&
        !name.startsWith("var(") &&
        !name.startsWith("--") &&
        !skipFonts.has(name.toLowerCase())
      ) {
        fontSet.add(name);
      }
      if (fontSet.size >= 8) break;
    }
    if (fontSet.size >= 8) break;
  }

  const colorCounts = new Map();
  const bumpColor = (raw) => {
    const hex = normalizeHex(raw);
    if (!hex) return;
    colorCounts.set(hex, (colorCounts.get(hex) ?? 0) + 1);
  };
  for (const m of allCss.matchAll(/#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3})\b/gi))
    bumpColor(m[0]);
  if (themeMatch?.[1]?.trim().startsWith("#")) bumpColor(themeMatch[1].trim());
  const colors = [...colorCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 14)
    .map(([hex]) => hex);

  const cssVariables = {};
  let varCount = 0;
  for (const m of allCss.matchAll(
    /(--(?:color|bg|background|fg|foreground|surface|panel|card|accent|primary|secondary|brand|text|ink|muted|border|line|ring|font|radius)[a-z0-9_-]*)\s*:\s*([^;}{]{1,80})/gi,
  )) {
    const key = m[1].toLowerCase();
    const val = m[2].trim();
    if (!(key in cssVariables) && val && !val.includes("data:")) {
      cssVariables[key] = val;
      varCount++;
      if (varCount >= 24) break;
    }
  }

  const radiusCounts = new Map();
  for (const m of allCss.matchAll(/border-radius\s*:\s*(\d{1,3}(?:\.\d+)?px)/gi)) {
    const val = m[1];
    radiusCounts.set(val, (radiusCounts.get(val) ?? 0) + 1);
  }
  const borderRadii = [...radiusCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([v]) => v);

  const headings = [];
  for (const m of html.matchAll(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi)) {
    const text = decodeHtmlEntities(m[1].replace(/<[^>]+>/g, " "));
    if (text && text.length <= 120 && !headings.includes(text)) {
      headings.push(text);
      if (headings.length >= 6) break;
    }
  }

  return {
    title: titleMatch ? decodeHtmlEntities(titleMatch[1]).slice(0, 120) : undefined,
    description: descMatch
      ? decodeHtmlEntities(descMatch[1]).slice(0, 240)
      : undefined,
    themeColor: themeMatch ? themeMatch[1].trim().slice(0, 32) : undefined,
    fonts: fontSet.size ? [...fontSet].slice(0, 8) : undefined,
    colors: colors.length ? colors : undefined,
    cssVariables: Object.keys(cssVariables).length ? cssVariables : undefined,
    borderRadii: borderRadii.length ? borderRadii : undefined,
    headings: headings.length ? headings : undefined,
  };
}

function extractStylesheetUrls(html, baseUrl) {
  const origin = new URL(baseUrl).origin;
  const urls = [];
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const tag = m[0];
    if (!/rel=["'][^"']*stylesheet/i.test(tag)) continue;
    const hrefMatch = tag.match(/href=["']([^"']+)["']/i);
    if (!hrefMatch) continue;
    try {
      const resolved = new URL(decodeHtmlEntities(hrefMatch[1]), baseUrl);
      if (
        resolved.origin === origin &&
        isPublicUrl(resolved.toString()) &&
        !urls.includes(resolved.toString())
      ) {
        urls.push(resolved.toString());
        if (urls.length >= 2) break;
      }
    } catch {}
  }
  return urls;
}

export async function fetchWebsiteStyleHints(url, { signal } = {}) {
  const page = await safeFetchText(url, {
    signal,
    accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1",
    maxBytes: MAX_HTML_BYTES,
  });
  if (!page) return null;
  const sheetUrls = extractStylesheetUrls(page.text, page.url);
  const cssTexts = [];
  await Promise.all(
    sheetUrls.map(async (sheetUrl) => {
      const res = await safeFetchText(sheetUrl, {
        signal,
        accept: "text/css,*/*;q=0.1",
        maxBytes: MAX_CSS_BYTES,
      });
      if (res?.text) cssTexts.push(res.text);
    }),
  );
  return {
    finalUrl: page.url,
    ...extractStyleHints(page.text, cssTexts),
  };
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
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

async function waitForPageTarget(port, signal) {
  const deadline = Date.now() + BROWSER_START_TIMEOUT_MS;
  while (Date.now() < deadline && !signal?.aborted) {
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
    await sleep(150, signal);
  }
  return null;
}

const COMPUTED_STYLE_SCRIPT = `(() => {
  const cs = (el) => el ? getComputedStyle(el) : null;
  const pick = (s, keys) => {
    if (!s) return undefined;
    const out = {};
    for (const k of keys) if (s[k]) out[k] = s[k];
    return out;
  };
  const body = cs(document.body);
  const root = cs(document.documentElement);
  const h1 = document.querySelector("h1");
  const nav = document.querySelector("header, nav");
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
    .map((el) => el.innerText.trim().replace(/\\s+/g, " "))
    .filter((t) => t && t.length <= 120)
    .slice(0, 6);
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
  return {
    finalUrl: location.href,
    title: document.title.slice(0, 120) || undefined,
    body: pick(body, ["backgroundColor", "color", "fontFamily", "fontSize"]),
    rootBackground: root?.backgroundColor !== "rgba(0, 0, 0, 0)" ? root?.backgroundColor : undefined,
    headerBackground: nav ? cs(nav).backgroundColor : undefined,
    headingStyle: pick(cs(h1), ["fontFamily", "fontSize", "fontWeight", "letterSpacing", "lineHeight", "color"]),
    buttonStyle: pick(cs(btn), ["backgroundColor", "color", "borderRadius", "fontFamily", "fontSize", "fontWeight"]),
    palette: palette.length ? palette : undefined,
    headings: headings.length ? headings : undefined,
    cssVariables: Object.keys(cssVars).length ? cssVars : undefined,
  };
})()`;

export async function captureWebsiteWithBrowser(
  url,
  { browserPath = findBrowser(), signal } = {},
) {
  if (!browserPath || !isPublicUrl(url) || typeof globalThis.WebSocket !== "function") {
    return null;
  }
  const dir = mkdtempSync(join(tmpdir(), "duka-webref-"));
  let child;
  let ws;
  try {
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
      "--hide-scrollbars",
      `--user-data-dir=${dir}`,
      "--window-size=1280,800",
      `--remote-debugging-port=${port}`,
      "about:blank",
    ];
    child = spawn(browserPath, args, {
      windowsHide: true,
      stdio: "ignore",
    });
    const onAbort = () => {
      try {
        child?.kill("SIGKILL");
      } catch {}
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    try {
      const wsUrl = await waitForPageTarget(port, signal);
      if (!wsUrl || signal?.aborted) return null;

      ws = new WebSocket(wsUrl);
      let nextId = 1;
      const pending = new Map();
      const waiters = [];

      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Error("CDP connect timeout")), 5000);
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
        } else if (msg.method) {
          for (let i = waiters.length - 1; i >= 0; i--) {
            if (waiters[i].method === msg.method) {
              const [w] = waiters.splice(i, 1);
              w.resolve(msg.params);
            }
          }
        }
      });

      const send = (method, params = {}) =>
        new Promise((resolve, reject) => {
          const id = nextId++;
          const timer = setTimeout(() => {
            pending.delete(id);
            reject(Error(`CDP timeout: ${method}`));
          }, PAGE_LOAD_TIMEOUT_MS);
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

      const waitEvent = (method, timeoutMs) =>
        new Promise((resolve) => {
          const waiter = { method, resolve: (val) => { clearTimeout(timer); resolve(val); } };
          const timer = setTimeout(() => {
            const idx = waiters.indexOf(waiter);
            if (idx >= 0) waiters.splice(idx, 1);
            resolve(null);
          }, timeoutMs);
          waiters.push(waiter);
        });

      await send("Page.enable");
      await send("Emulation.setDeviceMetricsOverride", {
        width: 1280,
        height: 800,
        deviceScaleFactor: 1,
        mobile: false,
      });
      const loaded = waitEvent("Page.loadEventFired", PAGE_LOAD_TIMEOUT_MS);
      await send("Page.navigate", { url });
      await loaded;
      await sleep(SETTLE_MS, signal);
      if (signal?.aborted) return null;

      let computed = null;
      try {
        const evalRes = await send("Runtime.evaluate", {
          expression: COMPUTED_STYLE_SCRIPT,
          returnByValue: true,
        });
        computed = evalRes?.result?.value ?? null;
      } catch {}

      let screenshot = null;
      for (const quality of [82, 65]) {
        const shot = await send("Page.captureScreenshot", {
          format: "jpeg",
          quality,
        });
        if (!shot?.data) continue;
        const byteLen = Buffer.from(shot.data, "base64").length;
        const dataUrl = `data:image/jpeg;base64,${shot.data}`;
        if (
          byteLen <= MAX_IMAGE_BYTES &&
          dataUrl.length <= MAX_BASE64_DATA_URL_LENGTH
        ) {
          screenshot = dataUrl;
          break;
        }
      }

      return { computed, screenshot };
    } finally {
      signal?.removeEventListener("abort", onAbort);
    }
  } catch {
    if (signal?.aborted) throw signal.reason ?? Error("Abgebrochen.");
    return null;
  } finally {
    try {
      ws?.close();
    } catch {}
    if (child && child.exitCode === null) {
      const closed = new Promise((resolve) => {
        const timer = setTimeout(resolve, 1500);
        child.once("close", () => {
          clearTimeout(timer);
          resolve();
        });
      });
      try {
        child.kill("SIGKILL");
      } catch {}
      await closed;
    }
    try {
      rmSync(dir, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 100,
      });
    } catch {}
  }
}

export async function fetchWebsiteReferences(
  promptText,
  {
    signal,
    maxUrls = 2,
    browserPath = findBrowser(),
    screenshot = true,
  } = {},
) {
  if (process.env.DUKA_DISABLE_WEB_FETCH === "1" || maxUrls <= 0) {
    return { references: [], images: [] };
  }
  const urls = extractReferenceUrls(promptText, maxUrls);
  if (!urls.length) return { references: [], images: [] };
  const references = [];
  const images = [];
  for (const url of urls) {
    signal?.throwIfAborted();
    const [hints, captured] = await Promise.all([
      fetchWebsiteStyleHints(url, { signal }),
      screenshot
        ? captureWebsiteWithBrowser(url, { browserPath, signal })
        : Promise.resolve(null),
    ]);
    const entry = {
      url,
      ...(hints ?? {}),
      ...(captured?.computed
        ? {
            finalUrl: captured.computed.finalUrl ?? hints?.finalUrl,
            title: captured.computed.title ?? hints?.title,
            computedStyles: {
              body: captured.computed.body,
              rootBackground: captured.computed.rootBackground,
              headerBackground: captured.computed.headerBackground,
              headingStyle: captured.computed.headingStyle,
              buttonStyle: captured.computed.buttonStyle,
              palette: captured.computed.palette,
            },
            headings: captured.computed.headings ?? hints?.headings,
            cssVariables: {
              ...(hints?.cssVariables ?? {}),
              ...(captured.computed.cssVariables ?? {}),
            },
          }
        : {}),
    };
    if (entry.cssVariables && !Object.keys(entry.cssVariables).length) {
      delete entry.cssVariables;
    }
    if (captured?.screenshot) {
      images.push(captured.screenshot);
      entry.hasScreenshot = true;
    } else {
      entry.hasScreenshot = false;
    }
    references.push(entry);
  }
  return { references, images };
}
