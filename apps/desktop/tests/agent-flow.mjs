import http from "node:http";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import {
  mkdirSync,
  readFileSync,
  mkdtempSync,
  writeFileSync,
  rmSync,
  realpathSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { once } from "node:events";
import { resolveCodexBinary } from "../src-tauri/host/cli.mjs";

const win = process.platform === "win32";
const resolvedCodex = process.env.CODEX_BIN
  ? { command: realpathSync(process.env.CODEX_BIN), prefix: [] }
  : resolveCodexBinary();
const hasCodex =
  resolvedCodex.command !== "codex" || Boolean(process.env.CODEX_BIN);
const opencode = process.env.OPENCODE_BIN
  ? realpathSync(process.env.OPENCODE_BIN)
  : null;
assert.ok(
  hasCodex || opencode,
  "Set CODEX_BIN and/or OPENCODE_BIN (or install Codex locally)",
);
const providers = [
  ...(opencode ? ["OpenCode"] : []),
  ...(hasCodex ? ["Codex"] : []),
];

const cwd = resolve("src-tauri");
const sample = JSON.parse(readFileSync("../../engine/tests/dashboard.json"));
const base = mkdtempSync(join(tmpdir(), "duka-agents-"));
const quoteSh = (s) => "'" + s.replaceAll("'", "'\\''") + "'";
const quoteCmd = (s) => '"' + s.replaceAll('"', '""') + '"';
const requests = [];
let cancel;
const server = http.createServer(async (req, res) => {
  let body = "";
  for await (const buf of req) body += buf;
  const request = JSON.parse(body);
  const turn = ["DUKA_CREATE", "DUKA_EDIT", "DUKA_CANCEL", "DUKA_INVALID"].find(
    (key) => body.includes(key),
  );
  const parts = (request.messages ?? request.input ?? []).flatMap((message) =>
    Array.isArray(message.content) ? message.content : [],
  );
  const image = parts.some(
    (part) =>
      ["image_url", "input_image"].includes(part.type) &&
      (part.image_url?.url ?? part.image_url)?.startsWith("data:image/"),
  );
  requests.push({ turn, image, tools: request.tools?.length ?? 0 });
  if (turn === "DUKA_CANCEL") {
    cancel();
    return;
  }
  const text =
    turn === "DUKA_CREATE"
      ? JSON.stringify({ ...sample, intent: "new" })
      : turn === "DUKA_INVALID"
        ? JSON.stringify({ intent: "edit", operations: [{ op: "approve" }] })
        : turn === "DUKA_EDIT"
          ? JSON.stringify({
              intent: "edit",
              operations: [
                {
                  op: "update",
                  nodeId: "title",
                  patch: { content: "Local change" },
                },
              ],
            })
          : "Local title";
  res.writeHead(200, { "content-type": "text/event-stream" });
  if (req.url === "/v1/responses") {
    const emit = (type, p) =>
      res.write(
        "event: " + type + "\ndata: " + JSON.stringify({ type, ...p }) + "\n\n",
      );
    const item = {
      id: "msg_01",
      type: "message",
      role: "assistant",
      content: [{ type: "output_text", text }],
    };
    emit("response.created", {
      response: { id: "resp_01", status: "in_progress" },
    });
    emit("response.output_item.added", {
      item: { ...item, content: [] },
      output_index: 0,
    });
    emit("response.output_text.delta", {
      item_id: item.id,
      output_index: 0,
      content_index: 0,
      delta: text,
    });
    emit("response.output_item.done", { item, output_index: 0 });
    emit("response.completed", {
      response: { id: "resp_01", status: "completed", output: [item] },
    });
  } else {
    const emit = (delta, finish_reason = null) =>
      res.write(
        "data: " +
          JSON.stringify({
            id: "local",
            object: "chat.completion.chunk",
            created: 1,
            model: "local",
            choices: [{ index: 0, delta, finish_reason }],
          }) +
          "\n\n",
      );
    emit({ role: "assistant", content: text.slice(0, 8) });
    emit({ content: text.slice(8) });
    emit({}, "stop");
    res.write("data: [DONE]\n\n");
  }
  res.end();
});
try {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = "http://127.0.0.1:" + server.address().port + "/v1";
  const config = {
    model: "fixture/local",
    providers: {
      fixture: {
        name: "Fixture",
        env: ["FIXTURE_KEY"],
        package: "@opencode/ai/providers/openai-compatible",
        settings: { baseURL: url },
        models: { local: { name: "Local", attachment: true } },
      },
    },
  };
  const home = join(base, "home");
  mkdirSync(home);
  const env = {
    PATH: process.env.PATH,
    HOME: home,
    USERPROFILE: home,
    CODEX_HOME: home,
    TMPDIR: base,
    TEMP: base,
    TMP: base,
    ...(win
      ? { SystemRoot: process.env.SystemRoot, ComSpec: process.env.ComSpec }
      : {}),
  };
  // Preserve the actual adapter's isolation and permission settings.
  const merge =
    "JSON.stringify({...JSON.parse(process.env.OPENCODE_CONFIG_CONTENT),..." +
    JSON.stringify(config) +
    "})";
  if (opencode) {
    env.DUKA_OPENCODE = join(base, win ? "opencode.cmd" : "opencode");
    if (win) {
      const wrapperJs = join(base, "opencode-wrapper.cjs");
      writeFileSync(
        wrapperJs,
        `const { spawn } = require("node:child_process");
const merged = JSON.stringify({ ...JSON.parse(process.env.OPENCODE_CONFIG_CONTENT || "{}"), ...${JSON.stringify(config)} });
const child = spawn(${JSON.stringify(opencode)}, process.argv.slice(2), {
  stdio: "inherit",
  env: { ...process.env, FIXTURE_KEY: "local", OPENCODE_CONFIG_CONTENT: merged },
  windowsHide: true,
});
child.on("exit", (code) => process.exit(code ?? 1));
`,
      );
      writeFileSync(
        env.DUKA_OPENCODE,
        `@echo off\r\n${quoteCmd(process.execPath)} ${quoteCmd(wrapperJs)} %*\r\n`,
      );
    } else {
      writeFileSync(
        env.DUKA_OPENCODE,
        `#!/bin/sh
set -eu
OPENCODE_CONFIG_CONTENT=$(${quoteSh(process.execPath)} -p ${quoteSh(merge)})
export FIXTURE_KEY=local OPENCODE_CONFIG_CONTENT
exec ${quoteSh(opencode)} "$@"
`,
        { mode: 0o700 },
      );
    }
  }
  if (hasCodex) {
    env.DUKA_CODEX = join(base, win ? "codex.cmd" : "codex");
    if (win) {
      const wrapperJs = join(base, "codex-wrapper.cjs");
      writeFileSync(
        wrapperJs,
        `const { spawn } = require("node:child_process");
const args = process.argv.slice(2);
const command = ${JSON.stringify(resolvedCodex.command)};
const prefix = ${JSON.stringify(resolvedCodex.prefix)};
let forward;
if (args[0] === "login") process.exit(0);
else if (args[0] === "debug") forward = [...prefix, ...args];
else if (args[0] === "exec") forward = [
  ...prefix,
  "exec",
  "-c", 'model_provider="fixture"',
  "-c", 'model_providers.fixture={name="Local",base_url="${url}",wire_api="responses",requires_openai_auth=false}',
  ...args.slice(1),
];
else process.exit(1);
const child = spawn(command, forward, { stdio: "inherit", windowsHide: true });
child.on("exit", (code) => process.exit(code ?? 1));
`,
      );
      writeFileSync(
        env.DUKA_CODEX,
        `@echo off\r\n${quoteCmd(process.execPath)} ${quoteCmd(wrapperJs)} %*\r\n`,
      );
    } else {
      writeFileSync(
        env.DUKA_CODEX,
        `#!/bin/sh
case "$1" in
 login) exit 0;;
 debug) exec ${quoteSh(resolvedCodex.command)} "$@";;
 exec) shift; exec ${quoteSh(resolvedCodex.command)} exec -c 'model_provider="fixture"' -c 'model_providers.fixture={name="Local",base_url="${url}",wire_api="responses",requires_openai_auth=false}' "$@";;
 *) exit 1;;
esac
`,
        { mode: 0o700 },
      );
    }
  }
  for (const provider of providers) {
    const folder = join(base, provider);
    mkdirSync(folder);
    async function ask(action, data = {}) {
      const child = spawn(
        join(cwd, win ? "seed/node.exe" : "seed/node"),
        ["host/main.mjs"],
        {
          cwd,
          env,
          stdio: ["pipe", "pipe", "inherit"],
          windowsHide: true,
        },
      );
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        child.stdin.write("cancel\n");
      }, 30000);
      cancel = () => child.stdin.write("cancel\n");
      try {
        child.stdin.write(
          JSON.stringify({
            action,
            data: { provider, ...data },
            shared: join(base, "shared"),
            folder,
          }) + "\n",
        );
        let out = "";
        for await (const buf of child.stdout) out += buf;
        const messages = out
          .trim()
          .split("\n")
          .map((line) => JSON.parse(line));
        assert.ok(!timedOut, "Agent timeout");
        const last = messages.at(-1);
        if (last.error) throw Error(last.error);
        if (action === "generate")
          assert.ok(messages.some((m) => m.progress?.startsWith(provider)));
        return last.result;
      } finally {
        clearTimeout(timer);
        child.stdin.end();
      }
    }
    const list = await ask("models");
    const model =
      provider === "OpenCode"
        ? list.find((m) => m.id === "fixture/local")
        : list[0];
    assert.ok(model, "No local model");
    let state = await ask("create");
    const send = (prompt) =>
      ask("generate", {
        prompt,
        model: model.id,
        effort: model.standard,
        sharePreview: true,
        id: state.id,
        revision: state.revision,
      });
    state = await send("DUKA_CREATE");
    assert.equal(state.preview.version, 1);
    assert.equal(requests.at(-1).image, false);
    const first = state.preview.png;
    state = await send("DUKA_EDIT");
    assert.equal(state.preview.version, 2);
    assert.notEqual(state.preview.png, first);
    assert.equal(requests.at(-1).image, true);
    await assert.rejects(send("DUKA_INVALID"), /Unzulässige Operation/);
    await assert.rejects(send("DUKA_CANCEL"), /Abgebrochen/);
    const after = await ask("open");
    assert.equal(after.revision, 2);
    assert.equal(after.preview.png, state.preview.png);
    assert.equal(after.history.length, 2);
    assert.equal(after.screens[0].approved, null);
    assert.ok(
      requests.every((r) => r.tools === 0),
      "Unexpected tool exposure",
    );
    assert.deepEqual(
      requests.splice(0).map((r) => r.turn),
      ["DUKA_CREATE", "DUKA_EDIT", "DUKA_INVALID", "DUKA_CANCEL"],
    );
    console.log(provider, "OK");
  }
} finally {
  server.closeAllConnections();
  server.close();
  rmSync(base, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 });
}
