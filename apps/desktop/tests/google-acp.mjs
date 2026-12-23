// Disposable CLI session with a dummy credential. No user login, tools or prompts.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { join, isAbsolute } from "node:path";
import { tmpdir } from "node:os";
import { createInterface } from "node:readline";
import { once } from "node:events";
import assert from "node:assert/strict";
const command = process.env.ANTIGRAVITY_BIN;
assert.ok(
  command && isAbsolute(command),
  "Set ANTIGRAVITY_BIN to an absolute executable",
);
const cwd = mkdtempSync(join(tmpdir(), "duka-google-"));
try {
  const child = spawn(
    command,
    [
      "acp",
      "--disable-telemetry",
      "--sandbox",
      "--app-data-dir",
      "duka-google",
    ],
    {
      cwd,
      env: {
        HOME: cwd,
        USERPROFILE: cwd,
        PATH: process.env.PATH,
        TMPDIR: cwd,
        TEMP: cwd,
        TMP: cwd,
        SystemRoot: process.env.SystemRoot,
      },
      stdio: ["pipe", "pipe", "ignore"],
      windowsHide: true,
    },
  );
  const closed = once(child, "close").catch(() => {});
  const timer = setTimeout(() => child.kill("SIGKILL"), 15000);
  child.stdin.on("error", () => child.kill());
  try {
    await once(child, "spawn");
    child.stdin.write(
      JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: 1, clientCapabilities: {} },
      }) + "\n",
    );
    const lines = createInterface({ input: child.stdout });
    let info;
    for await (const line of lines) {
      const packet = JSON.parse(line);
      assert.equal(
        packet.method,
        undefined,
        "Unexpected request during initialization",
      );
      assert.equal(packet.id, 1);
      info = packet.result;
      break;
    }
    assert.equal(
      info?.protocolVersion,
      1,
      "No compatible initialization response",
    );
    console.log({
      name: info.agentInfo?.name,
      images: info.agentCapabilities?.promptCapabilities?.image === true,
      auth: info.authMethods?.map((m) => m.id),
    });
  } finally {
    child.stdin.end();
    child.kill();
    await closed;
    clearTimeout(timer);
  }
} finally {
  rmSync(cwd, { recursive: true, force: true });
}

process.env.GEMINI_API_KEY = "duka-local-test";
process.env.DUKA_ANTIGRAVITY = command;
const google = await import("../src-tauri/host/google.mjs");
const models = await google.models(AbortSignal.timeout(15000));
assert.ok(models.length && models.every((m) => m.efforts.includes(m.standard)));
console.log(models.length, "Gemini models advertised, no generation requested");
// Confirm model and effort changes with the actual CLI. Stop at local image
// validation, before any session/prompt request can be sent.
const selected = models.find((m) => !m.preferred) ?? models[0];
const stop = new AbortController();
const boundary = new Error("Reached local validation");
await assert.rejects(
  google.generate(
    {
      model: selected.id,
      effort: selected.efforts.at(-1),
      images: ["data:image/png;base64,AA=="],
      validateImage() {
        stop.abort();
        throw boundary;
      },
    },
    () => {},
    stop.signal,
  ),
  (e) => e === boundary,
);
console.log("Native model and effort acknowledged before image validation");
