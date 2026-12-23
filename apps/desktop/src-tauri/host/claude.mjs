import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { join, isAbsolute } from "node:path";
import { tmpdir } from "node:os";
import { createInterface } from "node:readline";
import { prepareImages } from "./codex.mjs";

function binary() {
  const path = process.env.DUKA_CLAUDE;
  if (path && !isAbsolute(path))
    throw Error("Absoluten Claude-Code-Pfad angeben.");
  return path || "claude";
}
function environment(cwd) {
  const env = {
    HOME: cwd,
    USERPROFILE: cwd,
    CLAUDE_CONFIG_DIR: cwd,
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
    DISABLE_AUTOUPDATER: "1",
    ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
  };
  for (const k of ["PATH", "SystemRoot", "LANG", "TEMP", "TMP"])
    if (process.env[k]) env[k] = process.env[k];
  // Allow a local test endpoint only with a dummy credential.
  if (
    env.ANTHROPIC_API_KEY === "duka-local-test" &&
    /^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.DUKA_CLAUDE_TEST_URL)
  )
    env.ANTHROPIC_BASE_URL = process.env.DUKA_CLAUDE_TEST_URL;
  return env;
}
export function models() {
  if (!process.env.ANTHROPIC_API_KEY)
    throw Error(
      "Claude Code benötigt für isolierte Aufträge ANTHROPIC_API_KEY. Ein Claude-Abo allein genügt hier nicht.",
    );
  const cwd = mkdtempSync(join(tmpdir(), "duka-claude-check-"));
  try {
    const help = execFileSync(binary(), ["--help"], {
      cwd,
      env: environment(cwd),
      timeout: 10000,
      windowsHide: true,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    for (const flag of [
      "--bare",
      "--tools",
      "--no-session-persistence",
      "--strict-mcp-config",
      "--effort",
      "--input-format",
      "--include-partial-messages",
    ])
      if (!help.includes(flag)) throw Error();
    return ["sonnet", "opus"].map((id) => ({
      id,
      name: id === "sonnet" ? "Claude Sonnet" : "Claude Opus",
      efforts: ["low", "medium", "high"],
      standard: "medium",
      preferred: id === "sonnet",
    }));
  } catch {
    throw Error(
      "Claude Code fehlt oder unterstützt den isolierten Modus nicht.",
    );
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}
export async function generate(
  { model, effort, prompt, images = [], validateImage },
  progress,
  signal,
) {
  signal.throwIfAborted();
  if (!models().some((m) => m.id === model && m.efforts.includes(effort)))
    throw Error("Claude-Modell oder Denkaufwand ungültig.");
  const cwd = mkdtempSync(join(tmpdir(), "duka-claude-"));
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
    const child = spawn(
      binary(),
      [
        "--bare",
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
      ],
      {
        cwd,
        env: environment(cwd),
        windowsHide: true,
        stdio: ["pipe", "pipe", "ignore"],
      },
    );
    let failure,
      raw,
      count = 0,
      size = 0;
    const stop = (reason) => {
      failure ??= Error(reason);
      child.kill("SIGKILL");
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
            m.type === "system" &&
            m.subtype === "init" &&
            (m.tools?.length || m.mcp_servers?.length)
          )
            return stop("Claude-Werkzeuge sind aktiv.");
          if (
            (m.type === "assistant" &&
              m.message.content.some((b) => b.type.includes("tool"))) ||
            m.event?.content_block?.type?.includes("tool") ||
            m.type === "control_request"
          )
            return stop("Werkzeugzugriff blockiert.");
          if (m.event?.delta?.type === "text_delta") {
            const old = count;
            count += m.event.delta.text.length;
            if (!old || Math.floor(count / 512) !== Math.floor(old / 512))
              progress("Claude Code · " + count + " Zeichen");
          }
          if (m.type === "result" && m.subtype === "success" && !m.is_error)
            raw = m.result;
        } catch {
          stop("Ungültige Claude-Nachricht.");
        }
      });
      child.stdin.end(
        JSON.stringify({ type: "user", message: { role: "user", content } }) +
          "\n",
      );
      const code = await closed;
      if (failure) throw failure;
      if (code !== 0 || typeof raw !== "string" || raw.length > 4000000)
        throw Error(
          "Claude-Auftrag fehlgeschlagen. API-Zugang und Modell prüfen.",
        );
      try {
        return JSON.parse(
          raw
            .trim()
            .replace(/^\x60\x60\x60(?:json)?\s*/, "")
            .replace(/\s*\x60\x60\x60$/, ""),
        );
      } catch {
        throw Error("Ungültige Duka-Antwort von Claude Code.");
      }
    } finally {
      clearTimeout(timeout);
      signal.removeEventListener("abort", cancel);
    }
  } finally {
    rmSync(cwd, { recursive: true, force: true, maxRetries: 4 });
  }
}
