import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { join, isAbsolute } from "node:path";
import { tmpdir } from "node:os";
import { createInterface } from "node:readline";
import { prepareImages } from "./codex.mjs";
import { findOnPath, killProcessTree, profileEnv, spawnSpec } from "./cli.mjs";
import {
  createOperationStreamParser,
  extractJsonObject,
} from "./stream-parser.mjs";

const hasApiKey = () => Boolean(process.env.ANTHROPIC_API_KEY?.trim());

function binary() {
  const path = process.env.DUKA_CLAUDE;
  if (path && !isAbsolute(path))
    throw Error("Absoluten Claude-Code-Pfad angeben.");
  return path || findOnPath(["claude"]) || "claude";
}

function environment(cwd, apiKeyMode) {
  if (!apiKeyMode) {
    return profileEnv({
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
      DISABLE_AUTOUPDATER: "1",
    });
  }
  const env = {
    HOME: cwd,
    USERPROFILE: cwd,
    CLAUDE_CONFIG_DIR: cwd,
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
    DISABLE_AUTOUPDATER: "1",
    ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
  };
  for (const k of ["PATH", "SystemRoot", "LANG", "TEMP", "TMP", "ComSpec"])
    if (process.env[k]) env[k] = process.env[k];
  // Allow a local test endpoint only with a dummy credential.
  if (
    env.ANTHROPIC_API_KEY === "duka-local-test" &&
    /^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.DUKA_CLAUDE_TEST_URL)
  )
    env.ANTHROPIC_BASE_URL = process.env.DUKA_CLAUDE_TEST_URL;
  return env;
}

let inspectCache = null;

