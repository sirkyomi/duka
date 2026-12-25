use serde_json::{json, Value};
use std::{
    collections::HashMap,
    io::{BufRead, BufReader, Read, Write},
    net::{TcpListener, TcpStream},
    sync::{
        atomic::{AtomicU64, Ordering},
        mpsc, Arc, Mutex,
    },
    thread,
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tauri::{
    ipc::Channel,
    webview::{NewWindowResponse, PageLoadEvent, WebviewBuilder},
    AppHandle, LogicalPosition, LogicalSize, Manager, Position, Rect, Size, Webview, WebviewUrl,
};
use url::Url;

const SNAPSHOT_SCRIPT: &str = r#"(() => {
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
    .map((el) => (el.innerText || "").trim().replace(/\s+/g, " "))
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
  const bodyText = (document.body?.innerText || "").replace(/\s+/g, " ").trim().slice(0, 1600);
  const links = [];
  const seenLinks = new Set();
  for (const a of document.querySelectorAll("a[href]")) {
    const r = a.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    const text = (a.innerText || a.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ").slice(0, 80);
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
})()"#;

const DDG_RESULTS_SCRIPT: &str = r#"(() => {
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
    if (!/^https?:\/\//i.test(href)) continue;
    const title = (link.textContent || "").trim().replace(/\s+/g, " ").slice(0, 140);
    const snippetEl = el.querySelector(".result__snippet, .result-snippet");
    const snippet = (snippetEl?.textContent || "").trim().replace(/\s+/g, " ").slice(0, 260);
    if (!title) continue;
    results.push({ title, url: href, snippet });
    if (results.length >= 8) break;
  }
  return results;
})()"#;

const EXTRACT_ASSETS_SCRIPT: &str = r##"(async () => {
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
})()"##;

#[derive(Clone, Debug)]
struct BoundsCache {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    zoom: f64,
    visible: bool,
}

#[derive(Clone, Debug)]
struct ScreenMeta {
    id: String,
    label: String,
    url: String,
    title: String,
    loading: bool,
    can_go_back: bool,
    can_go_forward: bool,
    agent_owned: bool,
    agent_controlled: bool,
    action_label: String,
    width: f64,
    height: f64,
    preset: String,
    bounds: Option<BoundsCache>,
    order: u64,
}

#[derive(Default)]
pub struct CanvasBrowserState {
    screens: Arc<Mutex<HashMap<String, ScreenMeta>>>,
    load_waiters: Arc<Mutex<HashMap<String, Vec<mpsc::Sender<()>>>>>,
    subscriber: Arc<Mutex<Option<Channel<Value>>>>,
    bridge: Arc<Mutex<Option<(u16, String)>>>,
    seq: AtomicU64,
}

fn webview_label(id: &str) -> String {
    let clean: String = id
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' })
        .collect();
    format!("cb-{clean}")
}

fn generate_token() -> String {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let pid = std::process::id() as u128;
    let mixed1 = nanos.wrapping_mul(6364136223846793005).wrapping_add(pid);
    let mixed2 = mixed1.rotate_left(37).wrapping_mul(1442695040888963407);
    format!("{:032x}{:016x}", mixed1, mixed2 as u64)
}

fn percent_encode_query(input: &str) -> String {
    let mut out = String::new();
    for b in input.as_bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(*b as char);
            }
            b' ' => out.push_str("%20"),
            _ => out.push_str(&format!("%{:02X}", b)),
        }
    }
    out
}

pub fn normalize_browser_url(raw: &str, allow_local: bool, search_html: bool) -> Result<Url, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("Bitte eine URL oder einen Suchbegriff eingeben.".into());
    }
    let has_scheme = trimmed
        .split_once(':')
        .map(|(s, _)| {
            !s.is_empty()
                && s.chars().next().unwrap().is_ascii_alphabetic()
                && s.chars()
                    .all(|c| c.is_ascii_alphanumeric() || matches!(c, '+' | '-' | '.'))
        })
        .unwrap_or(false);

    if has_scheme {
        let lower = trimmed.to_ascii_lowercase();
        if !lower.starts_with("http://") && !lower.starts_with("https://") {
            return Err("Nur HTTP- und HTTPS-Adressen werden unterstützt.".into());
        }
    }

    let is_local_bare = {
        let l = trimmed.to_ascii_lowercase();
        l.starts_with("localhost") || l.starts_with("127.0.0.1") || l.starts_with("[::1]")
    };

    let candidate = if !has_scheme && (trimmed.contains(' ') || (!trimmed.contains('.') && !is_local_bare)) {
        let encoded = percent_encode_query(trimmed);
        if search_html {
            format!("https://html.duckduckgo.com/html/?q={encoded}")
        } else {
            format!("https://duckduckgo.com/?q={encoded}")
        }
    } else if !has_scheme {
        if is_local_bare {
            format!("http://{trimmed}")
        } else {
            format!("https://{trimmed}")
        }
    } else {
        trimmed.to_string()
    };

    let parsed = Url::parse(&candidate).map_err(|_| "Ungültige URL.".to_string())?;
    if !matches!(parsed.scheme(), "http" | "https") {
        return Err("Nur HTTP- und HTTPS-Adressen werden unterstützt.".into());
    }
    if !allow_local {
        if let Some(host) = parsed.host_str() {
            let h = host.to_ascii_lowercase();
            if h == "localhost"
                || h.ends_with(".localhost")
                || h.ends_with(".local")
                || h == "127.0.0.1"
                || h == "::1"
                || h.starts_with("10.")
                || h.starts_with("192.168.")
                || h.starts_with("169.254.")
            {
                return Err("Lokale oder private URLs sind für den Agenten deaktiviert.".into());
            }
        }
    }
    Ok(parsed)
}

