import test from "node:test";
import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { dispatch } from "../src-tauri/host/workspace.mjs";

const seed = resolve("src-tauri/seed");
const sample = JSON.parse(readFileSync("../../engine/tests/dashboard.json"));
const win = process.platform === "win32";
const FOREIGN_KEYS = [
  "OPENAI_API_KEY",
  "ANTHROPIC_API_KEY",
  "GEMINI_API_KEY",
  "OPENCODE_API_KEY",
];

function writeFakeExe(dir, baseName, jsCode) {
  const script = join(dir, baseName + ".cjs");
  if (win) {
    writeFileSync(script, jsCode);
    const cmd = join(dir, baseName + ".cmd");
    writeFileSync(
      cmd,
      `@echo off\r\n"${process.execPath}" "${script}" %*\r\n`,
    );
    return cmd;
  }
  writeFileSync(script, "#!/usr/bin/env node\n" + jsCode, { mode: 0o700 });
  return script;
}

function makeClaudeScript(reportPath) {
  return `const fs = require("node:fs");
const rl = require("node:readline");
const args = process.argv.slice(2);
if (args.includes("--help")) {
  console.log("--tools --no-session-persistence --strict-mcp-config --effort --input-format --include-partial-messages --safe-mode --disable-slash-commands --bare");
  process.exit(0);
}
if (args[0] === "auth" && args[1] === "status") {
  console.log(JSON.stringify({ loggedIn: true }));
  process.exit(0);
}
let waiting = false;
const lines = rl.createInterface({ input: process.stdin });
lines.on("close", () => { if (!waiting) process.exit(0); });
lines.once("line", (line) => {
  const msg = JSON.parse(line);
  const prompt = msg.message?.content?.[0]?.text || "";
  fs.writeFileSync(${JSON.stringify(reportPath)}, JSON.stringify({
    cwd: process.cwd(),
    argv: process.argv.slice(2),
    env: process.env,
    prompt,
  }));
  if (prompt.includes("DUKA_ISOLATION_WAIT")) {
    waiting = true;
    setInterval(() => {}, 1000);
    return;
  }
  console.log(JSON.stringify({ type: "system", subtype: "init", tools: [], mcp_servers: [] }));
  console.log(JSON.stringify({
    type: "result",
    subtype: "success",
    is_error: false,
    result: JSON.stringify({ intent: "new", operations: ${JSON.stringify(sample.operations)} }),
  }));
  process.exit(0);
});`;
}

function makeAcpScript(reportPath, identity, kind) {
  return `const fs = require("node:fs");
const rl = require("node:readline");
const options = ${JSON.stringify(
    kind === "google"
      ? [
          {
            id: "mode",
            category: "mode",
            currentValue: "default",
            options: [{ value: "default", name: "Default" }],
          },
          {
            id: "model",
            category: "model",
            currentValue: "gemini-2.5-pro",
            options: [{ value: "gemini-2.5-pro", name: "Gemini 2.5 Pro" }],
          },
          {
            id: "thought",
            category: "thought_level",
            currentValue: "medium",
            options: [{ value: "medium", name: "Medium" }],
          },
        ]
      : [
          {
            id: "model",
            category: "model",
            currentValue: "opencode/local",
            options: [{ value: "opencode/local", name: "Local" }],
          },
        ],
  )};
const state = new Map(options.map((o) => [o.id, o.currentValue]));
const snapshot = () => options.map((o) => ({ ...o, currentValue: state.get(o.id) }));
const send = (obj) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...obj }) + "\\n");
let waiting = false;
const lines = rl.createInterface({ input: process.stdin });
lines.on("close", () => { if (!waiting) process.exit(0); });
lines.on("line", (line) => {
  const m = JSON.parse(line);
  if (m.method === "initialize") {
    send({
      id: m.id,
      result: {
        protocolVersion: 1,
        agentInfo: { name: ${JSON.stringify(identity)} },
        agentCapabilities: { promptCapabilities: { image: true } },
        authMethods: [{ id: "gemini-api-key" }],
      },
    });
  } else if (m.method === "session/new") {
    send({
      id: m.id,
      result: {
        sessionId: "s-iso",
        configOptions: snapshot(),
        ...( ${JSON.stringify(kind === "google")} ? { models: { availableModels: [{ modelId: "gemini-2.5-pro-medium" }] } } : {} ),
      },
    });
  } else if (m.method === "session/set_config_option") {
    state.set(m.params.configId, m.params.value);
    send({ id: m.id, result: { configOptions: snapshot() } });
  } else if (m.method === "session/prompt") {
    const prompt = (m.params.prompt || []).filter((p) => p.type === "text").map((p) => p.text).join("\\n");
    fs.writeFileSync(${JSON.stringify(reportPath)}, JSON.stringify({
      cwd: process.cwd(),
      argv: process.argv.slice(2),
      env: process.env,
      prompt,
    }));
    if (prompt.includes("DUKA_ISOLATION_WAIT")) {
      waiting = true;
      setInterval(() => {}, 1000);
      return;
    }
    send({
      method: "session/update",
      params: {
        sessionId: "s-iso",
        update: {
          sessionUpdate: "agent_message_chunk",
          content: {
            type: "text",
            text: JSON.stringify({ intent: "new", operations: ${JSON.stringify(sample.operations)} }),
          },
        },
      },
    });
    send({ id: m.id, result: { stopReason: "end_turn" } });
  }
});`;
}

