import { createServer, get as httpGet } from "node:http";
import { createHash, randomUUID } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  watch,
  writeFileSync,
} from "node:fs";
import { basename, join, resolve } from "node:path";
import { validate } from "./document.mjs";
import { overview, liveOverview } from "./overview.mjs";
import { render, overviewView } from "./render.mjs";
import { bytes, read, exists, json, publish, locked } from "./store.mjs";

const LIVE_CSP =
  "default-src 'none'; connect-src 'self'; img-src data:; font-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'";
const MAX_BODY_BYTES = 2 * 1024 * 1024;
const ALLOWED_QUICK_EFFECTS = new Set(["Layout", "Spacing", "Contrast", "Copy"]);

function hash(data) {
  return createHash("sha256")
    .update(data.toString().replaceAll("\r\n", "\n"))
    .digest("hex");
}

function slug(value) {
  if (
    typeof value !== "string" ||
    !/^[a-z0-9][a-z0-9_-]{0,79}$/.test(value) ||
    /^(con|prn|aux|nul|com\d|lpt\d|constructor)$/.test(value)
  )
    throw Error("Invalid screen key");
  return value;
}

function folder(id, v) {
  return "history/" + slug(id) + "/" + v;
}

async function lockedWithRetry(action, attempts = 20, delayMs = 75) {
  for (let i = 0; i < attempts; i++) {
    try {
      return await locked(action);
    } catch (error) {
      if (error?.code !== "EEXIST" || i === attempts - 1) throw error;
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}

function readJsonBody(req) {
  return new Promise((resolveBody, rejectBody) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        rejectBody(Object.assign(Error("Payload too large"), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (!chunks.length) return resolveBody({});
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          return rejectBody(
            Object.assign(Error("Expected JSON object"), { status: 400 }),
          );
        }
        resolveBody(parsed);
      } catch {
        rejectBody(Object.assign(Error("Invalid JSON"), { status: 400 }));
      }
    });
    req.on("error", rejectBody);
  });
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(body);
}

function isAllowedOrigin(origin, port) {
  if (!origin) return true;
  return (
    origin === `http://127.0.0.1:${port}` ||
    origin === `http://localhost:${port}` ||
    origin === `http://[::1]:${port}`
  );
}

function sanitizeSketches(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 20).map((item, idx) => {
    const points = Array.isArray(item?.points)
      ? item.points
          .slice(0, 500)
          .filter(
            (pt) =>
              Array.isArray(pt) &&
              pt.length >= 2 &&
              Number.isFinite(pt[0]) &&
              Number.isFinite(pt[1]),
          )
          .map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10])
      : [];
    const bounds =
      item?.bounds &&
      Number.isFinite(item.bounds.x) &&
      Number.isFinite(item.bounds.y) &&
      Number.isFinite(item.bounds.width) &&
      Number.isFinite(item.bounds.height)
        ? {
            x: Math.round(item.bounds.x * 10) / 10,
            y: Math.round(item.bounds.y * 10) / 10,
            width: Math.round(item.bounds.width * 10) / 10,
            height: Math.round(item.bounds.height * 10) / 10,
          }
        : null;
    return {
      id: Number.isSafeInteger(item?.id) ? item.id : idx + 1,
      points,
      bounds,
    };
  });
}

function formatStructuredRequest(req) {
  const lines = [
    `Screen: ${req.screenName} (${req.screenId})`,
    `Element: ${req.nodeId}${req.nodeName && req.nodeName !== req.nodeId ? " (" + req.nodeName + ")" : ""}`,
  ];
  if (req.quickEffects && req.quickEffects.length) {
    lines.push(`Quick effects: ${req.quickEffects.join(", ")}`);
  }
  if (req.sketches && req.sketches.length) {
    const sketchDesc = req.sketches
      .map((s) =>
        s.bounds
          ? `Sketch #${s.id} [x:${Math.round(s.bounds.x)}, y:${Math.round(s.bounds.y)}, w:${Math.round(s.bounds.width)}, h:${Math.round(s.bounds.height)}]`
          : `Sketch #${s.id}`,
      )
      .join("; ");
    lines.push(`Sketches: ${sketchDesc}`);
  }
  if (req.prompt) lines.push(`Request: ${req.prompt}`);
  return lines.join("\n");
}