fn emit_event(state: &CanvasBrowserState, payload: Value) {
    if let Some(ch) = state.subscriber.lock().unwrap().as_ref() {
        let _ = ch.send(payload);
    }
}

fn emit_screen_state(state: &CanvasBrowserState, meta: &ScreenMeta) {
    emit_event(
        state,
        json!({
            "event": "browser_state",
            "id": meta.id,
            "url": meta.url,
            "title": meta.title,
            "loading": meta.loading,
            "canGoBack": meta.can_go_back,
            "canGoForward": meta.can_go_forward,
            "agentOwned": meta.agent_owned,
            "agentControlled": meta.agent_controlled,
            "actionLabel": meta.action_label,
            "width": meta.width,
            "height": meta.height,
            "preset": meta.preset,
        }),
    );
}

#[cfg(windows)]
fn cdp_call(wv: &Webview, method: &str, params: Value, timeout: Duration) -> Result<Value, String> {
    use webview2_com::CallDevToolsProtocolMethodCompletedHandler;
    use windows_core::PCWSTR;

    let method_owned = method.to_string();
    let params_str = params.to_string();
    let (tx, rx) = mpsc::channel::<Result<String, String>>();

    wv.with_webview(move |platform| {
        let res = (|| -> Result<(), String> {
            unsafe {
                let controller = platform.controller();
                let core = controller
                    .CoreWebView2()
                    .map_err(|e| format!("CoreWebView2 fehlt: {e}"))?;
                let method_w: Vec<u16> = method_owned.encode_utf16().chain(Some(0)).collect();
                let params_w: Vec<u16> = params_str.encode_utf16().chain(Some(0)).collect();
                let tx_cb = tx.clone();
                let handler = CallDevToolsProtocolMethodCompletedHandler::create(Box::new(
                    move |hr: windows_core::Result<()>, result_str: String| {
                        if hr.is_ok() {
                            let _ = tx_cb.send(Ok(result_str));
                        } else {
                            let _ = tx_cb.send(Err(format!("CDP-Fehler: {hr:?}")));
                        }
                        Ok(())
                    },
                ));
                let call_res = core.CallDevToolsProtocolMethod(
                    PCWSTR(method_w.as_ptr()),
                    PCWSTR(params_w.as_ptr()),
                    &handler,
                );
                if let Err(e) = call_res {
                    let _ = tx.send(Err(format!("CDP-Aufruf fehlgeschlagen: {e}")));
                }
            }
            Ok(())
        })();
        if let Err(e) = res {
            let _ = tx.send(Err(e));
        }
    })
    .map_err(|e| e.to_string())?;

    let raw = rx
        .recv_timeout(timeout)
        .map_err(|_| format!("CDP-Timeout: {method}"))??;
    serde_json::from_str::<Value>(&raw).map_err(|e| format!("Ungültige CDP-Antwort: {e}"))
}

#[cfg(not(windows))]
fn cdp_call(_wv: &Webview, _method: &str, _params: Value, _timeout: Duration) -> Result<Value, String> {
    Err("CDP-Bridge ist aktuell nur unter Windows WebView2 verfügbar.".into())
}

#[cfg(windows)]
fn nav_history_flags(wv: &Webview) -> (bool, bool) {
    let (tx, rx) = mpsc::channel::<(bool, bool)>();
    let _ = wv.with_webview(move |platform| {
        unsafe {
            let mut back = windows_core::BOOL(0);
            let mut fwd = windows_core::BOOL(0);
            if let Ok(core) = platform.controller().CoreWebView2() {
                let _ = core.CanGoBack(&mut back);
                let _ = core.CanGoForward(&mut fwd);
            }
            let _ = tx.send((back.as_bool(), fwd.as_bool()));
        }
    });
    rx.recv_timeout(Duration::from_millis(800)).unwrap_or((false, false))
}

#[cfg(not(windows))]
fn nav_history_flags(_wv: &Webview) -> (bool, bool) {
    (true, false)
}

#[cfg(windows)]
fn native_nav_action(wv: &Webview, action: &str) -> Result<(), String> {
    let act = action.to_string();
    wv.with_webview(move |platform| unsafe {
        if let Ok(core) = platform.controller().CoreWebView2() {
            match act.as_str() {
                "back" => {
                    let _ = core.GoBack();
                }
                "forward" => {
                    let _ = core.GoForward();
                }
                "reload" => {
                    let _ = core.Reload();
                }
                _ => {}
            }
        }
    })
    .map_err(|e| e.to_string())
}

#[cfg(not(windows))]
fn native_nav_action(wv: &Webview, action: &str) -> Result<(), String> {
    let js = match action {
        "back" => "history.back()",
        "forward" => "history.forward()",
        "reload" => "location.reload()",
        _ => return Ok(()),
    };
    wv.eval(js).map_err(|e| e.to_string())
}

