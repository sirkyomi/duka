export const ALLOWED_STREAM_OPS = new Set([
  "insert",
  "update",
  "delete",
  "move",
  "set_auto_layout",
]);

const VALID_INTENTS = new Set(["edit", "new", "variant", "ask", "browse"]);

export function extractJsonObject(raw) {
  if (typeof raw !== "string") throw Error("Ungültige JSON-Antwort.");
  const trimmed = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  try {
    return JSON.parse(trimmed);
  } catch {}
  // Fallback: scan for the last balanced top-level JSON object in prose/tool commentary.
  let inStr = false;
  let esc = false;
  let depth = 0;
  let start = -1;
  let lastValid = null;
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') {
      inStr = true;
    } else if (ch === "{") {
      if (depth === 0) start = i;
      depth++;
    } else if (ch === "}" && depth > 0) {
      depth--;
      if (depth === 0 && start >= 0) {
        const candidate = trimmed.slice(start, i + 1);
        try {
          const parsed = JSON.parse(candidate);
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            lastValid = parsed;
          }
        } catch {}
        start = -1;
      }
    }
  }
  if (lastValid !== null) return lastValid;
  throw Error("Ungültige JSON-Antwort.");
}

export function isAllowedStreamOp(op, { allowEmbedFile = false } = {}) {
  if (!op || typeof op !== "object" || Array.isArray(op)) return false;
  if (!ALLOWED_STREAM_OPS.has(op.op)) return false;
  if (!allowEmbedFile && "embedFile" in op) return false;
  if (op.op === "insert") {
    return (
      typeof op.parentId === "string" &&
      op.parentId.length > 0 &&
      op.node !== null &&
      typeof op.node === "object" &&
      !Array.isArray(op.node) &&
      typeof op.node.id === "string" &&
      op.node.id.length > 0 &&
      typeof op.node.type === "string" &&
      op.node.type.length > 0
    );
  }
  return typeof op.nodeId === "string" && op.nodeId.length > 0;
}

/**
 * Stateful character-by-character scanner that extracts top-level `intent`,
 * `note`, and individual objects from the top-level `operations` array while
 * JSON is still streaming in from an LLM.
 */
export function createOperationStreamParser({
  onIntent,
  onNote,
  onOperation,
  maxOps = 500,
  allowEmbedFile = false,
} = {}) {
  let started = false;
  let finished = false;
  let depth = 0;

  let inString = false;
  let escaped = false;
  let strBuf = "";
  let strKind = null; // "key" | "intent" | "note" | null

  // Top-level object state (depth === 1)
  let expectingKey = false;
  let currentKey = null;
  let afterColon = false;

  // Top-level `operations` array state
  let inOperations = false;
  let opItemDepth = 0;
  let opBuf = "";
  let opCount = 0;

  let intentValue = null;
  let noteValue = null;
  let intentEmitted = false;
  let noteEmitted = false;

  function decodeJsonString(rawInner) {
    try {
      return JSON.parse('"' + rawInner + '"');
    } catch {
      return null;
    }
  }

  function finishString() {
    const raw = strBuf;
    const kind = strKind;
    inString = false;
    escaped = false;
    strBuf = "";
    strKind = null;

    if (inOperations) return;

    if (depth === 1) {
      if (kind === "key") {
        currentKey = decodeJsonString(raw);
        expectingKey = false;
        afterColon = false;
      } else if (kind === "intent") {
        const val = decodeJsonString(raw);
        if (val && VALID_INTENTS.has(val) && !intentEmitted) {
          intentValue = val;
          intentEmitted = true;
          onIntent?.(val);
        }
        currentKey = null;
        afterColon = false;
      } else if (kind === "note") {
        const val = decodeJsonString(raw);
        if (typeof val === "string" && !noteEmitted) {
          noteValue = val.slice(0, 600);
          noteEmitted = true;
          onNote?.(noteValue);
        }
        currentKey = null;
        afterColon = false;
      }
    }
  }

  function feedChar(ch) {
    if (finished) return;

    if (!started) {
      if (ch === "{") {
        started = true;
        depth = 1;
        expectingKey = true;
      }
      return;
    }

    // Inside the top-level `operations` array, capture each element object.
    if (inOperations) {
      if (opItemDepth > 0) {
        opBuf += ch;
        if (inString) {
          if (escaped) {
            escaped = false;
          } else if (ch === "\\") {
            escaped = true;
          } else if (ch === '"') {
            inString = false;
          }
          return;
        }
        if (ch === '"') {
          inString = true;
        } else if (ch === "{") {
          opItemDepth++;
          depth++;
        } else if (ch === "}") {
          opItemDepth--;
          depth--;
          if (opItemDepth === 0) {
            const rawObj = opBuf;
            opBuf = "";
            if (opCount < maxOps) {
              try {
                const parsed = JSON.parse(rawObj);
                if (isAllowedStreamOp(parsed, { allowEmbedFile })) {
                  opCount++;
                  onOperation?.(parsed, opCount);
                }
              } catch {
                // Ignore malformed operation object during streaming.
              }
            }
          }
        } else if (ch === "[") {
          depth++;
        } else if (ch === "]") {
          depth--;
        }
        return;
      }

      // Between items in `operations` array (opItemDepth === 0)
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === "\\") {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        return;
      }
      if (ch === "{") {
        opItemDepth = 1;
        depth++;
        opBuf = "{";
      } else if (ch === "]") {
        inOperations = false;
        depth--;
        currentKey = null;
        afterColon = false;
      } else if (ch === '"') {
        inString = true;
      }
      return;
    }

    // Outside `operations` array
    if (inString) {
      if (escaped) {
        escaped = false;
        if (strKind) strBuf += "\\" + ch;
        return;
      }
      if (ch === "\\") {
        escaped = true;
        return;
      }
      if (ch === '"') {
        finishString();
        return;
      }
      if (strKind) strBuf += ch;
      return;
    }

    if (ch === '"') {
      inString = true;
      escaped = false;
      strBuf = "";
      if (depth === 1 && expectingKey) {
        strKind = "key";
      } else if (depth === 1 && afterColon && currentKey === "intent") {
        strKind = "intent";
      } else if (depth === 1 && afterColon && currentKey === "note") {
        strKind = "note";
      } else {
        strKind = null;
      }
      return;
    }

    if (depth === 1) {
      if (ch === ":") {
        if (currentKey !== null) afterColon = true;
        return;
      }
      if (ch === "[") {
        depth++;
        if (afterColon && currentKey === "operations") {
          inOperations = true;
          opItemDepth = 0;
          opBuf = "";
        }
        return;
      }
      if (ch === "{") {
        depth++;
        return;
      }
      if (ch === ",") {
        expectingKey = true;
        currentKey = null;
        afterColon = false;
        return;
      }
      if (ch === "}") {
        depth = 0;
        finished = true;
        return;
      }
      return;
    }

    // depth > 1 (inside nested non-operations object/array)
    if (ch === "{" || ch === "[") {
      depth++;
    } else if (ch === "}" || ch === "]") {
      depth--;
      if (depth === 1) {
        currentKey = null;
        afterColon = false;
      }
    }
  }

  return {
    feed(chunk) {
      if (typeof chunk !== "string" || !chunk.length || finished) return;
      for (let i = 0; i < chunk.length; i++) {
        feedChar(chunk[i]);
      }
    },
    get count() {
      return opCount;
    },
    get intent() {
      return intentValue;
    },
    get note() {
      return noteValue;
    },
  };
}
