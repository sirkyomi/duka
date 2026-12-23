import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createInterface } from "node:readline";

const binary = () => process.env.DUKA_CODEX || "codex";
export function models() {
  const options = {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
    timeout: 15000,
    maxBuffer: 16000000,
    windowsHide: true,
  };
  try {
    execFileSync(binary(), ["login", "status"], options);
  } catch (e) {
    throw Error(
      e.code === "ENOENT"
        ? "Codex CLI fehlt. Bitte Codex installieren."
        : "Bitte zuerst mit codex login anmelden.",
    );
  }
  const catalog = JSON.parse(
    execFileSync(binary(), ["debug", "models", "--bundled"], options),
  );
  return catalog.models
    .filter((m) => m.visibility === "list")
    .map((m) => ({
      id: m.slug,
      name: m.display_name,
      efforts: m.supported_reasoning_levels.map((e) => e.effort),
      standard: m.default_reasoning_level,
    }));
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
  { prompt, model, effort, images = [], validateImage },
  progress,
  signal,
) {
  const selected = models().find((m) => m.id === model);
  if (!selected || !selected.efforts.includes(effort))
    throw Error("Modell oder Denkaufwand nicht verfügbar.");
  const cwd = mkdtempSync(join(tmpdir(), "duka-agent-"));
  const output = join(cwd, "response.json");
  try {
    signal.throwIfAborted();
    const args = [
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
      ...prepareImages(images, cwd, validateImage).flatMap((name) => [
        "--image",
        name,
      ]),
      "--json",
      "-o",
      output,
      "-",
    ];
    const child = spawn(binary(), args, {
      cwd,
      windowsHide: true,
      stdio: ["pipe", "pipe", "ignore"],
    });
    const stop = () => child.kill("SIGKILL");
    signal.addEventListener("abort", stop, { once: true });
    const timeout = setTimeout(stop, 300000);
    try {
      const finished = new Promise((resolve, reject) => {
        child.once("error", reject);
        child.once("close", resolve);
      });
      child.stdin.on("error", () => {});
      child.stdin.end(prompt);
      const lines = createInterface({ input: child.stdout });
      lines.on("line", (line) => {
        let e;
        try {
          e = JSON.parse(line);
        } catch {
          return;
        }
        if (e.type === "turn.started") progress("Codex erstellt den Entwurf …");
        if (e.type === "item.completed" && e.item?.type === "agent_message")
          progress("Antwort wird geprüft …");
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
      try {
        return JSON.parse(raw);
      } catch {
        throw Error("Codex hat keine gültige Duka-Änderung geliefert.");
      }
    } finally {
      clearTimeout(timeout);
      signal.removeEventListener("abort", stop);
    }
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}