fn eval_async_json(wv: &Webview, expression: &str, timeout: Duration) -> Result<Value, String> {
    let res = cdp_call(
        wv,
        "Runtime.evaluate",
        json!({
            "expression": expression,
            "awaitPromise": true,
            "returnByValue": true
        }),
        timeout,
    )?;
    if let Some(exc) = res.get("exceptionDetails") {
        return Err(format!("JS-Fehler: {exc}"));
    }
    Ok(res
        .get("result")
        .and_then(|r| r.get("value"))
        .cloned()
        .unwrap_or(Value::Null))
}

fn capture_jpeg_base64(wv: &Webview, quality: u8) -> Option<String> {
    for q in [quality, 60] {
        if let Ok(val) = cdp_call(
            wv,
            "Page.captureScreenshot",
            json!({ "format": "jpeg", "quality": q }),
            Duration::from_secs(6),
        ) {
            if let Some(data) = val.get("data").and_then(|d| d.as_str()) {
                if data.len() <= 1_350_000 {
                    return Some(data.to_string());
                }
            }
        }
    }
    None
}

fn capture_element_png_base64(wv: &Webview, x: f64, y: f64, width: f64, height: f64) -> Option<String> {
    let val = cdp_call(
        wv,
        "Page.captureScreenshot",
        json!({
            "format": "png",
            "omitBackground": true,
            "clip": {
                "x": x.max(0.0),
                "y": y.max(0.0),
                "width": width.clamp(12.0, 600.0),
                "height": height.clamp(12.0, 300.0),
                "scale": 2
            }
        }),
        Duration::from_secs(5),
    )
    .ok()?;
    let data = val.get("data")?.as_str()?;
    if data.len() <= 1_350_000 {
        Some(data.to_string())
    } else {
        None
    }
}

fn get_webview_by_id(app: &AppHandle, id: &str) -> Result<Webview, String> {
    let label = webview_label(id);
    app.get_webview(&label)
        .ok_or_else(|| format!("Browser-Screen '{id}' nicht gefunden."))
}

fn collect_snapshot(app: &AppHandle, id: &str, include_assets: bool) -> Result<Value, String> {
    let wv = get_webview_by_id(app, id)?;
    let (can_back, can_fwd) = nav_history_flags(&wv);
    let info = eval_async_json(&wv, SNAPSHOT_SCRIPT, Duration::from_secs(8)).unwrap_or(Value::Null);
    let raw_assets = if include_assets {
        eval_async_json(&wv, EXTRACT_ASSETS_SCRIPT, Duration::from_secs(10))
            .ok()
            .and_then(|v| v.as_array().cloned())
            .unwrap_or_default()
    } else {
        Vec::new()
    };
    let screenshot_b64 = capture_jpeg_base64(&wv, 76);

    let url = info["url"]
        .as_str()
        .map(String::from)
        .or_else(|| wv.url().ok().map(|u| u.to_string()))
        .unwrap_or_default();
    let title = info["title"].as_str().unwrap_or_default().to_string();

    let state = app.state::<CanvasBrowserState>();
    let mut updated_meta = None;
    if let Some(meta) = state.screens.lock().unwrap().get_mut(id) {
        if !url.is_empty() && url != "about:blank" {
            meta.url = url.clone();
        }
        if !title.is_empty() {
            meta.title = title.clone();
        }
        meta.can_go_back = can_back;
        meta.can_go_forward = can_fwd;
        meta.loading = false;
        updated_meta = Some(meta.clone());
    }
    if let Some(meta) = updated_meta {
        emit_screen_state(&state, &meta);
    }

    if let Some(ref b64) = screenshot_b64 {
        emit_event(
            &state,
            json!({
                "event": "browser_snapshot",
                "id": id,
                "url": url,
                "title": title,
                "screenshot": b64,
            }),
        );
    }

    Ok(json!({
        "id": id,
        "url": url,
        "title": title,
        "computedStyles": info.get("computedStyles").cloned().unwrap_or(Value::Null),
        "textSummary": info.get("textSummary").cloned().unwrap_or(Value::Null),
        "links": info.get("links").cloned().unwrap_or(Value::Null),
        "screenshot": screenshot_b64.as_ref().map(|b| format!("data:image/jpeg;base64,{b}")),
        "screenshotBase64": screenshot_b64,
        "rawAssets": raw_assets,
    }))
}

