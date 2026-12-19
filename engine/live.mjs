import { createServer, get as httpGet } from "node:http";
import { createHash, randomUUID } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  rmdirSync,
  statSync,
  watch,
  writeFileSync,
} from "node:fs";
import { basename, join, relative, resolve, sep } from "node:path";
import toolArtworkBase64 from "../website/public/tools.webp";
import { validate, verifyDocumentImages } from "./document.mjs";
import { MAX_DOC_IMAGE_BYTES, clearEmbeddedImageCache } from "./images.mjs";
import { overview, liveOverview } from "./overview.mjs";
import { render, overviewView } from "./render.mjs";
import { bytes, read, exists, json, publish, locked } from "./store.mjs";

const LIVE_CSP =
  "default-src 'none'; connect-src 'self'; img-src 'self' data:; font-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'none'";
const toolArtwork = Buffer.from(toolArtworkBase64, "base64");
const FIRST_SCREEN_ID = "first-screen";
const ALLOWED_QUICK_EFFECTS = new Set(["Layout", "Spacing", "Contrast", "Copy"]);
const MIN_VARIANTS = 1;
const MAX_VARIANTS = 4;
const MAX_TARGETS = 8;
const MAX_VARIANT_FILE_BYTES = Math.max(
  8 * 1024 * 1024,
  Math.ceil((MAX_DOC_IMAGE_BYTES * 4) / 3) + 2 * 1024 * 1024,
);
const MAX_BODY_BYTES = MAX_VARIANTS * MAX_VARIANT_FILE_BYTES + 1024 * 1024;
const MAX_QUESTIONS = 10;
const MAX_QUESTION_OPTIONS = 8;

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

function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolveBody, rejectBody) => {
    const chunks = [];
    let total = 0;
    let tooLarge = false;
    let settled = false;
    const hardCap = maxBytes * 2;

    function settleError(err) {
      if (settled) return;
      settled = true;
      rejectBody(err);
    }

    const contentLength = Number(req.headers["content-length"]);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      tooLarge = true;
    }

    req.on("data", (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (tooLarge || total > maxBytes) {
        tooLarge = true;
        chunks.length = 0;
        if (total > hardCap) {
          req.pause();
          settleError(Object.assign(Error("Payload too large"), { status: 413 }));
        }
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (settled) return;
      if (tooLarge) {
        return settleError(
          Object.assign(Error("Payload too large"), { status: 413 }),
        );
      }
      if (!chunks.length) {
        settled = true;
        return resolveBody({});
      }
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          return settleError(
            Object.assign(Error("Expected JSON object"), { status: 400 }),
          );
        }
        settled = true;
        resolveBody(parsed);
      } catch {
        settleError(Object.assign(Error("Invalid JSON"), { status: 400 }));
      }
    });
    req.on("error", settleError);
  });
}

function sendJson(res, status, data, extraHeaders = {}) {
  if (res.headersSent || res.writableEnded || res.destroyed) return;
  const body = JSON.stringify(data);
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    ...extraHeaders,
  };
  if (status === 413 && !headers.Connection) {
    headers.Connection = "close";
  }
  res.writeHead(status, headers);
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

function sanitizeRegion(raw, view) {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== "object" || Array.isArray(raw)) {
    throw Object.assign(Error("Invalid targetRegion"), { status: 400 });
  }
  const { x, y, width, height } = raw;
  if (
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    throw Object.assign(
      Error("targetRegion requires finite x, y and positive width, height"),
      { status: 400 },
    );
  }
  const maxW = view?.width ?? width;
  const maxH = view?.height ?? height;
  const clampedX = Math.max(0, Math.min(maxW, x));
  const clampedY = Math.max(0, Math.min(maxH, y));
  const clampedRight = Math.max(0, Math.min(maxW, x + width));
  const clampedBottom = Math.max(0, Math.min(maxH, y + height));
  const clampedW = clampedRight - clampedX;
  const clampedH = clampedBottom - clampedY;
  if (clampedW <= 0 || clampedH <= 0) {
    throw Object.assign(Error("targetRegion is outside the screen bounds"), {
      status: 400,
    });
  }
  return {
    x: Math.round(clampedX * 10) / 10,
    y: Math.round(clampedY * 10) / 10,
    width: Math.round(clampedW * 10) / 10,
    height: Math.round(clampedH * 10) / 10,
  };
}

function sanitizeNodeIds(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim().slice(0, 160);
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= 100) break;
  }
  return out;
}

function sanitizeTargets(raw, view) {
  if (raw == null) return [];
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > MAX_TARGETS) {
    throw Object.assign(Error(`Expected 1–${MAX_TARGETS} feedback targets`), { status: 400 });
  }
  const mentions = new Set();
  return raw.map((target) => {
    const nodeId = typeof target?.nodeId === "string" ? target.nodeId.trim() : null;
    const targetRegion = sanitizeRegion(target?.targetRegion, view);
    const box = view.boxes.find((item) => item.id === nodeId);
    if (Number(Boolean(box)) + Number(Boolean(targetRegion)) !== 1 || (nodeId && !box)) {
      throw Object.assign(Error("Each target needs one valid element or region"), { status: 400 });
    }
    const mention = target.mention;
    if (mention !== undefined) {
      if (typeof mention !== "string" || !/^@[a-z0-9][a-z0-9-]{0,62}$/.test(mention) || mentions.has(mention)) {
        throw Object.assign(Error("Each context reference needs a unique @name"), { status: 400 });
      }
      mentions.add(mention);
    }
    return {
      ...(mention ? { mention } : {}),
      nodeId: box?.id ?? null,
      nodeName: box?.name ?? null,
      targetRegion,
      nodeIds: targetRegion ? sanitizeNodeIds(target.nodeIds) : [],
      sketches: targetRegion ? sanitizeSketches(target.sketches) : [],
      note: typeof target.note === "string" ? target.note.trim().slice(0, 1000) : "",
    };
  });
}

