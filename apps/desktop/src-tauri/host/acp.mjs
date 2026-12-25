import { spawn } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, isAbsolute } from "node:path";
import { createInterface } from "node:readline";
import { prepareImages } from "./codex.mjs";
import { findOnPath, killProcessTree, profileEnv, spawnSpec } from "./cli.mjs";
import {
  createOperationStreamParser,
  extractJsonObject,
} from "./stream-parser.mjs";

// A single ACP process owns one disposable session. It never receives a project path.
const emitEvent = (progress, event) => progress("\u001e" + JSON.stringify(event));
export async function session(adapter, input, progress, signal) {
  const { name, binary } = adapter;
  adapter.check?.();
  if (binary && !isAbsolute(binary))
    throw Error("Absoluten " + name + "-Pfad angeben.");
  signal.throwIfAborted();
  const fullAccess = input?.fullAccess === true;
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), "duka-acp-")));
  const sessionCwd =
    fullAccess && input?.projectFolder ? input.projectFolder : cwd;
  const isolated =
    typeof adapter.isolateProfile === "function"
      ? adapter.isolateProfile(input)
      : adapter.isolateProfile !== false;
  const extra = adapter.environment(cwd, input);
  let env;
  if (isolated) {
    env = {
      HOME: cwd,
      USERPROFILE: cwd,
      XDG_CONFIG_HOME: join(cwd, "config"),
      XDG_DATA_HOME: join(cwd, "data"),
      XDG_CACHE_HOME: join(cwd, "cache"),
      ...extra,
    };
    for (const k of ["PATH", "SystemRoot", "TEMP", "TMP", "LANG", "ComSpec"])
      if (!env[k] && process.env[k]) env[k] = process.env[k];
  } else {
    env = profileEnv(extra);
  }
  const exe =
    binary ||
    findOnPath(adapter.commands ?? [adapter.command]) ||
    adapter.command;
  const args =
    typeof adapter.args === "function" ? adapter.args(input) : adapter.args;
  const spec = spawnSpec(exe, args);
  let child,
    timer,
    waiting,
    serial = 0,
    sessionId,
    text = "",
    thoughtChars = 0,
    opsCount = 0,
    failure,
    stopped;
  const parser = input
    ? createOperationStreamParser({
        allowEmbedFile: fullAccess,
        onIntent: (intent) =>
          emitEvent(progress, { type: "stream_intent", intent }),
        onNote: (note) => emitEvent(progress, { type: "stream_note", note }),
        onOperation: (op, count) => {
          opsCount = Math.max(opsCount, count);
          emitEvent(progress, { type: "stream_op", op, count });
          emitEvent(progress, {
            type: "ops",
            count: opsCount,
            chars: text.length,
          });
        },
      })
    : null;
  const stop = (error) => {
    failure ??= error;
    waiting?.reject(failure);
    child?.stdin?.end();
    killProcessTree(child);
  };
  const cancel = () => stop(Error("Abgebrochen."));
  try {
    child = spawn(spec.command, spec.args, {
      cwd: sessionCwd,
      env,
      windowsHide: true,
      stdio: ["pipe", "pipe", "ignore"],
      ...spec.options,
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
          (adapter.commandLabel || adapter.command) +
            " CLI fehlt oder konnte nicht gestartet werden.",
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
        if (fullAccess && msg.method === "session/request_permission") {
          const opts = msg.params?.options;
          const allow = Array.isArray(opts)
            ? opts.find((o) =>
                /allow|approve|always|once/i.test(
                  String(o?.kind || o?.optionId || o?.name || ""),
                ),
              ) || opts[0]
            : null;
          send({
            id: msg.id,
            result: allow
              ? {
                  outcome: {
                    outcome: "selected",
                    optionId: allow.optionId ?? allow.id,
                  },
                }
              : { outcome: { outcome: "approved" } },
          });
          return;
        }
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
          !fullAccess &&
          u?.sessionUpdate === "config_option_update" &&
          adapter.validateMode
        ) {
          try {
            adapter.validateMode(u.configOptions);
          } catch (e) {
            return stop(e);
          }
        }
        if (["tool_call", "tool_call_update"].includes(u?.sessionUpdate)) {
          if (!fullAccess) return stop(Error("Werkzeugzugriff blockiert."));
          emitEvent(progress, {
            type: "phase",
            phase: "browsing",
            label: name + " nutzt Werkzeug …",
          });
        }
        if (
          u?.sessionUpdate === "agent_thought_chunk" &&
          u.content?.type === "text" &&
          typeof u.content.text === "string" &&
          thoughtChars < 40000
        ) {
          const chunk = u.content.text.slice(0, 40000 - thoughtChars);
          if (chunk) {
            thoughtChars += chunk.length;
            emitEvent(progress, { type: "thought", text: chunk });
          }
        }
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
          if (!before) {
            progress(name + " erstellt den Entwurf …");
            emitEvent(progress, {
              type: "phase",
              phase: "generating",
              label: name + " erstellt den Entwurf …",
            });
          }
          parser?.feed(u.content.text);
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
        } else if (
          msg.error &&
          adapter.authError &&
          (msg.error.code === -32000 ||
            /auth|login|unauthenticated|sign.?in/i.test(msg.error.message || ""))
        ) {
          job.reject(Error(adapter.authError));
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
    const session = await rpc("session/new", { cwd: sessionCwd, mcpServers: [] });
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
    progress(name + " denkt nach …");
    emitEvent(progress, {
      type: "phase",
      phase: "thinking",
      label: name + " denkt nach …",
    });
    const turn = await rpc("session/prompt", { sessionId, prompt });
    if (failure) throw failure;
    if (turn.stopReason !== "end_turn")
      throw Error(name + "-Auftrag unvollständig.");
    try {
      return extractJsonObject(text);
    } catch {
      throw Error("Keine gültige Duka-Änderung von " + name + ".");
    }
  } finally {
    signal.removeEventListener("abort", cancel);
    clearTimeout(timer);
    if (child) {
      child.stdin?.end();
      killProcessTree(child);
      await stopped;
    }
    rmSync(cwd, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 });
  }
}