fn create_screen_internal(
    app: &AppHandle,
    id: String,
    raw_url: String,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    zoom: f64,
    visible: bool,
    preset: String,
    agent_owned: bool,
) -> Result<Value, String> {
    let parsed = normalize_browser_url(&raw_url, true, false)?;
    let label = webview_label(&id);

    if let Some(existing) = app.get_webview(&label) {
        let _ = existing.navigate(parsed.clone());
        return Ok(json!({ "id": id, "url": parsed.to_string(), "reused": true }));
    }

    let window = app
        .get_window("main")
        .or_else(|| app.windows().into_values().next())
        .ok_or("Hauptfenster nicht gefunden.")?;

    let state = app.state::<CanvasBrowserState>();
    let order = state.seq.fetch_add(1, Ordering::SeqCst);
    let meta = ScreenMeta {
        id: id.clone(),
        label: label.clone(),
        url: parsed.to_string(),
        title: parsed.host_str().unwrap_or("Browser").to_string(),
        loading: true,
        can_go_back: false,
        can_go_forward: false,
        agent_owned,
        agent_controlled: agent_owned,
        action_label: if agent_owned {
            format!("Öffnet {}", parsed)
        } else {
            String::new()
        },
        width,
        height,
        preset,
        bounds: Some(BoundsCache {
            x,
            y,
            width,
            height,
            zoom,
            visible,
        }),
        order,
    };
    state.screens.lock().unwrap().insert(id.clone(), meta.clone());

    let app_for_load = app.clone();
    let id_for_load = id.clone();
    let app_for_title = app.clone();
    let id_for_title = id.clone();
    let app_for_newwin = app.clone();
    let label_for_newwin = label.clone();

    let builder = WebviewBuilder::new(&label, WebviewUrl::External(parsed.clone()))
        .on_navigation(|u| matches!(u.scheme(), "http" | "https" | "about"))
        .on_new_window(move |target_url, _features| {
            if matches!(target_url.scheme(), "http" | "https") {
                if let Some(wv) = app_for_newwin.get_webview(&label_for_newwin) {
                    let _ = wv.navigate(target_url);
                }
            }
            NewWindowResponse::Deny
        })
        .on_document_title_changed(move |_wv, next_title| {
            let st = app_for_title.state::<CanvasBrowserState>();
            let maybe = {
                let mut map = st.screens.lock().unwrap();
                if let Some(m) = map.get_mut(&id_for_title) {
                    m.title = next_title;
                    Some(m.clone())
                } else {
                    None
                }
            };
            if let Some(m) = maybe {
                emit_screen_state(&st, &m);
            }
        })
        .on_page_load(move |wv, payload| {
            let st = app_for_load.state::<CanvasBrowserState>();
            let is_finished = matches!(payload.event(), PageLoadEvent::Finished);
            let url_str = payload.url().to_string();
            let maybe = {
                let mut map = st.screens.lock().unwrap();
                if let Some(m) = map.get_mut(&id_for_load) {
                    if !url_str.is_empty() && url_str != "about:blank" {
                        m.url = url_str;
                    }
                    m.loading = !is_finished;
                    Some(m.clone())
                } else {
                    None
                }
            };
            if let Some(m) = maybe {
                emit_screen_state(&st, &m);
            }
            if is_finished {
                if let Some(waiters) = st.load_waiters.lock().unwrap().remove(&id_for_load) {
                    for tx in waiters {
                        let _ = tx.send(());
                    }
                }
                let app_bg = app_for_load.clone();
                let id_bg = id_for_load.clone();
                let wv_bg = wv.clone();
                thread::spawn(move || {
                    thread::sleep(Duration::from_millis(450));
                    let (can_back, can_fwd) = nav_history_flags(&wv_bg);
                    let st_bg = app_bg.state::<CanvasBrowserState>();
                    let maybe_m = {
                        let mut map = st_bg.screens.lock().unwrap();
                        if let Some(m) = map.get_mut(&id_bg) {
                            m.can_go_back = can_back;
                            m.can_go_forward = can_fwd;
                            Some(m.clone())
                        } else {
                            None
                        }
                    };
                    if let Some(m) = maybe_m {
                        emit_screen_state(&st_bg, &m);
                    }
                    if let Some(b64) = capture_jpeg_base64(&wv_bg, 72) {
                        let cur_url = wv_bg.url().ok().map(|u| u.to_string()).unwrap_or_default();
                        emit_event(
                            &st_bg,
                            json!({
                                "event": "browser_snapshot",
                                "id": id_bg,
                                "url": cur_url,
                                "screenshot": b64,
                            }),
                        );
                    }
                });
            }
        });

    let safe_x = if x.is_finite() && x >= 0.0 { x } else { 420.0 };
    let safe_y = if y.is_finite() && y >= 0.0 { y } else { 120.0 };
    let safe_w = width.max(120.0);
    let safe_h = height.max(120.0);
    let wv = window
        .add_child(
            builder,
            LogicalPosition::new(safe_x, safe_y),
            LogicalSize::new(safe_w, safe_h),
        )
        .map_err(|e| format!("Browser-View konnte nicht erstellt werden: {e}"))?;

    let latest_bounds = state
        .screens
        .lock()
        .unwrap()
        .get(&id)
        .and_then(|m| m.bounds.clone());

    if let Some(b) = latest_bounds {
        let clamped_zoom = b.zoom.clamp(0.25, 4.0);
        let _ = wv.set_bounds(Rect {
            position: Position::Logical(LogicalPosition::new(b.x.max(0.0), b.y.max(0.0))),
            size: Size::Logical(LogicalSize::new(b.width.max(60.0), b.height.max(60.0))),
        });
        let _ = wv.set_zoom(clamped_zoom);
        if b.visible {
            let _ = wv.show();
        } else {
            let _ = wv.hide();
        }
    } else {
        let clamped_zoom = zoom.clamp(0.25, 4.0);
        let _ = wv.set_zoom(clamped_zoom);
        if !visible {
            let _ = wv.hide();
        }
    }

    emit_screen_state(&state, &meta);
    emit_event(&state, json!({ "event": "browser_ready", "id": id }));
    Ok(json!({
        "id": id,
        "url": parsed.to_string(),
        "title": meta.title,
    }))
}

