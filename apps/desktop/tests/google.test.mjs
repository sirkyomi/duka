import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { models, generate } from "../src-tauri/host/google.mjs";

function writeFakeAgent(dir, fn) {
  const script = join(dir, "agent.cjs");
  if (process.platform === "win32") {
    writeFileSync(script, "(" + fn.toString() + ")();\n");
    const cmd = join(dir, "agent.cmd");
    writeFileSync(
      cmd,
      `@echo off\r\n"${process.execPath}" "${script}" %*\r\n`,
    );
    return cmd;
  }
  writeFileSync(script, "#!/usr/bin/env node\n(" + fn.toString() + ")();\n", {
    mode: 0o700,
  });
  return script;
}

function fakeAgent() {
  const assert = require("node:assert/strict");
  const lines = require("node:readline").createInterface({
    input: process.stdin,
  });
  lines.on("close", () => process.exit(0));
  const apiKeyMode = Boolean(process.env.GEMINI_API_KEY);
  assert.ok(process.argv.includes("--sandbox"));
  assert.ok(!process.env.OPENCODE_API_KEY && !process.env.ANTHROPIC_API_KEY);
  if (apiKeyMode) {
    assert.equal(process.env.HOME, process.cwd());
    assert.equal(process.env.GEMINI_API_KEY, "duka-local-test");
    assert.ok(process.argv.includes("--app-data-dir"));
    assert.ok(process.argv.includes("duka-google"));
  } else {
    assert.ok(!process.argv.includes("duka-google"));
  }
  const send = (msg) => console.log(JSON.stringify({ jsonrpc: "2.0", ...msg }));
  const configOptions = [
    {
      category: "model",
      id: "model",
      currentValue: "gemini-test",
      options: [{ value: "gemini-test", name: "Gemini Test" }],
    },
    {
      category: "thought_level",
      id: "thought_level",
      currentValue: "low",
      options: [{ value: "low" }, { value: "high" }],
    },
    { category: "mode", currentValue: "default" },
  ];
  let auth = !apiKeyMode;
  const update = (update) =>
    send({ method: "session/update", params: { sessionId: "s", update } });
  lines.on("line", (line) => {
    const { id, method, params } = JSON.parse(line);
    if (!method) return;
    const reply = (result) => send({ id, result });
    if (method === "initialize") {
      assert.deepEqual(params.clientCapabilities, {});
      return reply({
        agentInfo: { name: "Antigravity ACP Server" },
        protocolVersion: 1,
        authMethods: [
          { id: "oauth-personal" },
          { id: "gemini-api-key" },
        ],
        agentCapabilities: { promptCapabilities: { image: true } },
      });
    }
    if (method === "authenticate") {
      assert.ok(apiKeyMode, "Unexpected authenticate call in subscription mode");
      assert.deepEqual(params, { methodId: "gemini-api-key" });
      auth = true;
      return reply({});
    }
    assert.ok(auth);
    if (method === "session/new") {
      assert.deepEqual(params, { cwd: process.cwd(), mcpServers: [] });
      if (process.env.DUKA_TEST_UNAUTH === "1")
        return send({
          id,
          error: { code: -32000, message: "Authentication required" },
        });
      return reply({
        sessionId: "s",
        models: {
          availableModels: [
            { modelId: "gemini-test-low" },
            { modelId: "gemini-test-high" },
          ],
        },
        configOptions,
      });
    }
    if (method === "session/set_config_option") {
      configOptions.find((o) => o.id === params.configId).currentValue =
        params.value;
      return reply({ configOptions });
    }
    assert.equal(method, "session/prompt");
    assert.equal(configOptions[1].currentValue, "high");
    const text = params.prompt[0].text;
    if (text === "wait") return;
    if (text === "tool")
      return send({ method: "session/request_permission", id: 12, params: {} });
    if (text === "unsafe")
      return update({
        sessionUpdate: "config_option_update",
        configOptions: [{ category: "mode", currentValue: "accept-edits" }],
      });
    const edit = params.prompt.length > 1;
    if (edit) assert.equal(params.prompt[1].mimeType, "image/png");
    const result = edit
      ? {
          intent: "edit",
          operations: [
            { op: "update", nodeId: "caption", patch: { content: "Weiter" } },
          ],
        }
      : {
          intent: "new",
          operations: [
            {
              op: "insert",
              parentId: "root_main",
              node: {
                type: "frame",
                name: "Login",
                id: "login",
                width: 360,
                height: 640,
              },
            },
            {
              op: "insert",
              parentId: "login",
              node: {
                type: "text",
                id: "caption",
                name: "Button",
                content: "Anmelden",
                width: 160,
                height: 48,
                fontSize: 18,
                fills: [{ type: "solid", color: "#222222" }],
              },
            },
          ],
        };
    update({
      sessionUpdate: "agent_thought_chunk",
      content: { type: "text", text: "Plane das Layout …" },
    });
    for (const chunk of ["{", JSON.stringify(result).slice(1)])
      update({
        sessionUpdate: "agent_message_chunk",
        content: { type: "text", text: chunk },
      });
    reply({ stopReason: "end_turn" });
  });
}