function sanitizeVariantCount(raw) {
  if (raw === undefined || raw === null) return MIN_VARIANTS;
  if (
    typeof raw !== "number" ||
    !Number.isInteger(raw) ||
    raw < MIN_VARIANTS ||
    raw > MAX_VARIANTS
  ) {
    throw Object.assign(
      Error(`variants must be an integer between ${MIN_VARIANTS} and ${MAX_VARIANTS}`),
      { status: 400 },
    );
  }
  return raw;
}

function sanitizeQuestionPayload(body) {
  const message =
    typeof body.message === "string" && body.message.trim()
      ? body.message.trim().slice(0, 4000)
      : null;
  const rawQuestion =
    typeof body.question === "string" && body.question.trim()
      ? body.question.trim().slice(0, 2000)
      : null;
  const questions = [];
  const seenIds = new Set();

  if (body.questions !== undefined && body.questions !== null) {
    if (!Array.isArray(body.questions)) {
      throw Object.assign(Error("questions must be an array"), { status: 400 });
    }
    if (body.questions.length > MAX_QUESTIONS) {
      throw Object.assign(
        Error(`At most ${MAX_QUESTIONS} questions are supported`),
        { status: 400 },
      );
    }
    for (let i = 0; i < body.questions.length; i++) {
      const item = body.questions[i];
      let id = `q${i + 1}`;
      let label = null;
      let prompt = "";
      let placeholder = null;
      let options = [];

      if (typeof item === "string") {
        prompt = item.trim().slice(0, 2000);
      } else if (item && typeof item === "object" && !Array.isArray(item)) {
        const promptRaw = item.prompt ?? item.question ?? item.text;
        prompt = typeof promptRaw === "string" ? promptRaw.trim().slice(0, 2000) : "";
        if (
          typeof item.id === "string" &&
          /^[a-z0-9][a-z0-9_-]{0,39}$/i.test(item.id.trim())
        ) {
          id = item.id.trim();
        }
        if (typeof item.label === "string" && item.label.trim()) {
          label = item.label.trim().slice(0, 120);
        }
        if (typeof item.placeholder === "string" && item.placeholder.trim()) {
          placeholder = item.placeholder.trim().slice(0, 200);
        }
        if (Array.isArray(item.options)) {
          options = [
            ...new Set(
              item.options
                .filter((o) => typeof o === "string")
                .map((o) => o.trim().slice(0, 200))
                .filter(Boolean),
            ),
          ].slice(0, MAX_QUESTION_OPTIONS);
        }
      } else {
        throw Object.assign(Error(`Invalid question at index ${i}`), {
          status: 400,
        });
      }

      if (!prompt) {
        throw Object.assign(Error(`Question ${i + 1} requires text`), {
          status: 400,
        });
      }
      if (seenIds.has(id)) {
        id = `${id}_${i + 1}`;
      }
      seenIds.add(id);
      questions.push({ id, label, prompt, placeholder, options });
    }
  } else if (rawQuestion) {
    questions.push({
      id: "q1",
      label: null,
      prompt: rawQuestion,
      placeholder: null,
      options: [],
    });
  }

  if (!message && questions.length === 0) {
    throw Object.assign(Error("Provide a message or at least one question"), {
      status: 400,
    });
  }

  return {
    id: randomUUID(),
    message,
    questions,
    askedAt: new Date().toISOString(),
  };
}

function sanitizeAnswerPayload(body, pendingQuestion) {
  const rawAnswer =
    typeof body.answer === "string" ? body.answer.trim().slice(0, 10000) : "";
  const questionById = new Map(
    (pendingQuestion?.questions ?? []).map((q) => [q.id, q]),
  );
  const answers = [];

  if (Array.isArray(body.answers)) {
    for (const item of body.answers.slice(0, MAX_QUESTIONS)) {
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const value =
        typeof item.value === "string" ? item.value.trim().slice(0, 10000) : "";
      if (!value) continue;
      const id =
        typeof item.id === "string" && item.id.trim()
          ? item.id.trim().slice(0, 60)
          : `q${answers.length + 1}`;
      const matched = questionById.get(id);
      answers.push({
        id,
        label: matched?.label ?? null,
        prompt: matched?.prompt ?? null,
        value,
      });
    }
  }

  if (!rawAnswer && answers.length === 0) {
    throw Object.assign(Error("Provide an answer"), { status: 400 });
  }

  let answer = rawAnswer;
  if (!answer) {
    const totalQuestions = pendingQuestion?.questions?.length ?? 0;
    if (answers.length === 1 && totalQuestions <= 1 && !answers[0].label) {
      answer = answers[0].value;
    } else {
      answer = answers
        .map((a, idx) => `${idx + 1}. ${a.label || a.id}: ${a.value}`)
        .join("\n");
    }
  }

  return { answer, answers };
}

