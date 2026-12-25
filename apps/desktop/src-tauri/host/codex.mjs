import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createInterface } from "node:readline";
import { killProcessTree, resolveCodexBinary, spawnSpec } from "./cli.mjs";
import {
  createOperationStreamParser,
  extractJsonObject,
} from "./stream-parser.mjs";

let modelsCache = null;

export function models() {
  const { command, prefix } = resolveCodexBinary();
  const cacheKey = command + "\0" + prefix.join("\0");
  const options = {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
    timeout: 15000,
    maxBuffer: 16000000,
    windowsHide: true,
  };
  try {
    const loginSpec = spawnSpec(command, [...prefix, "login", "status"]);
    execFileSync(loginSpec.command, loginSpec.args, {
      ...options,
      ...loginSpec.options,
    });
  } catch (e) {
    throw Error(
      e.code === "ENOENT"
        ? "Codex CLI fehlt. Bitte Codex installieren."
        : "Bitte zuerst mit codex login anmelden.",
    );
  }
  const modelsSpec = spawnSpec(command, [
    ...prefix,
    "debug",
    "models",
    "--bundled",
  ]);
  const catalog = JSON.parse(
    execFileSync(modelsSpec.command, modelsSpec.args, {
      ...options,
      ...modelsSpec.options,
    }),
  );
  const list = catalog.models
    .filter((m) => m.visibility === "list")
    .map((m) => ({
      id: m.slug,
      name: m.display_name,
      efforts: m.supported_reasoning_levels.map((e) => e.effort),
      standard: m.default_reasoning_level,
    }));
  modelsCache = { key: cacheKey, list };
  return list;
}