test("Google supports local subscription mode and isolated API-key mode, blocks tools and unsafe mode changes", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "duka-google-test-"));
  const original = process.env;
  process.env = {
    ...original,
    DUKA_ANTIGRAVITY: writeFakeAgent(dir, fakeAgent),
    ANTHROPIC_API_KEY: "other",
    OPENCODE_API_KEY: "other",
  };
  t.after(() => {
    process.env = original;
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  });
  delete process.env.GEMINI_API_KEY;
  const controller = new AbortController();

  // 1. Subscription mode (no GEMINI_API_KEY)
  const subList = await models(controller.signal);
  assert.deepEqual(subList[0].efforts, ["low", "high"]);
  const run = (prompt, effort = "high") =>
    generate(
      { model: "gemini-test", prompt, effort },
      () => {},
      controller.signal,
    );
  await assert.rejects(run("invalid", "medium"), /Denkaufwand/);
  await assert.rejects(run("tool"), /blockiert/);
  await assert.rejects(run("unsafe"), /Standardmodus/);
  const waiting = run("wait");
  setTimeout(() => controller.abort(), 150);
  await assert.rejects(waiting, /Abgebrochen/);
  // Run two-turn online-flow against the fake ACP server in subscription mode
  const out = execFileSync(
    process.execPath,
    ["tests/online-flow.mjs", "--online", "Google", "gemini-test", "high"],
    { timeout: 90000, encoding: "utf8" },
  );
  assert.match(out, /original preserved, reopened/);

  // 2. API-key mode (GEMINI_API_KEY set)
  const apiController = new AbortController();
  process.env.GEMINI_API_KEY = "duka-local-test";
  const apiList = await models(apiController.signal);
  assert.deepEqual(apiList[0].efforts, ["low", "high"]);
  const events = [];
  const apiResult = await generate(
    { model: "gemini-test", prompt: "create", effort: "high" },
    (msg) => events.push(msg),
    apiController.signal,
  );
  assert.equal(apiResult.intent, "new");
  assert.ok(
    events.some((m) => m.startsWith("Google") && !m.includes("Zeichen")),
    "expected provider-prefixed plain status without Zeichen count",
  );
  assert.ok(
    !events.some((m) => m.includes("Zeichen")),
    "unexpected raw Zeichen progress message",
  );
  const parsed = events
    .filter((m) => m.startsWith("\u001e"))
    .map((m) => JSON.parse(m.slice(1)));
  assert.ok(parsed.some((e) => e.type === "phase" && e.phase === "thinking"));
  assert.ok(parsed.some((e) => e.type === "thought" && e.text.includes("Plane")));
  assert.ok(parsed.some((e) => e.type === "phase" && e.phase === "generating"));
  assert.ok(parsed.some((e) => e.type === "ops" && e.count === 2));
});