function formatStructuredRequest(req) {
  const lines = req.kind === "create"
    ? [`Create the first screen with duka (screen ID: ${req.screenId}).`]
    : [`Screen: ${req.screenName} (${req.screenId})`];
  if (req.targets?.length) {
    for (const [index, target] of req.targets.entries()) {
      const region = target.targetRegion;
      const label = region
        ? `Region x=${region.x}, y=${region.y}, width=${region.width}, height=${region.height}`
        : `Element ${target.nodeId}`;
      lines.push(`Target ${target.mention || index + 1}: ${label}${target.note ? " — " + target.note : ""}`);
      if (target.nodeIds.length) lines.push(`Captured elements: ${target.nodeIds.join(", ")}`);
    }
  } else if (req.wholeScreen) {
    lines.push("Scope: whole screen");
  } else if (req.targetRegion) {
    const r = req.targetRegion;
    lines.push(
      `Target region: x=${Math.round(r.x)}, y=${Math.round(r.y)}, width=${Math.round(r.width)}, height=${Math.round(r.height)}`,
    );
    if (req.nodeIds && req.nodeIds.length) {
      lines.push(`Captured elements: ${req.nodeIds.join(", ")}`);
    }
  } else if (req.nodeId) {
    lines.push(
      `Element: ${req.nodeId}${req.nodeName && req.nodeName !== req.nodeId ? " (" + req.nodeName + ")" : ""}`,
    );
  }
  const variants = Number.isInteger(req.variants) ? req.variants : 1;
  const hasQa = Array.isArray(req.qaHistory) && req.qaHistory.length > 0;
  if (variants > 1) {
    lines.push(`Variants: ${variants}`);
    if (req.id) lines.push(`Request ID: ${req.id}`);
    lines.push(
      `Delivery: submit candidate variants via \`duka live-complete -\` JSON stdin ({"requestId":"${req.id || "..."}","variants":[...]}); a single disk edit will not enter review.`,
    );
  } else if (hasQa && req.id) {
    lines.push(`Request ID: ${req.id}`);
  }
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
  if (hasQa) {
    lines.push("Clarifications:");
    for (let i = 0; i < req.qaHistory.length; i++) {
      const entry = req.qaHistory[i];
      const askedParts = [];
      if (entry.message) askedParts.push(entry.message);
      if (Array.isArray(entry.questions)) {
        for (const q of entry.questions) {
          askedParts.push(q.label ? `${q.label}: ${q.prompt}` : q.prompt);
        }
      }
      if (askedParts.length) lines.push(`Q${i + 1}: ${askedParts.join(" | ")}`);
      if (entry.answer) lines.push(`A${i + 1}: ${entry.answer}`);
    }
  }
  return lines.join("\n");
}