export function prepareImages(images, dir, validateImage) {
  if (!Array.isArray(images) || images.length > 4)
    throw Error("Maximal vier Bilder.");
  return images.map((src, i) => {
    if (typeof src !== "string" || src.length > 1400000)
      throw Error("Ungültiges Bild.");
    const match =
      /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(src);
    if (!match) throw Error("Ungültiges Bild.");
    const bytes = Buffer.from(match[2], "base64");
    if (bytes.length > 1024 * 1024) throw Error("Bild zu groß.");
    const name = "reference-" + (i + 1) + "." + match[1];
    writeFileSync(join(dir, name), bytes, { flag: "wx", mode: 0o600 });
    validateImage(dir, name);
    return name;
  });
}
export async function generate(
  {
    prompt,
    model,
    effort,
    images = [],
    validateImage,
    fullAccess = false,
    projectFolder,
  },
  progress,
  signal,
) {
  const { command, prefix } = resolveCodexBinary();
  const cacheKey = command + "\0" + prefix.join("\0");
  const availableModels =
    modelsCache?.key === cacheKey ? modelsCache.list : models();
  const selected = availableModels.find((m) => m.id === model);
  if (!selected || !selected.efforts.includes(effort))
    throw Error("Modell oder Denkaufwand nicht verfügbar.");
  const cwd = mkdtempSync(join(tmpdir(), "duka-agent-"));
  const runCwd = fullAccess && projectFolder ? projectFolder : cwd;
  const output = join(cwd, "response.json");
  try {
    signal.throwIfAborted();
    const imagePaths = prepareImages(images, cwd, validateImage).map((name) =>
      fullAccess ? join(cwd, name) : name,
    );
    const args = fullAccess
      ? [
          "exec",
          "--ephemeral",
          "--skip-git-repo-check",
          "--sandbox",
          "workspace-write",
          "-m",
          model,
          "-c",
          "model_reasoning_effort=" + JSON.stringify(effort),
          ...imagePaths.flatMap((name) => ["--image", name]),
          "--json",
          "-o",
          output,
          "-",
        ]
      : [
          "exec",
          "--ignore-user-config",
          "--ignore-rules",
          "--ephemeral",
          "--skip-git-repo-check",
          "--sandbox",
          "read-only",
          ...[
            "shell_tool",
            "unified_exec",
            "plugins",
            "apps",
            "multi_agent",
            "goals",
            "view_image",
            "image_generation",
          ].flatMap((f) => ["--disable", f]),
          "-c",
          'web_search="disabled"',
          "-m",
          model,
          "-c",
          "model_reasoning_effort=" + JSON.stringify(effort),
          ...imagePaths.flatMap((name) => ["--image", name]),
          "--json",
          "-o",
          output,
          "-",
        ];
    const execSpec = spawnSpec(command, [...prefix, ...args]);
    const child = spawn(execSpec.command, execSpec.args, {
      cwd: runCwd,
      windowsHide: true,
      stdio: ["pipe", "pipe", "ignore"],
      ...execSpec.options,
    });
    const stop = () => killProcessTree(child);
    signal.addEventListener("abort", stop, { once: true });
    const timeout = setTimeout(stop, 300000);
    try {
      const finished = new Promise((resolve, reject) => {
        child.once("error", reject);
        child.once("close", resolve);
      });
      child.stdin.on("error", () => {});
      child.stdin.end(prompt);
      const emitEvent = (event) => progress("\u001e" + JSON.stringify(event));
      let opsCount = 0;
      let streamedLen = 0;
      let generating = false;
      const parser = createOperationStreamParser({
        allowEmbedFile: fullAccess,
        onIntent: (intent) => emitEvent({ type: "stream_intent", intent }),
        onNote: (note) => emitEvent({ type: "stream_note", note }),
        onOperation: (op, count) => {
          opsCount = Math.max(opsCount, count);
          emitEvent({ type: "stream_op", op, count });
          emitEvent({ type: "ops", count: opsCount, chars: streamedLen });
        },
      });
      const feedText = (chunk) => {
        if (!generating) {
          generating = true;
          progress("Codex erstellt den Entwurf …");
          emitEvent({
            type: "phase",
            phase: "generating",
            label: "Codex erstellt den Entwurf …",
          });
        }
        parser.feed(chunk);
      };
      const lines = createInterface({ input: child.stdout });
      lines.on("line", (line) => {
        let e;
        try {
          e = JSON.parse(line);
        } catch {
          return;
        }
        if (e.type === "turn.started") {
          progress("Codex denkt nach …");
          emitEvent({
            type: "phase",
            phase: "thinking",
            label: "Codex denkt nach …",
          });
        }
        if (e.type === "item.completed" && e.item?.type === "reasoning") {
          const text =
            typeof e.item.text === "string"
              ? e.item.text
              : Array.isArray(e.item.summary)
                ? e.item.summary.filter((s) => typeof s === "string").join("\n")
                : "";
          if (text) emitEvent({ type: "thought", text: text.slice(0, 40000) });
        }
        if (
          (e.type === "response.output_text.delta" || e.type === "item.delta") &&
          typeof e.delta === "string"
        ) {
          streamedLen += e.delta.length;
          feedText(e.delta);
        }
        if (
          (e.type === "item.updated" || e.type === "item.completed") &&
          e.item?.type === "agent_message"
        ) {
          if (typeof e.item.text === "string" && e.item.text.length > streamedLen) {
            const slice = e.item.text.slice(streamedLen);
            streamedLen = e.item.text.length;
            feedText(slice);
          } else if (e.type === "item.completed") {
            progress("Codex-Antwort wird geprüft …");
            emitEvent({
              type: "phase",
              phase: "generating",
              label: "Codex-Antwort wird geprüft …",
            });
          }
        }
      });
      const code = await finished;
      signal.throwIfAborted();
      if (code !== 0)
        throw Error(
          "Codex-Auftrag fehlgeschlagen. Prüfe Anmeldung, Modellzugriff und CLI-Version.",
        );
      const raw = readFileSync(output, "utf8")
        .trim()
        .replace(/^```(?:json)?\s*/, "")
        .replace(/\s*```$/, "");
      if (raw.length > 4_000_000) throw Error("Antwort zu groß.");
      if (parser.count === 0) {
        streamedLen = Math.max(streamedLen, raw.length);
        parser.feed(raw);
      }
      try {
        return extractJsonObject(raw);
      } catch {
        throw Error("Codex hat keine gültige Duka-Änderung geliefert.");
      }
    } finally {
      clearTimeout(timeout);
      signal.removeEventListener("abort", stop);
    }
  } finally {
    rmSync(cwd, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 });
  }
}