function publicRequest(req) {
  if (!req) return null;
  return {
    id: req.id,
    screenId: req.screenId,
    screenName: req.screenName,
    nodeId: req.nodeId,
    nodeName: req.nodeName,
    prompt: req.prompt,
    quickEffects: req.quickEffects,
    sketches: req.sketches,
    manual: Boolean(req.manual),
    status: req.status,
    summary: req.summary ?? null,
    createdAt: req.createdAt,
    startedAt: req.startedAt ?? null,
    completedAt: req.completedAt ?? null,
    timedOutAt: req.timedOutAt ?? null,
    ackTimeoutMs: req.ackTimeoutMs,
    beforeVersion: req.beforeVersion,
    beforeSha256: req.beforeSha256,
    afterVersion: req.afterVersion ?? null,
    afterSha256: req.afterSha256 ?? null,
  };
}

export async function startLiveServer(options = {}) {
  if (!exists("project.json")) throw Error("Run init first");

  const host = options.host || "127.0.0.1";
  const requestedPort =
    options.port !== undefined && options.port !== null
      ? Number(options.port)
      : 4173;
  if (
    !Number.isInteger(requestedPort) ||
    requestedPort < 0 ||
    requestedPort > 65535
  ) {
    throw Error("Invalid port");
  }
  const rawAckTimeout =
    options.ackTimeoutMs !== undefined && options.ackTimeoutMs !== null
      ? Number(options.ackTimeoutMs)
      : 10000;
  if (!Number.isFinite(rawAckTimeout) || rawAckTimeout < 50) {
    throw Error("Invalid ack timeout");
  }
  const ackTimeoutMs = Math.round(rawAckTimeout);

  const dukaDir = resolve(".duka");
  const liveDir = join(dukaDir, "live");
  const sessionFile = join(liveDir, "session.json");
  const pendingFile = join(liveDir, "pending.json");

  const viewCache = new Map();
  const browserClients = new Set();
  const agentClients = new Set();

  let projectState = null;
  let activeRequest = null;
  let ackTimer = null;
  let lastAgentActivity = 0;
  let lastBroadcastAgentConnected = false;
  let lastDiskSignature = "";
  let refreshTimer = null;
  let pollInterval = null;
  let keepaliveInterval = null;
  let watchers = [];
  let closed = false;

  function writePendingFile(req) {
    try {
      mkdirSync(liveDir, { recursive: true });
      if (req) writeFileSync(pendingFile, json(publicRequest(req)));
      else rmSync(pendingFile, { force: true });
    } catch {
      // Best-effort local coordination file.
    }
  }

  function clearAckTimer() {
    if (ackTimer) {
      clearTimeout(ackTimer);
      ackTimer = null;
    }
  }

  function isAgentConnected() {
    return agentClients.size > 0 || Date.now() - lastAgentActivity < 30000;
  }

  function loadProjectState() {
    const project = read("project.json");
    if (project.format !== 1 || !Number.isSafeInteger(project.revision)) {
      throw Error("Unsupported project format");
    }
    const name = project.name || basename(process.cwd()) || "duka";
    const views = [];
    for (const [id, row] of Object.entries(project.screens)) {
      const screenKey = slug(id);
      const historyPath = folder(screenKey, row.latest) + "/design.duka";
      const screenPath = "screens/" + screenKey + ".duka";
      const data = exists(screenPath) ? bytes(screenPath) : bytes(historyPath);
      const sha256 = hash(data);
      const cacheKey = `${screenKey}:${row.latest}:${sha256}`;
      let entry = viewCache.get(cacheKey);
      if (!entry) {
        const rendered = overviewView(validate(JSON.parse(data)));
        entry = {
          id: screenKey,
          name: rendered.name,
          width: rendered.width,
          height: rendered.height,
          version: row.latest,
          sha256,
          svgDataUrl:
            "data:image/svg+xml;base64," +
            Buffer.from(rendered.svg).toString("base64"),
          boxes: rendered.boxes,
        };
        viewCache.set(cacheKey, entry);
      }
      views.push(entry);
    }
    // Trim stale cache entries to avoid unbounded memory growth.
    const activeKeys = new Set(
      views.map((v) => `${v.id}:${v.version}:${v.sha256}`),
    );
    for (const key of viewCache.keys()) {
      if (!activeKeys.has(key)) viewCache.delete(key);
    }
    return { projectName: name, revision: project.revision, views };
  }

  function diskSignature() {
    try {
      const st = statSync(join(dukaDir, "project.json"));
      let sig = `${st.mtimeMs}:${st.size}`;
      const project = read("project.json");
      for (const id of Object.keys(project.screens)) {
        const p = join(dukaDir, "screens", id + ".duka");
        if (existsSync(p)) {
          const s = statSync(p);
          sig += `|${id}:${s.mtimeMs}:${s.size}`;
        }
      }
      return sig;
    } catch {
      return lastDiskSignature;
    }
  }

  function clientPayload() {
    return {
      projectName: projectState.projectName,
      revision: projectState.revision,
      views: projectState.views,
      activeRequest: publicRequest(activeRequest),
      agentConnected: isAgentConnected(),
      ackTimeoutMs,
    };
  }

  function sendSse(clients, event, data) {
    const chunk = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of clients) {
      try {
        res.write(chunk);
      } catch {
        clients.delete(res);
      }
    }
  }

  function broadcastState() {
    const payload = clientPayload();
    lastBroadcastAgentConnected = payload.agentConnected;
    sendSse(browserClients, "state", payload);
  }

  function refreshFromDisk() {
    if (closed) return false;
    try {
      const next = loadProjectState();
      const prevRevision = projectState?.revision;
      const prevHashes = new Map(
        (projectState?.views ?? []).map((v) => [v.id, v.sha256]),
      );
      projectState = next;
      lastDiskSignature = diskSignature();

      let changed = prevRevision !== next.revision;
      if (!changed) {
        for (const v of next.views) {
          if (prevHashes.get(v.id) !== v.sha256) {
            changed = true;
            break;
          }
        }
      }

      if (
        activeRequest &&
        (activeRequest.status === "queued" ||
          activeRequest.status === "generating" ||
          activeRequest.status === "timeout")
      ) {
        const updatedView = next.views.find(
          (v) => v.id === activeRequest.screenId,
        );
        if (updatedView && updatedView.sha256 !== activeRequest.beforeSha256) {
          clearAckTimer();
          activeRequest.status = "review";
          activeRequest.afterVersion = updatedView.version;
          activeRequest.afterSha256 = updatedView.sha256;
          activeRequest.completedAt = new Date().toISOString();
          writePendingFile(null);
          changed = true;
        }
      }

      if (changed) broadcastState();
      return changed;
    } catch {
      return false;
    }
  }

  function scheduleRefresh() {
    if (closed || refreshTimer) return;
    refreshTimer = setTimeout(() => {
      refreshTimer = null;
      refreshFromDisk();
    }, 60);
  }

  async function restoreScreenFromRequest(req) {
    const screenKey = slug(req.screenId);
    const beforeBytes = req.beforeScreenBytes;
    const beforeSource = req.beforeSource;
    const beforeDoc = validate(JSON.parse(beforeBytes));

    await lockedWithRetry(() => {
      const project = read("project.json");
      const row = project.screens[screenKey];
      if (!row) throw Error("Unknown screen");
      const { png, svg, audit } = render(beforeDoc);
      const v = ++row.latest;
      const dir = folder(screenKey, v);
      if (exists(dir)) throw Error("Revision already exists: " + dir);

      const state = beforeSource ?? {
        source: beforeDoc,
        bindings: {},
        frozen: true,
      };
      const page = beforeDoc.pages.find(
        (p) => p.id === beforeDoc.meta.activePageId,
      );
      row.name = beforeDoc.nodes[beforeDoc.nodes[page.rootId].children[0]].name;
      row.bindings = state.bindings ?? {};
      row.frozen = !!state.frozen;
      row.versions.push({
        version: v,
        score: audit.score,
        sha256: hash(beforeBytes),
        date: new Date().toISOString(),
      });

      const files = new Map();
      files.set(dir + "/design.duka", beforeBytes);
      files.set(dir + "/preview.png", png);
      files.set(dir + "/design.svg", svg);
      files.set(dir + "/source.json", json(state));
      files.set(dir + "/audit.json", json(audit));
      files.set("screens/" + screenKey + ".duka", beforeBytes);
      files.set("previews/screens/" + screenKey + ".png", png);

      const entries = Object.entries(project.screens);
      if (entries.length) {
        const views = entries.map(([key, r]) => {
          const p = folder(key, r.latest) + "/design.duka";
          const data = files.get(p) ?? bytes(p);
          return overviewView(validate(JSON.parse(data)));
        });
        const projectName = project.name || basename(process.cwd()) || "duka";
        files.set("previews/overview.html", overview(projectName, views));
      }

      project.revision++;
      files.set("project.json", json(project));
      publish(files);
    });
  }

  projectState = loadProjectState();
  lastDiskSignature = diskSignature();

  let actualPort = requestedPort;

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url || "/", `http://${host}:${actualPort}`);
      const pathname = url.pathname;
      const method = req.method || "GET";

      if (method === "POST" && !isAllowedOrigin(req.headers.origin, actualPort)) {
        return sendJson(res, 403, { error: "Forbidden origin" });
      }

      if (method === "GET" && (pathname === "/" || pathname === "/overview.html")) {
        const html = liveOverview(projectState.projectName);
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Security-Policy": LIVE_CSP,
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        });
        return res.end(html);
      }

      if (method === "GET" && pathname === "/api/state") {
        refreshFromDisk();
        return sendJson(res, 200, clientPayload());
      }

      if (method === "GET" && pathname === "/api/events") {
        res.writeHead(200, {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-store",
          Connection: "keep-alive",
          "X-Content-Type-Options": "nosniff",
        });
        const initialPayload = clientPayload();
        if (browserClients.size === 0) {
          lastBroadcastAgentConnected = initialPayload.agentConnected;
        }
        res.write(`event: state\ndata: ${JSON.stringify(initialPayload)}\n\n`);
        browserClients.add(res);
        req.on("close", () => browserClients.delete(res));
        return;
      }

      if (method === "GET" && pathname === "/api/agent/events") {
        lastAgentActivity = Date.now();
        res.writeHead(200, {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-store",
          Connection: "keep-alive",
          "X-Content-Type-Options": "nosniff",
        });
        res.write(
          `event: connected\ndata: ${JSON.stringify({ pending: publicRequest(activeRequest) })}\n\n`,
        );
        agentClients.add(res);
        broadcastState();
        req.on("close", () => {
          agentClients.delete(res);
          if (agentClients.size === 0 && !activeRequest) {
            lastAgentActivity = 0;
          }
          broadcastState();
        });
        return;
      }

      if (method === "GET" && pathname === "/api/agent/pending") {
        lastAgentActivity = Date.now();
        return sendJson(res, 200, {
          request: publicRequest(activeRequest),
        });
      }

      if (method === "POST" && pathname === "/api/feedback") {
        if (activeRequest) {
          return sendJson(res, 409, {
            error: "Finish or cancel the active request first",
            activeRequest: publicRequest(activeRequest),
          });
        }
        const body = await readJsonBody(req);
        const screenId = slug(body.screenId);
        const view = projectState.views.find((v) => v.id === screenId);
        if (!view) return sendJson(res, 404, { error: "Unknown screen" });

        const nodeId =
          typeof body.nodeId === "string" && body.nodeId.trim()
            ? body.nodeId.trim().slice(0, 160)
            : "";
        if (!nodeId) return sendJson(res, 400, { error: "Missing nodeId" });

        const prompt =
          typeof body.prompt === "string" ? body.prompt.trim().slice(0, 10000) : "";
        const quickEffects = Array.isArray(body.quickEffects)
          ? [
              ...new Set(
                body.quickEffects
                  .map((e) => String(e))
                  .filter((e) => ALLOWED_QUICK_EFFECTS.has(e)),
              ),
            ]
          : [];
        const sketches = sanitizeSketches(body.sketches);
        if (!prompt && !quickEffects.length && !sketches.length) {
          return sendJson(res, 400, {
            error: "Provide a change description, quick effect, or sketch",
          });
        }

        const project = read("project.json");
        const row = project.screens[screenId];
        if (!row) return sendJson(res, 404, { error: "Unknown screen" });

        const screenPath = "screens/" + screenId + ".duka";
        const historyDir = folder(screenId, row.latest);
        const beforeScreenBytes = exists(screenPath)
          ? bytes(screenPath)
          : bytes(historyDir + "/design.duka");
        const beforeSource = exists(historyDir + "/source.json")
          ? read(historyDir + "/source.json")
          : null;

        const manual = Boolean(body.manual);
        clearAckTimer();
        const request = {
          id: randomUUID(),
          screenId,
          screenName: view.name,
          nodeId,
          nodeName:
            typeof body.nodeName === "string" && body.nodeName.trim()
              ? body.nodeName.trim().slice(0, 160)
              : nodeId,
          prompt,
          quickEffects,
          sketches,
          manual,
          status: manual ? "timeout" : "queued",
          summary: null,
          createdAt: new Date().toISOString(),
          startedAt: null,
          completedAt: null,
          timedOutAt: manual ? new Date().toISOString() : null,
          ackTimeoutMs,
          beforeVersion: row.latest,
          beforeSha256: hash(beforeScreenBytes),
          beforeScreenBytes,
          beforeSource,
          afterVersion: null,
          afterSha256: null,
        };

        activeRequest = request;
        writePendingFile(request);

        if (!manual) {
          ackTimer = setTimeout(() => {
            if (
              activeRequest &&
              activeRequest.id === request.id &&
              activeRequest.status === "queued"
            ) {
              activeRequest.status = "timeout";
              activeRequest.timedOutAt = new Date().toISOString();
              ackTimer = null;
              broadcastState();
            }
          }, ackTimeoutMs);
        }

        if (!manual) {
          sendSse(agentClients, "feedback-created", publicRequest(request));
        }
        broadcastState();
        return sendJson(res, 201, { request: publicRequest(request) });
      }

      if (method === "POST" && pathname === "/api/agent/ack") {
        const body = await readJsonBody(req);
        lastAgentActivity = Date.now();
        if (
          !activeRequest ||
          (body.requestId && body.requestId !== activeRequest.id)
        ) {
          return sendJson(res, 404, { error: "No matching active request" });
        }
        let claimed = false;
        if (
          activeRequest.status === "queued" ||
          activeRequest.status === "timeout"
        ) {
          clearAckTimer();
          activeRequest.status = "generating";
          activeRequest.startedAt = new Date().toISOString();
          activeRequest.timedOutAt = null;
          claimed = true;
          broadcastState();
        }
        return sendJson(res, 200, {
          ok: true,
          claimed,
          request: publicRequest(activeRequest),
        });
      }

      if (method === "POST" && pathname === "/api/agent/complete") {
        const body = await readJsonBody(req);
        lastAgentActivity = Date.now();
        if (
          !activeRequest ||
          (body.requestId && body.requestId !== activeRequest.id)
        ) {
          return sendJson(res, 404, { error: "No matching active request" });
        }
        if (typeof body.summary === "string" && body.summary.trim()) {
          activeRequest.summary = body.summary.trim().slice(0, 240);
        }
        refreshFromDisk();
        if (activeRequest && activeRequest.status !== "review") {
          clearAckTimer();
          const updatedView = projectState.views.find(
            (v) => v.id === activeRequest.screenId,
          );
          activeRequest.status = "review";
          activeRequest.afterVersion = updatedView?.version ?? null;
          activeRequest.afterSha256 = updatedView?.sha256 ?? null;
          activeRequest.completedAt = new Date().toISOString();
          writePendingFile(null);
          broadcastState();
        } else {
          broadcastState();
        }
        return sendJson(res, 200, {
          ok: true,
          request: publicRequest(activeRequest),
        });
      }

      const feedbackAction = pathname.match(
        /^\/api\/feedback\/([^/]+)\/(cancel|accept|discard)$/,
      );
      if (method === "POST" && feedbackAction) {
        const [, requestId, action] = feedbackAction;
        if (!activeRequest || activeRequest.id !== requestId) {
          return sendJson(res, 404, { error: "No matching active request" });
        }
        const current = activeRequest;
        if (action === "cancel") {
          clearAckTimer();
          activeRequest = null;
          writePendingFile(null);
          sendSse(agentClients, "feedback-cancelled", { id: requestId });
          broadcastState();
          return sendJson(res, 200, { ok: true, status: "cancelled" });
        }
        if (action === "accept") {
          clearAckTimer();
          activeRequest = null;
          writePendingFile(null);
          sendSse(agentClients, "feedback-accepted", {
            id: requestId,
            screenId: current.screenId,
          });
          broadcastState();
          return sendJson(res, 200, { ok: true, status: "accepted" });
        }
        if (action === "discard") {
          if (current.discarding) {
            return sendJson(res, 409, { error: "Discard already in progress" });
          }
          current.discarding = true;
          clearAckTimer();
          try {
            await restoreScreenFromRequest(current);
          } catch (error) {
            current.discarding = false;
            throw error;
          }
          if (activeRequest?.id === current.id) {
            activeRequest = null;
          }
          writePendingFile(null);
          projectState = loadProjectState();
          lastDiskSignature = diskSignature();
          sendSse(agentClients, "feedback-discarded", {
            id: requestId,
            screenId: current.screenId,
            sha256: current.beforeSha256,
          });
          broadcastState();
          return sendJson(res, 200, {
            ok: true,
            status: "discarded",
            sha256: current.beforeSha256,
          });
        }
      }

      sendJson(res, 404, { error: "Not found" });
    } catch (error) {
      const status = Number.isInteger(error?.status) ? error.status : 500;
      sendJson(res, status, { error: error?.message || "Internal error" });
    }
  });

  await new Promise((resolveListen, rejectListen) => {
    server.once("error", rejectListen);
    server.listen(requestedPort, host, () => {
      server.off("error", rejectListen);
      resolveListen();
    });
  });

  actualPort = server.address().port;
  const url = `http://${host}:${actualPort}`;

  try {
    mkdirSync(liveDir, { recursive: true });
    writeFileSync(
      sessionFile,
      json({
        url,
        host,
        port: actualPort,
        pid: process.pid,
        startedAt: new Date().toISOString(),
      }),
    );
  } catch {
    // Non-fatal if live metadata cannot be written.
  }

  for (const dir of [dukaDir, join(dukaDir, "screens")]) {
    try {
      if (existsSync(dir)) {
        watchers.push(watch(dir, () => scheduleRefresh()));
      }
    } catch {
      // Polling fallback below covers environments without fs.watch.
    }
  }

  pollInterval = setInterval(() => {
    const sig = diskSignature();
    if (sig !== lastDiskSignature) refreshFromDisk();
  }, 400);
  pollInterval.unref?.();

  keepaliveInterval = setInterval(() => {
    const hadAgentClients = agentClients.size > 0;
    for (const set of [browserClients, agentClients]) {
      for (const res of set) {
        try {
          res.write(": keepalive\n\n");
        } catch {
          set.delete(res);
        }
      }
    }
    if (agentClients.size > 0) {
      lastAgentActivity = Date.now();
    } else if (hadAgentClients && !activeRequest) {
      lastAgentActivity = 0;
    }
    if (isAgentConnected() !== lastBroadcastAgentConnected) {
      broadcastState();
    }
  }, 15000);
  keepaliveInterval.unref?.();

  async function close() {
    if (closed) return;
    closed = true;
    clearAckTimer();
    if (refreshTimer) clearTimeout(refreshTimer);
    if (pollInterval) clearInterval(pollInterval);
    if (keepaliveInterval) clearInterval(keepaliveInterval);
    for (const w of watchers) {
      try {
        w.close();
      } catch {}
    }
    for (const res of [...browserClients, ...agentClients]) {
      try {
        res.end();
      } catch {}
    }
    browserClients.clear();
    agentClients.clear();
    try {
      rmSync(sessionFile, { force: true });
      rmSync(pendingFile, { force: true });
    } catch {}
    await new Promise((resolveClose) => {
      server.close(() => resolveClose());
      server.closeAllConnections?.();
    });
  }

  return { url, host, port: actualPort, liveDir: ".duka/live", close };
}