fn wait_for_load(state: &CanvasBrowserState, id: &str, timeout: Duration) {
    let (tx, rx) = mpsc::channel::<()>();
    state
        .load_waiters
        .lock()
        .unwrap()
        .entry(id.to_string())
        .or_default()
        .push(tx);
    let _ = rx.recv_timeout(timeout);
}

fn handle_bridge_rpc(app: &AppHandle, action: &str, data: Value) -> Result<Value, String> {
    let state = app.state::<CanvasBrowserState>();
    match action {
        "getAllSnapshots" => {
            let mut list: Vec<ScreenMeta> = state
                .screens
                .lock()
                .unwrap()
                .values()
                .cloned()
                .collect();
            list.sort_by_key(|m| m.order);
            let mut snapshots = Vec::new();
            for meta in list {
                if let Ok(snap) = collect_snapshot(app, &meta.id, true) {
                    snapshots.push(snap);
                }
            }
            Ok(json!({ "screens": snapshots }))
        }
        "getSnapshot" => {
            let target_id = data["id"].as_str().map(String::from).or_else(|| {
                let map = state.screens.lock().unwrap();
                map.values()
                    .max_by_key(|m| m.order)
                    .map(|m| m.id.clone())
            });
            if let Some(id) = target_id {
                collect_snapshot(app, &id, true)
            } else {
                Ok(Value::Null)
            }
        }
        "navigate" => {
            let raw_url = data["url"].as_str().ok_or("URL fehlt.")?;
            let allow_local = data["allowLocal"].as_bool().unwrap_or(false);
            let parsed = normalize_browser_url(raw_url, allow_local, false)?;
            let label = data["label"]
                .as_str()
                .map(String::from)
                .unwrap_or_else(|| format!("Öffnet {parsed}"));
            let target_id = pick_or_create_agent_screen(app, data["id"].as_str(), &parsed.to_string(), &label)?;
            {
                let mut map = state.screens.lock().unwrap();
                if let Some(m) = map.get_mut(&target_id) {
                    m.agent_controlled = true;
                    m.action_label = label.clone();
                    m.loading = true;
                    emit_screen_state(&state, m);
                }
            }
            emit_event(
                &state,
                json!({
                    "event": "browser_activity",
                    "id": target_id,
                    "actor": "agent",
                    "action": "navigate",
                    "detail": parsed.to_string(),
                }),
            );
            let wv = get_webview_by_id(app, &target_id)?;
            let (tx, rx) = mpsc::channel::<()>();
            state
                .load_waiters
                .lock()
                .unwrap()
                .entry(target_id.clone())
                .or_default()
                .push(tx);
            wv.navigate(parsed).map_err(|e| e.to_string())?;
            let _ = rx.recv_timeout(Duration::from_secs(12));
            thread::sleep(Duration::from_millis(850));
            collect_snapshot(app, &target_id, true)
        }
        "search" => {
            let query = data["query"].as_str().ok_or("Suchbegriff fehlt.")?.trim();
            if query.is_empty() {
                return Err("Suchbegriff fehlt.".into());
            }
            let search_url = format!(
                "https://html.duckduckgo.com/html/?q={}",
                percent_encode_query(query)
            );
            let parsed = Url::parse(&search_url).map_err(|e| e.to_string())?;
            let label = format!("Sucht: {query}");
            let target_id = pick_or_create_agent_screen(app, data["id"].as_str(), &search_url, &label)?;
            {
                let mut map = state.screens.lock().unwrap();
                if let Some(m) = map.get_mut(&target_id) {
                    m.agent_controlled = true;
                    m.action_label = label.clone();
                    m.loading = true;
                    emit_screen_state(&state, m);
                }
            }
            emit_event(
                &state,
                json!({
                    "event": "browser_activity",
                    "id": target_id,
                    "actor": "agent",
                    "action": "search",
                    "detail": query,
                }),
            );
            let wv = get_webview_by_id(app, &target_id)?;
            let (tx, rx) = mpsc::channel::<()>();
            state
                .load_waiters
                .lock()
                .unwrap()
                .entry(target_id.clone())
                .or_default()
                .push(tx);
            wv.navigate(parsed).map_err(|e| e.to_string())?;
            let _ = rx.recv_timeout(Duration::from_secs(12));
            thread::sleep(Duration::from_millis(700));
            let results = eval_async_json(&wv, DDG_RESULTS_SCRIPT, Duration::from_secs(6))
                .unwrap_or_else(|_| json!([]));
            let screenshot_b64 = capture_jpeg_base64(&wv, 74);
            if let Some(ref b64) = screenshot_b64 {
                emit_event(
                    &state,
                    json!({
                        "event": "browser_snapshot",
                        "id": target_id,
                        "url": search_url,
                        "screenshot": b64,
                    }),
                );
            }
            Ok(json!({
                "id": target_id,
                "query": query,
                "url": search_url,
                "title": format!("Suche: {query}"),
                "results": results,
                "screenshot": screenshot_b64.as_ref().map(|b| format!("data:image/jpeg;base64,{b}")),
            }))
        }
        "scroll" => {
            let delta_y = data["deltaY"].as_f64().unwrap_or(600.0);
            let target_id = resolve_active_screen_id(&state, data["id"].as_str())
                .ok_or("Kein Browser-Screen geöffnet.")?;
            let wv = get_webview_by_id(app, &target_id)?;
            let _ = eval_async_json(
                &wv,
                &format!("window.scrollBy(0, {})", delta_y),
                Duration::from_secs(4),
            );
            thread::sleep(Duration::from_millis(350));
            collect_snapshot(app, &target_id, true)
        }
        "click" => {
            let target_id = resolve_active_screen_id(&state, data["id"].as_str())
                .ok_or("Kein Browser-Screen geöffnet.")?;
            let wv = get_webview_by_id(app, &target_id)?;
            let selector = data["selector"].as_str().unwrap_or("");
            let text = data["text"].as_str().unwrap_or("").to_lowercase();
            let expr = format!(
                r#"(async () => {{
                  const selector = {};
                  const text = {};
                  let target = null;
                  if (selector) {{ try {{ target = document.querySelector(selector); }} catch {{}} }}
                  if (!target && text) {{
                    const cands = [...document.querySelectorAll("a, button, [role='button'], [role='link']")];
                    target = cands.find((el) => (el.innerText || el.getAttribute("aria-label") || "").toLowerCase().includes(text));
                  }}
                  if (!target) return {{ found: false }};
                  target.scrollIntoView({{ behavior: "instant", block: "center" }});
                  const prev = target.style.outline;
                  target.style.outline = "3px solid #2563eb";
                  await new Promise((r) => setTimeout(r, 320));
                  target.style.outline = prev;
                  target.click();
                  return {{ found: true }};
                }})()"#,
                serde_json::to_string(selector).unwrap(),
                serde_json::to_string(&text).unwrap(),
            );
            let _ = eval_async_json(&wv, &expr, Duration::from_secs(6));
            thread::sleep(Duration::from_millis(750));
            collect_snapshot(app, &target_id, true)
        }
        "setAgentControl" => {
            let active = data["active"].as_bool().unwrap_or(false);
            let label = data["label"].as_str().unwrap_or("").to_string();
            let target = data["id"].as_str();
            let metas: Vec<ScreenMeta> = {
                let mut map = state.screens.lock().unwrap();
                let mut updated = Vec::new();
                for m in map.values_mut() {
                    if target.is_none() || target == Some(m.id.as_str()) {
                        if active && target.is_none() && !m.agent_owned {
                            continue;
                        }
                        m.agent_controlled = active;
                        m.action_label = if active { label.clone() } else { String::new() };
                        updated.push(m.clone());
                    }
                }
                updated
            };
            for m in metas {
                emit_screen_state(&state, &m);
            }
            if !active {
                emit_event(&state, json!({ "event": "browser_ready", "id": target.unwrap_or("") }));
            }
            Ok(json!({ "ok": true }))
        }
        "pushAssets" => {
            let target_id = resolve_active_screen_id(&state, data["id"].as_str())
                .unwrap_or_default();
            if !target_id.is_empty() {
                emit_event(
                    &state,
                    json!({
                        "event": "browser_assets",
                        "id": target_id,
                        "assets": data["assets"],
                    }),
                );
            }
            Ok(json!({ "ok": true }))
        }
        "captureElementPng" => {
            let target_id = resolve_active_screen_id(&state, data["id"].as_str())
                .ok_or("Kein Browser-Screen geöffnet.")?;
            let wv = get_webview_by_id(app, &target_id)?;
            let x = data["x"].as_f64().unwrap_or(0.0);
            let y = data["y"].as_f64().unwrap_or(0.0);
            let w = data["width"].as_f64().unwrap_or(64.0);
            let h = data["height"].as_f64().unwrap_or(64.0);
            let png = capture_element_png_base64(&wv, x, y, w, h);
            Ok(json!({ "dataUrl": png.map(|b| format!("data:image/png;base64,{b}")) }))
        }
        "rasterizeDataUrl" => {
            let target_id = resolve_active_screen_id(&state, data["id"].as_str())
                .ok_or("Kein Browser-Screen geöffnet.")?;
            let wv = get_webview_by_id(app, &target_id)?;
            let data_url = data["dataUrl"].as_str().ok_or("dataUrl fehlt.")?;
            let max_side = data["maxSide"].as_u64().unwrap_or(512);
            let expr = format!(
                r#"(async () => {{
                  const img = new Image();
                  const ok = await new Promise((resolve) => {{
                    const t = setTimeout(() => resolve(false), 3000);
                    img.onload = () => {{ clearTimeout(t); resolve(true); }};
                    img.onerror = () => {{ clearTimeout(t); resolve(false); }};
                    img.src = {};
                  }});
                  if (!ok || !img.naturalWidth || !img.naturalHeight) return null;
                  const scale = Math.min(1, {} / Math.max(img.naturalWidth, img.naturalHeight));
                  const w = Math.max(1, Math.round(img.naturalWidth * scale));
                  const h = Math.max(1, Math.round(img.naturalHeight * scale));
                  const c = document.createElement("canvas");
                  c.width = w; c.height = h;
                  c.getContext("2d").drawImage(img, 0, 0, w, h);
                  let out = c.toDataURL("image/png");
                  let mime = "image/png";
                  if (out.length > 1350000) {{ out = c.toDataURL("image/jpeg", 0.85); mime = "image/jpeg"; }}
                  return {{ dataUrl: out, mimeType: mime, width: w, height: h }};
                }})()"#,
                serde_json::to_string(data_url).unwrap(),
                max_side
            );
            eval_async_json(&wv, &expr, Duration::from_secs(6))
        }
        _ => Err(format!("Unbekannte Browser-Aktion: {action}")),
    }
}