function publicRequest(req, { includeVariantMedia = false } = {}) {
  if (!req) return null;
  const reviewVariants = Array.isArray(req.reviewVariants)
    ? req.reviewVariants.map((v, index) => {
        const base = {
          index,
          id: v.id,
          label: v.label,
          summary: v.summary ?? null,
          sha256: v.sha256,
          width: v.view.width,
          height: v.view.height,
        };
        if (includeVariantMedia) {
          base.svgDataUrl = v.view.svgDataUrl;
          base.boxes = v.view.boxes;
        }
        return base;
      })
    : [];
  const out = {
    id: req.id,
    ...(req.kind === "create" ? { kind: req.kind } : {}),
    screenId: req.screenId,
    screenName: req.screenName,
    nodeId: req.nodeId ?? null,
    nodeName: req.nodeName ?? null,
    targetRegion: req.targetRegion ?? null,
    nodeIds: req.nodeIds ?? [],
    ...(req.targets?.length ? { targets: req.targets } : {}),
    ...(req.wholeScreen ? { wholeScreen: true } : {}),
    variants: Number.isInteger(req.variants) ? req.variants : 1,
    activeVariantIndex: Number.isInteger(req.activeVariantIndex)
      ? req.activeVariantIndex
      : 0,
    reviewVariants,
    prompt: req.prompt,
    quickEffects: req.quickEffects,
    sketches: req.sketches,
    manual: Boolean(req.manual),
    status: req.status,
    turn: Number.isInteger(req.turn) ? req.turn : 0,
    question: req.question ?? null,
    qaHistory: Array.isArray(req.qaHistory) ? req.qaHistory : [],
    latestAnswer: req.latestAnswer ?? null,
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
  if (includeVariantMedia && req.beforeView && req.beforeView.svgDataUrl) {
    out.beforeView = {
      svgDataUrl: req.beforeView.svgDataUrl,
      width: req.beforeView.width,
      height: req.beforeView.height,
    };
  }
  return out;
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
  const variantsRootDir = join(liveDir, "variants");
  const sessionFile = join(liveDir, "session.json");
  const pendingFile = join(liveDir, "pending.json");
  const chatFile = join(liveDir, "chat.json");

  let chat = { side: "right", history: [] };
  let savedChat = JSON.stringify(chat);
  let chatStorageError = null;
  try {
    const saved = JSON.parse(readFileSync(chatFile, "utf8"));
    if (!Array.isArray(saved.history) || !["left", "right"].includes(saved.side)) {
      throw Error("Invalid chat history");
    }
    chat = { side: saved.side, history: saved.history };
    savedChat = JSON.stringify(chat);
  } catch (error) {
    if (error.code !== "ENOENT") chatStorageError = "Could not read the saved project chat.";
  }
  const unreadableChat = Boolean(chatStorageError);

  function saveChat() {
    const data = JSON.stringify(chat);
    if (unreadableChat || savedChat === data) return;
    const temp = `${chatFile}.${randomUUID()}.tmp`;
    try {
      mkdirSync(liveDir, { recursive: true });
      try {
        writeFileSync(join(liveDir, ".gitignore"), "/chat.json\n/chat.json.*.tmp\n", { flag: "wx" });
      } catch (error) {
        if (error.code !== "EEXIST") throw error;
      }
      writeFileSync(temp, data, { mode: 0o600 });
      renameSync(temp, chatFile);
      savedChat = data;
      chatStorageError = null;
    } catch {
      chatStorageError = "Could not save the project chat.";
      try { rmSync(temp, { force: true }); } catch {}
    }
  }

  function recordChat(request, outcome) {
    if (!request) return;
    const targets = request.targets?.length ? request.targets : (
      !request.wholeScreen && (request.nodeId || request.targetRegion) ? [request] : []
    );
    const entry = {
      id: request.id,
      screenName: request.screenName,
      prompt: request.prompt,
      quickEffects: request.quickEffects,
      variants: request.variants,
      targets: targets.map(({ mention, nodeId, nodeName, targetRegion, note }) => ({
        ...(mention ? { mention } : {}),
        nodeId, nodeName, targetRegion, note,
      })),
      qaHistory: request.qaHistory.map(({ message, questions, answer }) => ({
        message, questions: questions.map(({ label, prompt }) => ({ label, prompt })), answer,
      })),
      summary: request.summary,
      status: outcome || request.status,
    };
    const index = chat.history.findIndex(({ id }) => id === entry.id);
    if (index >= 0) chat.history[index] = entry;
    else chat.history.push(entry);
  }

  const viewCache = new Map();
  const browserClients = new Set();
  const agentClients = new Set();
  const undoByScreen = new Map();

  let projectState = null;
  let activeRequest = null;
  let undoInProgress = false;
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

  function enqueueRequest(details, manual) {
    clearAckTimer();
    const createdAt = new Date().toISOString();
    const request = {
      id: randomUUID(),
      variants: 1,
      activeVariantIndex: 0,
      reviewVariants: [],
      quickEffects: [],
      sketches: [],
      manual,
      status: manual ? "timeout" : "queued",
      turn: 0,
      question: null,
      qaHistory: [],
      latestAnswer: null,
      summary: null,
      createdAt,
      startedAt: null,
      completedAt: null,
      timedOutAt: manual ? createdAt : null,
      ackTimeoutMs,
      beforeVersion: null,
      beforeSha256: null,
      afterVersion: null,
      afterSha256: null,
      ...details,
    };
    activeRequest = request;
    writePendingFile(request);

    if (!manual) {
      ackTimer = setTimeout(() => {
        if (activeRequest === request && request.status === "queued") {
          request.status = "timeout";
          request.timedOutAt = new Date().toISOString();
          ackTimer = null;
          broadcastState();
        }
      }, ackTimeoutMs);
      sendSse(agentClients, "feedback-created", publicRequest(request));
    }
    broadcastState();
    return request;
  }

  function isAgentConnected() {
    return agentClients.size > 0 || Date.now() - lastAgentActivity < 30000;
  }

  function loadProjectState() {
    try {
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
    } finally {
      clearEmbeddedImageCache();
    }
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

  function cleanupRequestVariants(requestId) {
    if (!requestId) return;
    try {
      rmSync(join(variantsRootDir, requestId), { recursive: true, force: true });
      rmdirSync(variantsRootDir);
    } catch {
      // Best-effort cleanup of temporary live session variants.
    }
  }

  async function stageReviewVariants(request, rawVariants) {
    if (!Array.isArray(rawVariants) || rawVariants.length === 0) {
      throw Object.assign(Error("variants must be a non-empty array"), {
        status: 400,
      });
    }
    if (rawVariants.length > MAX_VARIANTS) {
      throw Object.assign(
        Error(`At most ${MAX_VARIANTS} variants are supported`),
        { status: 400 },
      );
    }
    const screenKey = slug(request.screenId);
    const reqDir = join(variantsRootDir, request.id);
    const tempDir = `${reqDir}.tmp-${randomUUID()}`;
    mkdirSync(tempDir, { recursive: true });

    const staged = [];
    try {
      for (let i = 0; i < rawVariants.length; i++) {
        const item = rawVariants[i];
        if (!item || typeof item !== "object" || Array.isArray(item)) {
          throw Object.assign(Error(`Invalid variant at index ${i}`), {
            status: 400,
          });
        }
        let docObj = null;
        let docBytes = null;
        let sourceState = null;

        if (item.document && typeof item.document === "object") {
          docObj = validate(item.document);
          docBytes = Buffer.from(json(docObj), "utf8");
        } else if (Number.isSafeInteger(item.version) && item.version >= 1) {
          const histDir = folder(screenKey, item.version);
          const histFile = histDir + "/design.duka";
          if (!exists(histFile)) {
            throw Object.assign(
              Error(`Unknown screen version ${item.version} for variant ${i + 1}`),
              { status: 400 },
            );
          }
          docBytes = bytes(histFile);
          docObj = validate(JSON.parse(docBytes.toString("utf8")));
          if (exists(histDir + "/source.json")) {
            sourceState = read(histDir + "/source.json");
          }
        } else if (typeof item.path === "string" && item.path.trim()) {
          const resolved = resolve(item.path.trim());
          const rel = relative(dukaDir, resolved);
          if (
            !rel ||
            rel === "." ||
            rel === ".." ||
            rel.startsWith(".." + sep) ||
            !resolved.startsWith(dukaDir + sep)
          ) {
            throw Object.assign(
              Error("Variant path must be inside .duka"),
              { status: 400 },
            );
          }
          if (!exists(rel)) {
            throw Object.assign(
              Error(`Variant file not found: ${item.path}`),
              { status: 400 },
            );
          }
          const st = lstatSync(resolved);
          if (!st.isFile()) {
            throw Object.assign(
              Error("Variant path must be a regular file inside .duka"),
              { status: 400 },
            );
          }
          const realDukaDir = realpathSync(dukaDir);
          const realResolved = realpathSync(resolved);
          if (!realResolved.startsWith(realDukaDir + sep)) {
            throw Object.assign(
              Error("Variant path must be inside .duka"),
              { status: 400 },
            );
          }
          if (st.size > MAX_VARIANT_FILE_BYTES) {
            throw Object.assign(
              Error("Variant file exceeds maximum allowed size"),
              { status: 400 },
            );
          }
          docBytes = bytes(rel);
          if (docBytes.length > MAX_VARIANT_FILE_BYTES) {
            throw Object.assign(
              Error("Variant file exceeds maximum allowed size"),
              { status: 400 },
            );
          }
          docObj = validate(JSON.parse(docBytes.toString("utf8")));
        } else {
          throw Object.assign(
            Error(`Variant ${i + 1} must provide document, version, or path`),
            { status: 400 },
          );
        }

        await verifyDocumentImages(docObj);
        const rendered = overviewView(docObj);
        const fileName = `v${i + 1}.duka`;
        const tempFilePath = join(tempDir, fileName);
        const filePath = join(reqDir, fileName);
        writeFileSync(tempFilePath, docBytes);

        const rawId =
          typeof item.id === "string" && /^[a-z0-9][a-z0-9_-]{0,39}$/i.test(item.id.trim())
            ? item.id.trim()
            : `v${i + 1}`;
        const summary =
          typeof item.summary === "string" && item.summary.trim()
            ? item.summary.trim().slice(0, 240)
            : null;

        staged.push({
          id: rawId,
          label: `V${i + 1}`,
          summary,
          sha256: hash(docBytes),
          filePath,
          source: sourceState,
          view: {
            id: screenKey,
            name: rendered.name,
            width: rendered.width,
            height: rendered.height,
            svgDataUrl:
              "data:image/svg+xml;base64," +
              Buffer.from(rendered.svg).toString("base64"),
            boxes: rendered.boxes,
          },
        });
      }

      const backupDir = `${reqDir}.old-${randomUUID()}`;
      let movedOld = false;
      try {
        if (existsSync(reqDir)) {
          renameSync(reqDir, backupDir);
          movedOld = true;
        }
        renameSync(tempDir, reqDir);
        if (movedOld) rmSync(backupDir, { recursive: true, force: true });
      } catch (swapError) {
        if (movedOld && !existsSync(reqDir) && existsSync(backupDir)) {
          try {
            renameSync(backupDir, reqDir);
          } catch {}
        }
        throw swapError;
      }
    } catch (error) {
      try {
        rmSync(tempDir, { recursive: true, force: true });
        rmdirSync(variantsRootDir);
      } catch {
        // Best-effort cleanup of failed temporary staging directory.
      }
      if (!Number.isInteger(error?.status)) {
        throw Object.assign(Error(error?.message || "Invalid variant"), {
          status: 400,
        });
      }
      throw error;
    } finally {
      clearEmbeddedImageCache();
    }
    return staged;
  }

  function clientPayload() {
    // Intermediate edits may move the target or resize the artboard. Keep its
    // image, hitboxes and dimensions together until the variants are ready.
    const pinned = activeRequest?.status !== "review" && activeRequest?.submittedView;
    return {
      projectName: projectState.projectName,
      revision: projectState.revision,
      views: pinned
        ? projectState.views.map((view) => view.id === pinned.id ? pinned : view)
        : projectState.views,
      activeRequest: publicRequest(activeRequest, { includeVariantMedia: true }),
      undoScreens: projectState.views.filter((view) => {
        const undo = undoByScreen.get(view.id);
        return undo?.version === view.version && undo.sha256 === view.sha256;
      }).map((view) => view.id),
      agentConnected: isAgentConnected(),
      chat: { ...chat, storageError: chatStorageError },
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

  function broadcastState(finishedRequest, outcome) {
    recordChat(finishedRequest || activeRequest, outcome);
    saveChat();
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

      if (activeRequest?.kind === "create") {
        if (next.views.some((view) => view.id === activeRequest.screenId)) {
          clearAckTimer();
          recordChat(activeRequest, "created");
          activeRequest = null;
          writePendingFile(null);
          if (!agentClients.size) lastAgentActivity = 0;
          changed = true;
        }
      } else if (
        activeRequest &&
        (activeRequest.variants ?? 1) === 1 &&
        (activeRequest.status === "queued" ||
          activeRequest.status === "generating" ||
          activeRequest.status === "awaiting_input" ||
          activeRequest.status === "timeout")
      ) {
        const updatedView = next.views.find(
          (v) => v.id === activeRequest.screenId,
        );
        if (updatedView && updatedView.sha256 !== activeRequest.beforeSha256) {
          clearAckTimer();
          activeRequest.status = "review";
          activeRequest.question = null;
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

  async function publishScreenBytes(screenId, screenBytes, sourceState = null, expected = null) {
    const screenKey = slug(screenId);
    const doc = validate(JSON.parse(screenBytes.toString("utf8")));

    try {
      await verifyDocumentImages(doc);
      await lockedWithRetry(() => {
        const project = read("project.json");
        const row = project.screens[screenKey];
        if (!row) throw Error("Unknown screen");
        const screenPath = "screens/" + screenKey + ".duka";
        if (expected && (row.latest !== expected.version || !exists(screenPath) ||
          hash(bytes(screenPath)) !== expected.sha256)) {
          throw Object.assign(Error("This screen changed after acceptance"), { status: 409 });
        }
        const { png, svg, audit } = render(doc);
        const v = ++row.latest;
        const dir = folder(screenKey, v);
        if (exists(dir)) throw Error("Revision already exists: " + dir);

        const state = sourceState ?? {
          source: doc,
          bindings: {},
          frozen: true,
        };
        const page = doc.pages.find((p) => p.id === doc.meta.activePageId);
        row.name = doc.nodes[doc.nodes[page.rootId].children[0]].name;
        row.bindings = state.bindings ?? {};
        row.frozen = !!state.frozen;
        row.versions.push({
          version: v,
          score: audit.score,
          sha256: hash(screenBytes),
          date: new Date().toISOString(),
        });

        const files = new Map();
        files.set(dir + "/design.duka", screenBytes);
        files.set(dir + "/preview.png", png);
        files.set(dir + "/design.svg", svg);
        files.set(dir + "/source.json", json(state));
        files.set(dir + "/audit.json", json(audit));
        files.set(screenPath, screenBytes);
        files.set("previews/screens/" + screenKey + ".png", png);

        const entries = Object.entries(project.screens);
        if (entries.length) {
          const views = entries.map(([key, r]) => {
            const p = folder(key, r.latest) + "/design.duka";
            const data = files.get(p) ?? bytes(p);
            return { ...overviewView(validate(JSON.parse(data))), version: r.latest };
          });
          const projectName = project.name || basename(process.cwd()) || "duka";
          files.set("previews/overview.html", overview(projectName, views));
        }

        project.revision++;
        files.set("project.json", json(project));
        publish(files);
      });
    } finally {
      clearEmbeddedImageCache();
    }
  }

  async function restoreScreenFromRequest(req) {
    const screenKey = slug(req.screenId);
    const screenPath = "screens/" + screenKey + ".duka";
    if (exists(screenPath)) {
      const currentBytes = bytes(screenPath);
      if (hash(currentBytes) === req.beforeSha256) {
        return false;
      }
    }
    await publishScreenBytes(screenKey, req.beforeScreenBytes, req.beforeSource);
    return true;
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

      if (method === "GET" && pathname === "/assets/tools.webp") {
        res.writeHead(200, {
          "Content-Type": "image/webp",
          "Content-Length": toolArtwork.byteLength,
          "Cache-Control": "public, max-age=3600",
          "X-Content-Type-Options": "nosniff",
        });
        return res.end(toolArtwork);
      }

      if (method === "GET" && pathname === "/api/state") {
        refreshFromDisk();
        return sendJson(res, 200, clientPayload());
      }

      if (method === "POST" && pathname === "/api/chat/side") {
        const { side } = await readJsonBody(req);
        if (side !== "left" && side !== "right") {
          return sendJson(res, 400, { error: "Choose left or right" });
        }
        chat.side = side;
        broadcastState();
        return sendJson(res, 200, { side, storageError: chatStorageError });
      }

      if (method === "POST" && pathname === "/api/feedback/undo") {
        const body = await readJsonBody(req);
        const screenId = slug(body.screenId);
        if (activeRequest || undoInProgress) {
          return sendJson(res, 409, { error: "Finish the open request before undoing" });
        }
        const undo = undoByScreen.get(screenId);
        if (!undo) return sendJson(res, 404, { error: "Nothing to undo for this screen" });
        const beforeDir = folder(screenId, undo.beforeVersion);
        const before = bytes(beforeDir + "/design.duka");
        if (hash(before) !== undo.beforeSha256) {
          return sendJson(res, 409, { error: "The earlier revision has changed" });
        }
        const source = exists(beforeDir + "/source.json") ? read(beforeDir + "/source.json") : null;
        undoInProgress = true;
        try {
          await publishScreenBytes(screenId, before, source, undo);
          undoByScreen.delete(screenId);
          projectState = loadProjectState();
          lastDiskSignature = diskSignature();
          broadcastState();
        } finally {
          undoInProgress = false;
        }
        return sendJson(res, 200, { ok: true, status: "undone" });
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
        const body = await readJsonBody(req);
        if (undoInProgress) return sendJson(res, 409, { error: "Undo is in progress" });
        if (activeRequest) {
          return sendJson(res, 409, {
            error: "Finish or cancel the active request first",
            activeRequest: publicRequest(activeRequest),
          });
        }
        const prompt =
          typeof body.prompt === "string" ? body.prompt.trim().slice(0, 10000) : "";
        const manual = Boolean(body.manual);
        if (body.kind === "create") {
          if (!prompt) {
            return sendJson(res, 400, { error: "Describe the screen you want to design" });
          }
          if (Object.keys(read("project.json").screens).length > 0) {
            return sendJson(res, 409, { error: "This project already has a screen" });
          }
          const request = enqueueRequest({
            kind: "create",
            screenId: FIRST_SCREEN_ID,
            screenName: "First screen",
            prompt,
          }, manual);
          return sendJson(res, 201, { request: publicRequest(request) });
        }

        const screenId = slug(body.screenId);
        const view = projectState.views.find((v) => v.id === screenId);
        if (!view) return sendJson(res, 404, { error: "Unknown screen" });
        const targets = sanitizeTargets(body.targets, view);
        const primary = targets[0];
        const wholeScreen = body.wholeScreen === true && !primary && !body.nodeId && !body.targetRegion;

        const nodeId =
          wholeScreen ? view.boxes[0]?.id :
          primary ? primary.nodeId : typeof body.nodeId === "string" && body.nodeId.trim()
            ? body.nodeId.trim().slice(0, 160)
            : null;
        const targetRegion = primary ? primary.targetRegion : sanitizeRegion(body.targetRegion, view);
        if (!nodeId && !targetRegion) {
          return sendJson(res, 400, {
            error: "Missing nodeId or targetRegion",
          });
        }
        const nodeIds = primary ? primary.nodeIds : sanitizeNodeIds(body.nodeIds);
        const variants = sanitizeVariantCount(body.variants);

        const quickEffects = Array.isArray(body.quickEffects)
          ? [
              ...new Set(
                body.quickEffects
                  .map((e) => String(e))
                  .filter((e) => ALLOWED_QUICK_EFFECTS.has(e)),
              ),
            ]
          : [];
        const sketches = primary ? primary.sketches : sanitizeSketches(body.sketches);
        if (!prompt && !quickEffects.length && !sketches.length &&
          !targets.some((target) => target.note || target.sketches.length)) {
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
        const beforeSha256 = hash(beforeScreenBytes);
        let beforeView = null;
        if (view.sha256 === beforeSha256 && view.svgDataUrl) {
          beforeView = {
            svgDataUrl: view.svgDataUrl,
            width: view.width,
            height: view.height,
          };
        } else {
          try {
            const renderedBefore = overviewView(
              validate(JSON.parse(beforeScreenBytes.toString("utf8"))),
            );
            beforeView = {
              svgDataUrl:
                "data:image/svg+xml;base64," +
                Buffer.from(renderedBefore.svg).toString("base64"),
              width: renderedBefore.width,
              height: renderedBefore.height,
            };
          } catch {
            beforeView = null;
          } finally {
            clearEmbeddedImageCache();
          }
        }
        const beforeSource = exists(historyDir + "/source.json")
          ? read(historyDir + "/source.json")
          : null;

        const request = enqueueRequest({
          screenId,
          screenName: view.name,
          nodeId,
          nodeName:
            primary ? primary.nodeName : typeof body.nodeName === "string" && body.nodeName.trim()
              ? body.nodeName.trim().slice(0, 160)
              : nodeId,
          targetRegion,
          nodeIds,
          targets,
          wholeScreen,
          variants,
          prompt,
          quickEffects,
          sketches,
          beforeVersion: row.latest,
          beforeSha256,
          beforeScreenBytes,
          submittedView: variants > 1 ? view : null,
          beforeView,
          beforeSource,
        }, manual);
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

      if (method === "POST" && pathname === "/api/agent/question") {
        const body = await readJsonBody(req);
        lastAgentActivity = Date.now();
        if (
          !activeRequest ||
          (body.requestId && body.requestId !== activeRequest.id)
        ) {
          return sendJson(res, 404, { error: "No matching active request" });
        }
        if (activeRequest.accepting || activeRequest.discarding) {
          return sendJson(res, 409, { error: "Action already in progress" });
        }
        if (activeRequest.status === "review") {
          return sendJson(res, 409, { error: "Request is already in review" });
        }
        const question = sanitizeQuestionPayload(body);
        clearAckTimer();
        activeRequest.status = "awaiting_input";
        activeRequest.question = question;
        activeRequest.timedOutAt = null;
        writePendingFile(activeRequest);
        sendSse(agentClients, "feedback-question", publicRequest(activeRequest));
        broadcastState();
        return sendJson(res, 200, {
          ok: true,
          question,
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
        if (activeRequest.accepting || activeRequest.discarding) {
          return sendJson(res, 409, { error: "Action already in progress" });
        }
        if (activeRequest.kind === "create") {
          refreshFromDisk();
          if (!activeRequest) return sendJson(res, 200, { ok: true, request: null });
          return sendJson(res, 409, { error: "Create the requested screen with edit first" });
        }
        if (body.variants !== undefined && body.variants !== null) {
          const staged = await stageReviewVariants(activeRequest, body.variants);
          activeRequest.reviewVariants = staged;
          activeRequest.activeVariantIndex = 0;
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
          activeRequest.question = null;
          activeRequest.afterVersion = updatedView?.version ?? null;
          activeRequest.afterSha256 =
            activeRequest.reviewVariants?.[0]?.sha256 ??
            updatedView?.sha256 ??
            null;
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
        /^\/api\/feedback\/([^/]+)\/(cancel|accept|discard|variant|answer)$/,
      );
      if (method === "POST" && feedbackAction) {
        const [, requestId, action] = feedbackAction;
        if (!activeRequest || activeRequest.id !== requestId) {
          return sendJson(res, 404, { error: "No matching active request" });
        }
        const current = activeRequest;
        if (current.kind === "create" && action !== "cancel" && action !== "answer") {
          return sendJson(res, 409, { error: "The first screen is saved as a draft when created" });
        }
        if (action === "variant") {
          if (current.accepting || current.discarding) {
            return sendJson(res, 409, { error: "Action already in progress" });
          }
          if (current.status !== "review") {
            return sendJson(res, 409, { error: "Request is not in review" });
          }
          const body = await readJsonBody(req);
          if (activeRequest?.id !== current.id) {
            return sendJson(res, 404, { error: "No matching active request" });
          }
          if (current.accepting || current.discarding) {
            return sendJson(res, 409, { error: "Action already in progress" });
          }
          if (current.status !== "review") {
            return sendJson(res, 409, { error: "Request is not in review" });
          }
          const list = current.reviewVariants || [];
          if (!list.length) {
            return sendJson(res, 400, { error: "No variants available" });
          }
          let nextIdx = -1;
          if (Number.isInteger(body.index)) {
            nextIdx = body.index;
          } else if (typeof body.variantId === "string") {
            nextIdx = list.findIndex((v) => v.id === body.variantId);
          }
          if (nextIdx < 0 || nextIdx >= list.length) {
            return sendJson(res, 400, { error: "Invalid variant index" });
          }
          current.activeVariantIndex = nextIdx;
          broadcastState();
          return sendJson(res, 200, {
            ok: true,
            activeVariantIndex: nextIdx,
            request: publicRequest(current),
          });
        }
        if (action === "answer") {
          if (current.accepting || current.discarding) {
            return sendJson(res, 409, { error: "Action already in progress" });
          }
          if (current.status !== "awaiting_input") {
            return sendJson(res, 409, { error: "Request is not awaiting input" });
          }
          const body = await readJsonBody(req);
          if (activeRequest?.id !== current.id) {
            return sendJson(res, 404, { error: "No matching active request" });
          }
          if (current.accepting || current.discarding) {
            return sendJson(res, 409, { error: "Action already in progress" });
          }
          if (current.status !== "awaiting_input") {
            return sendJson(res, 409, { error: "Request is not awaiting input" });
          }
          const { answer, answers } = sanitizeAnswerPayload(body, current.question);
          const manual = Boolean(body.manual);
          const entry = {
            id: current.question?.id || randomUUID(),
            message: current.question?.message ?? null,
            questions: current.question?.questions ?? [],
            askedAt: current.question?.askedAt ?? null,
            answer,
            answers,
            answeredAt: new Date().toISOString(),
          };
          if (!Array.isArray(current.qaHistory)) current.qaHistory = [];
          current.qaHistory.push(entry);
          current.latestAnswer = entry;
          current.question = null;
          current.turn = (Number.isInteger(current.turn) ? current.turn : 0) + 1;
          current.manual = manual;
          current.status = manual ? "timeout" : "queued";
          current.timedOutAt = manual ? new Date().toISOString() : null;
          clearAckTimer();
          writePendingFile(current);

          const expectedTurn = current.turn;
          if (!manual) {
            ackTimer = setTimeout(() => {
              if (
                activeRequest &&
                activeRequest.id === current.id &&
                activeRequest.turn === expectedTurn &&
                activeRequest.status === "queued"
              ) {
                activeRequest.status = "timeout";
                activeRequest.timedOutAt = new Date().toISOString();
                ackTimer = null;
                broadcastState();
              }
            }, ackTimeoutMs);
            sendSse(agentClients, "feedback-answered", publicRequest(current));
          }
          broadcastState();
          return sendJson(res, 200, {
            ok: true,
            answer: entry,
            request: publicRequest(current),
          });
        }
        if (action === "cancel") {
          if (current.accepting || current.discarding) {
            return sendJson(res, 409, { error: "Action already in progress" });
          }
          clearAckTimer();
          cleanupRequestVariants(current.id);
          activeRequest = null;
          writePendingFile(null);
          sendSse(agentClients, "feedback-cancelled", { id: requestId });
          broadcastState(current, "cancelled");
          return sendJson(res, 200, { ok: true, status: "cancelled" });
        }
        if (action === "accept") {
          if (current.accepting || current.discarding) {
            return sendJson(res, 409, { error: "Action already in progress" });
          }
          const body = await readJsonBody(req);
          if (activeRequest?.id !== current.id) {
            return sendJson(res, 404, { error: "No matching active request" });
          }
          if (current.accepting || current.discarding) {
            return sendJson(res, 409, { error: "Action already in progress" });
          }
          const list = current.reviewVariants || [];
          let chosenIdx = current.activeVariantIndex ?? 0;
          if (list.length > 0 && body.variantIndex !== undefined) {
            if (
              !Number.isInteger(body.variantIndex) ||
              body.variantIndex < 0 ||
              body.variantIndex >= list.length
            ) {
              return sendJson(res, 400, { error: "Invalid variantIndex" });
            }
            chosenIdx = body.variantIndex;
          }
          current.accepting = true;
          clearAckTimer();
          let acceptedSha256 = current.afterSha256 ?? null;
          try {
            if (list.length > 0) {
              const chosen = list[chosenIdx];
              const variantBytes = readFileSync(chosen.filePath);
              await publishScreenBytes(
                current.screenId,
                variantBytes,
                chosen.source,
              );
              acceptedSha256 = chosen.sha256;
            }
          } catch (error) {
            current.accepting = false;
            throw error;
          }
          cleanupRequestVariants(current.id);
          if (activeRequest?.id === current.id) {
            activeRequest = null;
          }
          writePendingFile(null);
          if (list.length > 0) {
            projectState = loadProjectState();
            lastDiskSignature = diskSignature();
          }
          const acceptedView = projectState.views.find((view) => view.id === current.screenId);
          if (current.beforeVersion != null && acceptedView && acceptedView.sha256 === acceptedSha256 &&
            acceptedSha256 !== current.beforeSha256) {
            undoByScreen.set(current.screenId, {
              version: acceptedView.version,
              sha256: acceptedSha256,
              beforeVersion: current.beforeVersion,
              beforeSha256: current.beforeSha256,
            });
          }
          sendSse(agentClients, "feedback-accepted", {
            id: requestId,
            screenId: current.screenId,
            activeVariantIndex: list.length > 0 ? chosenIdx : null,
            sha256: acceptedSha256,
          });
          broadcastState(current, "accepted");
          return sendJson(res, 200, {
            ok: true,
            status: "accepted",
            activeVariantIndex: list.length > 0 ? chosenIdx : null,
            sha256: acceptedSha256,
          });
        }
        if (action === "discard") {
          if (current.discarding || current.accepting) {
            return sendJson(res, 409, { error: "Action already in progress" });
          }
          current.discarding = true;
          clearAckTimer();
          try {
            await restoreScreenFromRequest(current);
          } catch (error) {
            current.discarding = false;
            throw error;
          }
          cleanupRequestVariants(current.id);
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
          broadcastState(current, "discarded");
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
      if (activeRequest) cleanupRequestVariants(activeRequest.id);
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
      const turnKey = `${candidate.id}:${Number.isInteger(candidate.turn) ? candidate.turn : 0}`;
      if (seenIds.has(turnKey) || inFlightIds.has(turnKey)) return;
      inFlightIds.add(turnKey);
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
            seenIds.add(turnKey);
            return;
          }
          if (!res.ok) return;
          const data = await res.json();
          if (finished) return;
          if (data.claimed === false) {
            seenIds.add(turnKey);
            return;
          }
          if (data.request) finalReq = data.request;
        }
        if (finished) return;
        seenIds.add(turnKey);
        const isAnswer = Boolean(finalReq.latestAnswer && (finalReq.turn ?? 0) > 0);
        const evt = {
          event: isAnswer ? "feedback-answer" : "feedback",
          url: baseUrl,
          request: finalReq,
          structuredRequest: formatStructuredRequest(finalReq),
        };
        if (isAnswer) evt.answer = finalReq.latestAnswer;
        onEvent(evt);
        if (!stream) {
          finish(evt);
        }
      } catch {
        // Ignore transient network errors; reconnect/SSE will retry if still queued.
      } finally {
        inFlightIds.delete(turnKey);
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
                  } else if (
                    name === "feedback-created" ||
                    name === "feedback-answered"
                  ) {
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

export async function askLiveQuestion(options = {}) {
  const baseUrl = resolveLiveUrl(options.url);
  const payload = {};
  if (typeof options.requestId === "string" && options.requestId.trim()) {
    payload.requestId = options.requestId.trim();
  }
  if (typeof options.message === "string" && options.message.trim()) {
    payload.message = options.message.trim().slice(0, 4000);
  }
  if (typeof options.question === "string" && options.question.trim()) {
    payload.question = options.question.trim().slice(0, 2000);
  }
  if (Array.isArray(options.questions)) {
    payload.questions = options.questions;
  }
  const res = await fetch(`${baseUrl}/api/agent/question`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw Error(data.error || `Failed to send question (${res.status})`);
  }
  return data;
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
  if (Array.isArray(options.variants)) {
    payload.variants = options.variants;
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