test("agent processes stay isolated from project folder and foreign API keys, and cancel cleanly", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "duka-isolation-"));
  const binDir = join(root, "bin");
  const folder = join(root, "Secret Project Folder");
  const shared = join(root, "shared");
  mkdirSync(binDir);
  mkdirSync(folder);

  const saved = {};
  for (const key of [
    ...FOREIGN_KEYS,
    "DUKA_CLAUDE",
    "DUKA_ANTIGRAVITY",
    "DUKA_OPENCODE",
    "DUKA_OPENCODE_ISOLATED",
  ]) {
    saved[key] = process.env[key];
  }
  t.after(() => {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    rmSync(root, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 });
  });

  // Set fake foreign keys for every provider in host env.
  for (const key of FOREIGN_KEYS) {
    process.env[key] = "secret-" + key.toLowerCase();
  }
  delete process.env.DUKA_OPENCODE_ISOLATED;

  const cases = [
    {
      provider: "Claude Code",
      envVar: "DUKA_CLAUDE",
      omitKey: "ANTHROPIC_API_KEY",
      model: "sonnet",
      effort: "medium",
      report: join(root, "claude-report.json"),
      exe: (report) => writeFakeExe(binDir, "claude", makeClaudeScript(report)),
    },
    {
      provider: "Google",
      envVar: "DUKA_ANTIGRAVITY",
      omitKey: "GEMINI_API_KEY",
      model: "gemini-2.5-pro",
      effort: "medium",
      report: join(root, "google-report.json"),
      exe: (report) =>
        writeFakeExe(
          binDir,
          "agy",
          makeAcpScript(report, "Antigravity ACP Server", "google"),
        ),
    },
    {
      provider: "OpenCode",
      envVar: "DUKA_OPENCODE",
      omitKey: "OPENCODE_API_KEY",
      model: "opencode/local",
      effort: "auto",
      report: join(root, "opencode-report.json"),
      exe: (report) =>
        writeFakeExe(
          binDir,
          "opencode",
          makeAcpScript(report, "OpenCode", "opencode"),
        ),
    },
  ];

  for (const c of cases) {
    const caseFolder = join(folder, c.provider.replaceAll(" ", "-"));
    mkdirSync(caseFolder, { recursive: true });
    // Reset all foreign keys, delete only the current provider's key to test subscription/profile mode.
    for (const key of FOREIGN_KEYS) {
      process.env[key] = "secret-" + key.toLowerCase();
    }
    delete process.env[c.omitKey];
    process.env[c.envVar] = c.exe(c.report);

    const ask = (action, data = {}, signal = AbortSignal.timeout(20000)) =>
      dispatch({ action, data, folder: caseFolder, shared }, seed, () => {}, signal);

    const project = await ask("create");
    const created = await ask("generate", {
      id: project.id,
      revision: project.revision,
      provider: c.provider,
      model: c.model,
      effort: c.effort,
      prompt: "Isolierter Entwurf",
    });
    assert.equal(created.preview.version, 1, c.provider + " should create v1");

    const observed = JSON.parse(readFileSync(c.report, "utf8"));
    assert.notEqual(observed.cwd, caseFolder, c.provider + " cwd must differ from project");
    assert.ok(
      !observed.cwd.includes(caseFolder),
      c.provider + " cwd must not contain project path",
    );
    assert.equal(
      existsSync(observed.cwd),
      false,
      c.provider + " temp cwd must be deleted after completion",
    );
    assert.ok(
      !JSON.stringify(observed.argv).includes(caseFolder),
      c.provider + " argv must not contain project path",
    );
    assert.ok(
      !JSON.stringify(observed.env).includes(caseFolder),
      c.provider + " env must not contain project path",
    );
    assert.ok(
      !observed.prompt.includes(caseFolder),
      c.provider + " prompt must not contain project path",
    );
    for (const key of FOREIGN_KEYS) {
      assert.equal(
        observed.env[key],
        undefined,
        `${c.provider} must not inherit ${key}`,
      );
    }

    // Abort test: verify hung process tree terminates quickly and temp cwd is removed.
    rmSync(c.report, { force: true });
    const controller = new AbortController();
    const start = Date.now();
    const waitPromise = ask(
      "generate",
      {
        id: created.id,
        revision: created.revision,
        provider: c.provider,
        model: c.model,
        effort: c.effort,
        prompt: "DUKA_ISOLATION_WAIT",
      },
      controller.signal,
    );
    const watcher = setInterval(() => {
      if (existsSync(c.report)) {
        clearInterval(watcher);
        controller.abort();
      }
    }, 50);
    const killTimeout = setTimeout(() => {
      clearInterval(watcher);
      controller.abort();
    }, 10000);
    try {
      await assert.rejects(waitPromise, /Abgebrochen/);
    } finally {
      clearInterval(watcher);
      clearTimeout(killTimeout);
    }
    const elapsed = Date.now() - start;
    assert.ok(
      elapsed < 10000,
      `${c.provider} abort took too long (${elapsed}ms)`,
    );
    const aborted = JSON.parse(readFileSync(c.report, "utf8"));
    assert.equal(
      existsSync(aborted.cwd),
      false,
      c.provider + " temp cwd must be deleted after abort",
    );
  }
});