function assertLocalLiveUrl(raw) {
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw Error("Invalid live server URL");
  }
  const okHost =
    parsed.hostname === "127.0.0.1" ||
    parsed.hostname === "localhost" ||
    parsed.hostname === "::1" ||
    parsed.hostname === "[::1]";
  if (parsed.protocol !== "http:" || !okHost) {
    throw Error("Live server URL must be a local http:// loopback address");
  }
  return parsed.origin;
}

export function resolveLiveUrl(explicitUrl) {
  if (explicitUrl) return assertLocalLiveUrl(explicitUrl);
  const sessionFile = resolve(".duka", "live", "session.json");
  if (!existsSync(sessionFile)) {
    throw Error("No running live server found (.duka/live/session.json missing)");
  }
  let session;
  try {
    session = JSON.parse(readFileSync(sessionFile, "utf8"));
  } catch {
    throw Error("Invalid .duka/live/session.json");
  }
  if (!session?.url) {
    throw Error("Missing url in .duka/live/session.json");
  }
  return assertLocalLiveUrl(session.url);
}

export async function waitForLiveFeedback(options = {}) {
  const timeoutSeconds =
    options.timeoutSeconds !== undefined && options.timeoutSeconds !== null
      ? Number(options.timeoutSeconds)
      : 1800;
  if (!Number.isFinite(timeoutSeconds) || timeoutSeconds < 0) {
    throw Error("Invalid timeout");
  }
  const ack = options.ack !== false;
  const stream = Boolean(options.stream);
  const rawPollMs =
    options.pollMs !== undefined && options.pollMs !== null
      ? Number(options.pollMs)
      : 500;
  if (!Number.isFinite(rawPollMs) || rawPollMs < 0) {
    throw Error("Invalid poll interval");
  }
  const reconnectMs = Math.max(50, Math.round(rawPollMs));
  const signal = options.signal;
  const onEvent = typeof options.onEvent === "function" ? options.onEvent : () => {};

  let baseUrl = resolveLiveUrl(options.url);
  const seenIds = new Set();
  const inFlightIds = new Set();
  let finished = false;
  let timedOut = false;
  let activeReq = null;
  let timeoutTimer = null;
  let reconnectTimer = null;
  let consecutiveFailures = 0;

  return await new Promise((resolveWait, rejectWait) => {
    function cleanup() {
      if (timeoutTimer) {
        clearTimeout(timeoutTimer);
        timeoutTimer = null;
      }
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (activeReq) {
        try {
          activeReq.destroy();
        } catch {}
        activeReq = null;
      }
      signal?.removeEventListener("abort", onAbort);
    }

    function finish(result) {
      if (finished) return;
      finished = true;
      cleanup();
      resolveWait(result);
    }

    function onAbort() {
      finish({ event: "aborted" });
    }

    if (signal?.aborted) {
      return finish({ event: "aborted" });
    }
    signal?.addEventListener("abort", onAbort, { once: true });

    function emitTimeoutIfPending() {
      if (!finished && timedOut && inFlightIds.size === 0) {
        const evt = { event: "timeout", url: baseUrl };
        onEvent(evt);
        finish(evt);
      }
    }

    if (timeoutSeconds > 0) {
      timeoutTimer = setTimeout(() => {
        timeoutTimer = null;
        timedOut = true;
        emitTimeoutIfPending();
      }, Math.round(timeoutSeconds * 1000));
    }

    async function handleCandidate(candidate) {
      if (finished || timedOut || !candidate?.id) return;
      if (candidate.status !== "queued") return;
      if (seenIds.has(candidate.id) || inFlightIds.has(candidate.id)) return;
      inFlightIds.add(candidate.id);
      try {
        let finalReq = candidate;
        if (ack) {
          const res = await fetch(`${baseUrl}/api/agent/ack`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ requestId: candidate.id }),
          });
          if (finished) return;
          if (res.status === 404) {
            seenIds.add(candidate.id);
            return;
          }
          if (!res.ok) return;
          const data = await res.json();
          if (finished) return;
          if (data.claimed === false) {
            seenIds.add(candidate.id);
            return;
          }
          if (data.request) finalReq = data.request;
        }
        if (finished) return;
        seenIds.add(candidate.id);
        const evt = {
          event: "feedback",
          url: baseUrl,
          request: finalReq,
          structuredRequest: formatStructuredRequest(finalReq),
        };
        onEvent(evt);
        if (!stream) {
          finish(evt);
        }
      } catch {
        // Ignore transient network errors; reconnect/SSE will retry if still queued.
      } finally {
        inFlightIds.delete(candidate.id);
        emitTimeoutIfPending();
      }
    }

    function scheduleReconnect() {
      if (finished || timedOut || reconnectTimer) return;
      consecutiveFailures++;
      if (!options.url) {
        try {
          const nextUrl = resolveLiveUrl();
          if (nextUrl !== baseUrl) {
            baseUrl = nextUrl;
            consecutiveFailures = 0;
          }
        } catch {
          const evt = { event: "closed", url: baseUrl };
          onEvent(evt);
          return finish(evt);
        }
      }
      if (consecutiveFailures >= 3) {
        const evt = { event: "closed", url: baseUrl };
        onEvent(evt);
        return finish(evt);
      }
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        connect();
      }, reconnectMs);
    }

    function connect() {
      if (finished) return;
      let req;
      try {
        req = httpGet(`${baseUrl}/api/agent/events`, {
          headers: { Accept: "text/event-stream" },
        });
      } catch (err) {
        cleanup();
        return rejectWait(err);
      }
      activeReq = req;
      req.on("response", (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          if (activeReq === req) activeReq = null;
          return scheduleReconnect();
        }
        consecutiveFailures = 0;
        let buffer = "";
        let eventName = "message";
        let dataLines = [];

        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          buffer += chunk;
          let idx;
          while ((idx = buffer.indexOf("\n")) !== -1) {
            const line = buffer.slice(0, idx).replace(/\r$/, "");
            buffer = buffer.slice(idx + 1);
            if (line === "") {
              if (dataLines.length) {
                const raw = dataLines.join("\n");
                const name = eventName;
                dataLines = [];
                eventName = "message";
                try {
                  const payload = JSON.parse(raw);
                  if (name === "connected" && payload?.pending) {
                    void handleCandidate(payload.pending);
                  } else if (name === "feedback-created") {
                    void handleCandidate(payload);
                  }
                } catch {}
              } else {
                eventName = "message";
              }
            } else if (line.startsWith(":")) {
              // Keepalive comment.
            } else if (line.startsWith("event:")) {
              eventName = line.slice(6).trim();
            } else if (line.startsWith("data:")) {
              dataLines.push(line.slice(5).trimStart());
            }
          }
        });
        res.on("end", () => {
          if (activeReq === req) activeReq = null;
          scheduleReconnect();
        });
        res.on("error", () => {
          if (activeReq === req) activeReq = null;
          scheduleReconnect();
        });
      });
      req.on("error", () => {
        if (activeReq === req) activeReq = null;
        scheduleReconnect();
      });
    }

    connect();
  });
}

export async function completeLiveFeedback(options = {}) {
  const baseUrl = resolveLiveUrl(options.url);
  const payload = {};
  if (typeof options.requestId === "string" && options.requestId.trim()) {
    payload.requestId = options.requestId.trim();
  }
  if (typeof options.summary === "string" && options.summary.trim()) {
    payload.summary = options.summary.trim().slice(0, 240);
  }
  const res = await fetch(`${baseUrl}/api/agent/complete`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw Error(data.error || `Failed to complete feedback (${res.status})`);
  }
  return data;
}