fn resolve_active_screen_id(state: &CanvasBrowserState, requested: Option<&str>) -> Option<String> {
    let map = state.screens.lock().unwrap();
    if let Some(id) = requested {
        if map.contains_key(id) {
            return Some(id.to_string());
        }
    }
    map.values()
        .filter(|m| m.agent_owned)
        .max_by_key(|m| m.order)
        .or_else(|| map.values().max_by_key(|m| m.order))
        .map(|m| m.id.clone())
}

fn pick_or_create_agent_screen(
    app: &AppHandle,
    requested_id: Option<&str>,
    url: &str,
    action_label: &str,
) -> Result<String, String> {
    let state = app.state::<CanvasBrowserState>();
    if let Some(existing_id) = resolve_active_screen_id(&state, requested_id) {
        return Ok(existing_id);
    }
    let id = format!("browser-agent-{}", state.seq.fetch_add(1, Ordering::SeqCst) + 1);
    create_screen_internal(
        app,
        id.clone(),
        url.to_string(),
        -2000.0,
        -2000.0,
        1280.0,
        800.0,
        1.0,
        false,
        "desktop".to_string(),
        true,
    )?;
    emit_event(
        &state,
        json!({
            "event": "browser_created",
            "screen": {
                "id": id,
                "url": url,
                "title": "Browser",
                "width": 1280,
                "height": 800,
                "preset": "desktop",
                "loading": true,
                "canGoBack": false,
                "canGoForward": false,
                "agentOwned": true,
                "agentControlled": true,
                "actionLabel": action_label,
                "assets": [],
            }
        }),
    );
    wait_for_load(&state, &id, Duration::from_millis(200));
    Ok(id)
}

