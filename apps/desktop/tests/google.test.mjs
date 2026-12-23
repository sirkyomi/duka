import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { models, generate } from "../src-tauri/host/google.mjs";

function fakeAgent() {
  const assert = require("node:assert/strict");
  const lines = require("node:readline").createInterface({
    input: process.stdin,
  });
  assert.ok(process.argv.includes("--sandbox"));
  assert.equal(process.env.HOME, process.cwd());
  assert.equal(process.env.GEMINI_API_KEY, "duka-local-test");
  assert.ok(!process.env.OPENCODE_API_KEY && !process.env.ANTHROPIC_API_KEY);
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
  let auth = false;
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
        authMethods: [{ id: "gemini-api-key" }],
        agentCapabilities: { promptCapabilities: { image: true } },
      });
    }
    if (method === "authenticate") {
      assert.deepEqual(params, { methodId: "gemini-api-key" });
      auth = true;
      return reply({});
    }
    assert.ok(auth);
    if (method === "session/new") {
      assert.deepEqual(params, { cwd: process.cwd(), mcpServers: [] });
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
    for (const chunk of ["{", JSON.stringify(result).slice(1)])
      update({
        sessionUpdate: "agent_message_chunk",
        content: { type: "text", text: chunk },
      });
    reply({ stopReason: "end_turn" });
  });
}

test(
  "Google isolates ACP credentials, verifies effort and blocks tool access and unsafe mode changes",
  { skip: process.platform === "win32" },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), "duka-google-test-"));
    const original = process.env;
    process.env = {
      ...original,
      DUKA_ANTIGRAVITY: join(dir, "agent.cjs"),
      ANTHROPIC_API_KEY: "other",
      OPENCODE_API_KEY: "other",
    };
    t.after(() => {
      process.env = original;
      rmSync(dir, { recursive: true, force: true });
    });
    writeFileSync(
      process.env.DUKA_ANTIGRAVITY,
      "#!/usr/bin/env node\n(" + fakeAgent.toString() + ")()",
      { mode: 0o700 },
    );
    delete process.env.GEMINI_API_KEY;
    const controller = new AbortController();
    await assert.rejects(models(controller.signal), /GEMINI_API_KEY/);
    process.env.GEMINI_API_KEY = "duka-local-test";
    const list = await models(controller.signal);
    assert.deepEqual(list[0].efforts, ["low", "high"]);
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
    // The executable path is pinned to this test's local fake ACP server.
    const out = execFileSync(
      process.execPath,
      ["tests/online-flow.mjs", "--online", "Google", "gemini-test", "high"],
      { timeout: 90000, encoding: "utf8" },
    );
    assert.match(out, /original preserved, reopened/);
  },
);
