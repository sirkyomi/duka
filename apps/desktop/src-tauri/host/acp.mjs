import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, isAbsolute } from "node:path";
import { createInterface } from "node:readline";
import { prepareImages } from "./codex.mjs";

// A single ACP process owns one disposable session. It never receives a project path.
export async function session(adapter, input, progress, signal) {
  const { name, binary } = adapter;
  adapter.check?.();
  if (binary && !isAbsolute(binary))
    throw Error("Absoluten " + name + "-Pfad angeben.");
  signal.throwIfAborted();
  const cwd = mkdtempSync(join(tmpdir(), "duka-acp-"));
  const env = {
    HOME: cwd,
    USERPROFILE: cwd,
    XDG_CONFIG_HOME: join(cwd, "config"),
    XDG_DATA_HOME: join(cwd, "data"),
    XDG_CACHE_HOME: join(cwd, "cache"),
    ...adapter.environment(cwd),
  };
  for (const k of ["PATH", "SystemRoot", "TEMP", "TMP", "LANG"])
    if (!env[k] && process.env[k]) env[k] = process.env[k];
  let child,
    timer,
    waiting,
    serial = 0,
    sessionId,
    text = "",
    failure,
    stopped;
  const stop = (error) => {
    failure ??= error;
    waiting?.reject(failure);
    child?.kill();
  };
  const cancel = () => stop(Error("Abgebrochen."));
  try {
    child = spawn(binary || adapter.command, adapter.args, {
      cwd,
      env,
      windowsHide: true,
      stdio: ["pipe", "pipe", "ignore"],
    });
    stopped = new Promise((resolve) =>
      child.once("close", () => {
        resolve();
        stop(Error(name + " wurde beendet."));
      }),
    );
    child.once("error", () =>
      stop(
        Error(
          adapter.command + " CLI fehlt oder konnte nicht gestartet werden.",
        ),
      ),
    );
    child.stdin.on("error", () =>
      stop(Error(name + "-Verbindung unterbrochen.")),
    );
    timer = setTimeout(
      () => stop(Error(name + " antwortet nicht.")),
      input ? 300000 : 25000,
    );
    signal.addEventListener("abort", cancel, { once: true });
    const send = (message) =>
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n");
    const rpc = (method, params) =>
      new Promise((resolve, reject) => {
        if (failure) return reject(failure);
        waiting = { id: ++serial, resolve, reject };
        send({ id: serial, method, params });
      });
    createInterface({ input: child.stdout }).on("line", (line) => {
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        return stop(Error("Ungültige ACP-Nachricht."));
      }
      if (msg?.jsonrpc !== "2.0")
        return stop(Error("Ungültiges ACP-Protokoll."));
      if (msg.method && msg.id != null) {
        send({ id: msg.id, error: { code: -32601, message: "Not available" } });
        return stop(Error("Werkzeugzugriff blockiert."));
      }
      if (
        msg.method === "session/update" &&
        sessionId &&
        msg.params?.sessionId === sessionId
      ) {
        const u = msg.params.update;
        if (
          u?.sessionUpdate === "config_option_update" &&
          adapter.validateMode
        ) {
          try {
            adapter.validateMode(u.configOptions);
          } catch (e) {
            return stop(e);
          }
        }
        if (["tool_call", "tool_call_update"].includes(u?.sessionUpdate))
          return stop(Error("Werkzeugzugriff blockiert."));
        if (
          u?.sessionUpdate === "agent_message_chunk" &&
          u.content?.type === "text"
        ) {
          if (
            typeof u.content.text !== "string" ||
            text.length + u.content.text.length > 4000000
          )
            return stop(Error("Ungültige Antwortgröße."));
          const before = text.length;
          text += u.content.text;
          if (
            !before ||
            Math.floor(before / 512) !== Math.floor(text.length / 512)
          )
            progress(name + " · " + text.length + " Zeichen");
        }
      } else if (waiting && msg.id === waiting.id) {
        const job = waiting;
        waiting = undefined;
        if (msg.error?.data?.status === 429) {
          const wait = msg.error.data.retryAfterMs;
          const time =
            Number.isFinite(wait) && wait > 0
              ? " Erneut in etwa " +
                Math.ceil(wait / 60000) +
                " Minuten versuchen."
              : " Bitte später erneut versuchen.";
          job.reject(
            Error(
              (name === "OpenCode" &&
              msg.error.data.errorName === "provider.free-limit"
                ? name + ": kostenloses Kontingent erschöpft."
                : name + ": Anfragelimit erreicht.") + time,
            ),
          );
        } else if (msg.error)
          job.reject(
            Error(
              name +
                " konnte die Anfrage nicht ausführen. Modell und Zugang prüfen.",
            ),
          );
        else job.resolve(msg.result);
      }
    });
    const info = await rpc("initialize", {
      protocolVersion: 1,
      clientCapabilities: {},
    });
    if (info.protocolVersion !== 1 || info.agentInfo?.name !== adapter.identity)
      throw Error("Inkompatible " + name + "-Version.");
    await adapter.authenticate?.(info, rpc);
    const session = await rpc("session/new", { cwd, mcpServers: [] });
    sessionId = session.sessionId;
    if (!sessionId) throw Error("Keine ACP-Sitzung.");
    const result = await adapter.configure(session, input, rpc);
    if (!input) return result;
    const images = input.images ?? [];
    if (images.length && !info.agentCapabilities?.promptCapabilities?.image)
      throw Error("Bilder werden hier nicht unterstützt.");
    prepareImages(images, cwd, input.validateImage);
    const prompt = [
      { type: "text", text: input.prompt },
      ...images.map((src) => ({
        type: "image",
        mimeType: src.slice(5, src.indexOf(";")),
        data: src.split(",")[1],
      })),
    ];
    const turn = await rpc("session/prompt", { sessionId, prompt });
    if (failure) throw failure;
    if (turn.stopReason !== "end_turn")
      throw Error(name + "-Auftrag unvollständig.");
    try {
      return JSON.parse(
        text
          .trim()
          .replace(/^```(?:json)?\s*/, "")
          .replace(/\s*```$/, ""),
      );
    } catch {
      throw Error("Keine gültige Duka-Änderung von " + name + ".");
    }
  } finally {
    signal.removeEventListener("abort", cancel);
    clearTimeout(timer);
    if (child) {
      child.kill("SIGKILL");
      await stopped;
    }
    rmSync(cwd, { recursive: true, force: true, maxRetries: 3 });
  }
}