fn handle_http_connection(mut stream: TcpStream, app: AppHandle, expected_token: String) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(10)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(30)));
    let mut reader = BufReader::new(match stream.try_clone() {
        Ok(s) => s,
        Err(_) => return,
    });
    let mut request_line = String::new();
    if reader.read_line(&mut request_line).is_err() {
        return;
    }
    let parts: Vec<&str> = request_line.split_whitespace().collect();
    if parts.len() < 2 || parts[0] != "POST" || parts[1] != "/rpc" {
        let _ = write_http_json(&mut stream, 404, &json!({ "error": "Not found" }));
        return;
    }
    let mut content_len: usize = 0;
    let mut token_ok = false;
    loop {
        let mut line = String::new();
        match reader.read_line(&mut line) {
            Ok(0) | Err(_) => return,
            Ok(_) => {
                let trimmed = line.trim();
                if trimmed.is_empty() {
                    break;
                }
                if let Some((k, v)) = trimmed.split_once(':') {
                    let key = k.trim().to_ascii_lowercase();
                    let val = v.trim();
                    if key == "content-length" {
                        content_len = val.parse().unwrap_or(0);
                    } else if key == "x-duka-token" && val == expected_token {
                        token_ok = true;
                    }
                }
            }
        }
    }
    if !token_ok {
        let _ = write_http_json(&mut stream, 403, &json!({ "error": "Unauthorized" }));
        return;
    }
    if content_len > 8_000_000 {
        let _ = write_http_json(&mut stream, 413, &json!({ "error": "Payload too large" }));
        return;
    }
    let mut body = vec![0u8; content_len];
    if content_len > 0 && reader.read_exact(&mut body).is_err() {
        return;
    }
    let parsed: Value = match serde_json::from_slice(&body) {
        Ok(v) => v,
        Err(_) => {
            let _ = write_http_json(&mut stream, 400, &json!({ "error": "Invalid JSON" }));
            return;
        }
    };
    let action = parsed["action"].as_str().unwrap_or("");
    let data = parsed.get("data").cloned().unwrap_or_else(|| json!({}));
    match handle_bridge_rpc(&app, action, data) {
        Ok(result) => {
            let _ = write_http_json(&mut stream, 200, &json!({ "result": result }));
        }
        Err(err) => {
            let _ = write_http_json(&mut stream, 500, &json!({ "error": err }));
        }
    }
}

fn write_http_json(stream: &mut TcpStream, status: u16, body: &Value) -> std::io::Result<()> {
    let bytes = serde_json::to_vec(body).unwrap_or_else(|_| b"{}".to_vec());
    let reason = match status {
        200 => "OK",
        400 => "Bad Request",
        403 => "Forbidden",
        404 => "Not Found",
        413 => "Payload Too Large",
        _ => "Internal Server Error",
    };
    write!(
        stream,
        "HTTP/1.1 {status} {reason}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
        bytes.len()
    )?;
    stream.write_all(&bytes)?;
    stream.flush()
}

pub fn ensure_bridge_started(app: &AppHandle) -> Result<(u16, String), String> {
    let state = app.state::<CanvasBrowserState>();
    let mut guard = state.bridge.lock().unwrap();
    if let Some((port, ref token)) = *guard {
        return Ok((port, token.clone()));
    }
    let listener = TcpListener::bind("127.0.0.1:0")
        .map_err(|e| format!("Browser-Bridge konnte nicht gebunden werden: {e}"))?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let token = generate_token();
    let app_clone = app.clone();
    let token_clone = token.clone();
    thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            let app_req = app_clone.clone();
            let tok_req = token_clone.clone();
            thread::spawn(move || handle_http_connection(stream, app_req, tok_req));
        }
    });
    *guard = Some((port, token.clone()));
    Ok((port, token))
}