function inspect({ fresh = false } = {}) {
  const apiKeyMode = hasApiKey();
  const exe = binary();
  const cacheKey = `${apiKeyMode}:${exe}`;
  if (!fresh && inspectCache?.key === cacheKey) {
    return inspectCache.value;
  }
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), "duka-claude-check-")));
  try {
    const env = environment(cwd, apiKeyMode);
    let help;
    try {
      const spec = spawnSpec(exe, ["--help"]);
      help = execFileSync(spec.command, spec.args, {
        cwd,
        env,
        timeout: 10000,
        windowsHide: true,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
        ...spec.options,
      });
    } catch (e) {
      if (e.code === "ENOENT")
        throw Error("Claude Code CLI fehlt oder konnte nicht gestartet werden.");
      throw Error(
        "Claude Code fehlt oder unterstützt den isolierten Modus nicht.",
      );
    }
    for (const flag of [
      "--tools",
      "--no-session-persistence",
      "--strict-mcp-config",
      "--effort",
      "--input-format",
      "--include-partial-messages",
    ])
      if (!help.includes(flag))
        throw Error(
          "Claude Code fehlt oder unterstützt den isolierten Modus nicht.",
        );
    const hasSafeMode = help.includes("--safe-mode");
    const hasSettingSources = help.includes("--setting-sources");
    const hasDisableSlash = help.includes("--disable-slash-commands");
    const hasPermissionMode = help.includes("--permission-mode");
    if (apiKeyMode) {
      if (!help.includes("--bare"))
        throw Error(
          "Claude Code fehlt oder unterstützt den isolierten Modus nicht.",
        );
    } else {
      if (!hasSafeMode && !hasSettingSources)
        throw Error(
          "Claude Code unterstützt den geschützten Abo-Modus nicht. Bitte Claude Code aktualisieren.",
        );
      let statusOut = "";
      try {
        const spec = spawnSpec(exe, ["auth", "status"]);
        statusOut = execFileSync(spec.command, spec.args, {
          cwd,
          env,
          timeout: 10000,
          windowsHide: true,
          encoding: "utf8",
          stdio: ["ignore", "pipe", "pipe"],
          ...spec.options,
        });
      } catch (e) {
        if (typeof e.stdout === "string") statusOut = e.stdout;
      }
      let status;
      try {
        status = JSON.parse(statusOut);
      } catch {}
      if (status?.loggedIn !== true)
        throw Error(
          "Bitte zuerst mit claude auth login anmelden (Claude-Abo) oder ANTHROPIC_API_KEY setzen.",
        );
    }
    const result = { apiKeyMode, hasSafeMode, hasDisableSlash, hasPermissionMode };
    inspectCache = { key: cacheKey, value: result };
    return result;
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

export function models() {
  inspect({ fresh: true });
  return ["sonnet", "opus"].map((id) => ({
    id,
    name: id === "sonnet" ? "Claude Sonnet" : "Claude Opus",
    efforts: ["low", "medium", "high"],
    standard: "medium",
    preferred: id === "sonnet",
  }));
}

export async function generate(
  {
    model,
    effort,
    prompt,
    images = [],
    validateImage,
    fullAccess = false,
    projectFolder,
  },
  progress,
  signal,
) {
  signal.throwIfAborted();
  const config = inspect({ fresh: false });
  if (!["sonnet", "opus"].includes(model) || !["low", "medium", "high"].includes(effort))
    throw Error("Claude-Modell oder Denkaufwand ungültig.");
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), "duka-claude-")));
  const runCwd = fullAccess && projectFolder ? projectFolder : cwd;
  try {
    prepareImages(images, cwd, validateImage);
    const content = [
      { type: "text", text: prompt },
      ...images.map((src) => ({
        type: "image",
        source: {
          type: "base64",
          media_type: src.slice(5, src.indexOf(";")),
          data: src.split(",")[1],
        },
      })),
    ];
    const args = fullAccess
      ? [
          ...(config.hasPermissionMode
            ? ["--permission-mode", "bypassPermissions"]
            : []),
          "-p",
          "--verbose",
          "--no-session-persistence",
          "--model",
          model,
          "--effort",
          effort,
          "--input-format",
          "stream-json",
          "--output-format",
          "stream-json",
          "--include-partial-messages",
        ]
      : [
          ...(config.apiKeyMode
            ? ["--bare"]
            : [
                ...(config.hasSafeMode
                  ? ["--safe-mode"]
                  : ["--setting-sources", ""]),
                ...(config.hasDisableSlash ? ["--disable-slash-commands"] : []),
              ]),
          "-p",
          "--verbose",
          "--tools",
          "",
          "--strict-mcp-config",
          "--no-session-persistence",
          "--model",
          model,
          "--effort",
          effort,
          "--input-format",
          "stream-json",
          "--output-format",
          "stream-json",
          "--include-partial-messages",
        ];
    const spec = spawnSpec(binary(), args);
    const child = spawn(spec.command, spec.args, {
      cwd: runCwd,
      env: environment(cwd, config.apiKeyMode),
      windowsHide: true,
      stdio: ["pipe", "pipe", "ignore"],
      ...spec.options,
    });
    let failure,
      raw,
      streamedText = "",
      thoughtChars = 0,
      opsCount = 0,
      size = 0;
    const emitEvent = (event) => progress("\u001e" + JSON.stringify(event));
    const parser = createOperationStreamParser({
      allowEmbedFile: fullAccess,
      onIntent: (intent) =>
        emitEvent({ type: "stream_intent", intent }),
      onNote: (note) => emitEvent({ type: "stream_note", note }),
      onOperation: (op, count) => {
        opsCount = Math.max(opsCount, count);
        emitEvent({ type: "stream_op", op, count });
        emitEvent({
          type: "ops",
          count: opsCount,
          chars: streamedText.length,
        });
      },
    });
    const stop = (reason) => {
      failure ??= Error(reason);
      killProcessTree(child);
    };
    const cancel = () => stop("Abgebrochen.");
    const timeout = setTimeout(
      () => stop("Claude Code antwortet nicht."),
      300000,
    );
    signal.addEventListener("abort", cancel, { once: true });
    try {
      const closed = new Promise((resolve) => child.once("close", resolve));
      child.once("error", () =>
        stop("Claude Code konnte nicht gestartet werden."),
      );
      child.stdin.on("error", () =>
        stop("Verbindung zu Claude Code unterbrochen."),
      );
      child.stdout.on("data", (chunk) => {
        size += chunk.length;
        if (size > 16000000) stop("Claude-Antwort zu groß.");
      });
      createInterface({ input: child.stdout }).on("line", (line) => {
        if (failure) return;
        try {
          const m = JSON.parse(line);
          if (
            !fullAccess &&
            m.type === "system" &&
            m.subtype === "init" &&
            (m.tools?.length || m.mcp_servers?.length)
          )
            return stop("Claude-Werkzeuge sind aktiv.");
          if (
            !fullAccess &&
            ((m.type === "assistant" &&
              m.message.content.some((b) => b.type.includes("tool"))) ||
              m.event?.content_block?.type?.includes("tool") ||
              m.type === "control_request")
          )
            return stop("Werkzeugzugriff blockiert.");
          if (fullAccess && m.event?.content_block?.type === "tool_use") {
            const toolName = m.event.content_block.name || "Werkzeug";
            emitEvent({
              type: "phase",
              phase: "browsing",
              label: `Claude Code nutzt ${toolName} …`,
            });
          }
          if (
            m.event?.delta?.type === "thinking_delta" &&
            typeof m.event.delta.thinking === "string" &&
            thoughtChars < 40000
          ) {
            const chunk = m.event.delta.thinking.slice(0, 40000 - thoughtChars);
            if (chunk) {
              thoughtChars += chunk.length;
              emitEvent({ type: "thought", text: chunk });
            }
          }
          if (m.event?.delta?.type === "text_delta") {
            const before = streamedText.length;
            streamedText += m.event.delta.text;
            if (!before) {
              progress("Claude Code erstellt den Entwurf …");
              emitEvent({
                type: "phase",
                phase: "generating",
                label: "Claude Code erstellt den Entwurf …",
              });
            }
            parser.feed(m.event.delta.text);
          }
          if (m.type === "result" && m.subtype === "success" && !m.is_error) {
            raw = m.result;
            if (parser.count === 0 && typeof raw === "string") {
              parser.feed(raw);
            }
          }
        } catch {
          stop("Ungültige Claude-Nachricht.");
        }
      });
      progress("Claude Code denkt nach …");
      emitEvent({
        type: "phase",
        phase: "thinking",
        label: "Claude Code denkt nach …",
      });
      child.stdin.end(
        JSON.stringify({ type: "user", message: { role: "user", content } }) +
          "\n",
      );
      const code = await closed;
      if (failure) throw failure;
      if (code !== 0 || typeof raw !== "string" || raw.length > 4000000)
        throw Error(
          "Claude-Auftrag fehlgeschlagen. Anmeldung, Modell und Nutzungslimit prüfen.",
        );
      try {
        return extractJsonObject(raw);
      } catch {
        throw Error("Ungültige Duka-Antwort von Claude Code.");
      }
    } finally {
      clearTimeout(timeout);
      signal.removeEventListener("abort", cancel);
    }
  } finally {
    rmSync(cwd, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 });
  }
}

export async function login(progress, signal) {
  signal.throwIfAborted();
  const spec = spawnSpec(binary(), ["auth", "login"]);
  progress("Claude-Code-Anmeldung im Browser abschließen …");
  const child = spawn(spec.command, spec.args, {
    env: profileEnv(),
    stdio: "ignore",
    windowsHide: true,
    signal,
    timeout: 180000,
    ...spec.options,
  });
  await new Promise((resolve, reject) => {
    child.once("error", () =>
      reject(Error("Claude-Code-Anmeldung nicht verfügbar.")),
    );
    child.once("close", (code) =>
      code === 0
        ? resolve()
        : reject(Error("Claude-Code-Anmeldung wurde nicht abgeschlossen.")),
    );
  });
}