pub fn close_all_browsers(app: &AppHandle) {
    let state = app.state::<CanvasBrowserState>();
    let labels: Vec<String> = {
        let mut map = state.screens.lock().unwrap();
        let list = map.values().map(|m| m.label.clone()).collect();
        map.clear();
        list
    };
    for label in labels {
        if let Some(wv) = app.get_webview(&label) {
            let _ = wv.close();
        }
    }
}

#[tauri::command]
pub fn canvas_browser_subscribe(app: AppHandle, events: Channel<Value>) -> Result<(), String> {
    let state = app.state::<CanvasBrowserState>();
    *state.subscriber.lock().unwrap() = Some(events);
    Ok(())
}

#[tauri::command]
pub async fn canvas_browser_create(
    app: AppHandle,
    id: String,
    url: String,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    zoom: f64,
    visible: bool,
    preset: Option<String>,
    agent_owned: Option<bool>,
) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        create_screen_internal(
            &app,
            id,
            url,
            x,
            y,
            width,
            height,
            zoom,
            visible,
            preset.unwrap_or_else(|| "desktop".to_string()),
            agent_owned.unwrap_or(false),
        )
    })
    .await
    .map_err(|e| e.to_string())?
}

fn sync_screen_internal(
    app: &AppHandle,
    id: String,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    zoom: f64,
    visible: bool,
) -> Result<(), String> {
    let state = app.state::<CanvasBrowserState>();
    let clamped_zoom = zoom.clamp(0.25, 4.0);
    let safe_x = if x.is_finite() { x.max(0.0) } else { 0.0 };
    let safe_y = if y.is_finite() { y.max(0.0) } else { 0.0 };
    let safe_w = width.max(60.0);
    let safe_h = height.max(60.0);

    let prev = {
        let mut map = state.screens.lock().unwrap();
        if let Some(meta) = map.get_mut(&id) {
            let old = meta.bounds.clone();
            meta.bounds = Some(BoundsCache {
                x: safe_x,
                y: safe_y,
                width: safe_w,
                height: safe_h,
                zoom: clamped_zoom,
                visible,
            });
            old
        } else {
            None
        }
    };

    let Ok(wv) = get_webview_by_id(app, &id) else {
        // WebView is still initializing; stored bounds will be applied once ready.
        return Ok(());
    };

    let vis_changed = prev.as_ref().map(|p| p.visible != visible).unwrap_or(true);
    let bounds_changed = prev
        .as_ref()
        .map(|p| {
            (p.x - safe_x).abs() > 0.5
                || (p.y - safe_y).abs() > 0.5
                || (p.width - safe_w).abs() > 0.5
                || (p.height - safe_h).abs() > 0.5
        })
        .unwrap_or(true);
    let zoom_changed = prev
        .as_ref()
        .map(|p| (p.zoom - clamped_zoom).abs() > 0.002)
        .unwrap_or(true);

    if visible {
        if bounds_changed || vis_changed {
            let _ = wv.set_bounds(Rect {
                position: Position::Logical(LogicalPosition::new(safe_x, safe_y)),
                size: Size::Logical(LogicalSize::new(safe_w, safe_h)),
            });
        }
        if zoom_changed || vis_changed {
            let _ = wv.set_zoom(clamped_zoom);
        }
        let _ = wv.show();
    } else if vis_changed {
        let _ = wv.hide();
    }
    Ok(())
}

#[tauri::command]
pub async fn canvas_browser_sync(
    app: AppHandle,
    id: String,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    zoom: f64,
    visible: bool,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        sync_screen_internal(&app, id, x, y, width, height, zoom, visible)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn canvas_browser_navigate(
    app: AppHandle,
    id: String,
    url: String,
) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let parsed = normalize_browser_url(&url, true, false)?;
        let wv = get_webview_by_id(&app, &id)?;
        let state = app.state::<CanvasBrowserState>();
        if let Some(m) = state.screens.lock().unwrap().get_mut(&id) {
            m.url = parsed.to_string();
            m.loading = true;
            emit_screen_state(&state, m);
        }
        wv.navigate(parsed.clone()).map_err(|e| e.to_string())?;
        Ok(json!({ "url": parsed.to_string() }))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn canvas_browser_nav_action(
    app: AppHandle,
    id: String,
    action: String,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let wv = get_webview_by_id(&app, &id)?;
        native_nav_action(&wv, &action)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn canvas_browser_capture(app: AppHandle, id: String) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || collect_snapshot(&app, &id, true))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn canvas_browser_close(app: AppHandle, id: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<CanvasBrowserState>();
        let removed = state.screens.lock().unwrap().remove(&id);
        let label = removed.map(|m| m.label).unwrap_or_else(|| webview_label(&id));
        if let Some(wv) = app.get_webview(&label) {
            let _ = wv.close();
        }
        emit_event(&state, json!({ "event": "browser_closed", "id": id }));
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn canvas_browser_close_all(app: AppHandle) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        close_all_browsers(&app);
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}
