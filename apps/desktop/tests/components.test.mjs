import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import {
  mkdirSync,
  writeFileSync,
  mkdtempSync,
  renameSync,
  rmSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { inventory, launcher, signedRelease } from "../src-tauri/host/releases.mjs";
import { execFileSync } from "node:child_process";
import { generate, models } from "../src-tauri/host/opencode.mjs";
function folder(t) {
  const dir = mkdtempSync(join(tmpdir(), "duka-components-"));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  return dir;
}
test("signed component selection rejects changes, rollback and forged manifests", (t) => {
  const root = folder(t),
    dir = join(root, "updates", "skill");
  mkdirSync(dir, { recursive: true });
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  writeFileSync(
    join(root, "release-public.pem"),
    publicKey.export({ format: "pem", type: "spki" }),
  );
  const stage = (sequence) => {
    const tmp = mkdtempSync(join(dir, "stage"));
    writeFileSync(join(tmp, "SKILL.md"), "skill " + sequence);
    const digest = inventory(tmp),
      path = join(dir, digest);
    renameSync(tmp, path);
    const manifest = JSON.stringify({
      kind: "skill",
      protocol: 1,
      sequence,
      digest,
      target: "any",
    });
    const envelope = {
      manifest,
      signature: sign(null, Buffer.from(manifest), privateKey).toString(
        "base64",
      ),
    };
    return { path, envelope };
  };
  const choose = (envelope) => {
    writeFileSync(join(dir, "next.json"), JSON.stringify(envelope));
    return signedRelease(root, root, "skill", () => {});
  };
  const first = stage(1),
    next = stage(2),
    bad = stage(3);
  assert.equal(choose(first.envelope).path, first.path);
  assert.equal(choose(next.envelope).path, next.path);
  assert.equal(choose(first.envelope).path, next.path);
  assert.equal(choose({ ...bad.envelope, signature: "fake" }).path, next.path);
  writeFileSync(join(bad.path, "SKILL.md"), "changed");
  assert.equal(choose(bad.envelope).path, next.path);
});
test("isolated ACP accepts streamed JSON, refuses tool access and honors cancellation", async (t) => {
  const dir = folder(t);
  const script = join(dir, "acp.cjs");
  const code = `const lines=require("node:readline").createInterface({input:process.stdin});
 lines.on("close",()=>process.exit(0));
 const send=m=>console.log(JSON.stringify({jsonrpc:"2.0",...m}));
 const configOptions=[{category:"model",id:"model",currentValue:"local",options:[{value:"local",name:"Local"}]}];
 lines.on("line",line=>{
 const {id,method,params}=JSON.parse(line);
 if(!method)return;
 if(method==="initialize")return send({id,result:{agentInfo:{name:"OpenCode"},protocolVersion:1}});
 if(method==="session/new")return send({id,result:{sessionId:"session",configOptions}});
 if(method==="session/set_config_option")return send({id,result:{configOptions}});
 if(params.prompt[0].text==="quota")return send({id,error:{code:-32603,data:{status:429,errorName:"provider.free-limit",retryAfterMs:65000}}});
 if(params.prompt[0].text==="tool")return send({id:42,method:"session/request_permission",params:{}});
 if(params.prompt[0].text==="wait")return;
 for(const text of ['{"intent":"edit","operations":[','{"op":"update","nodeId":"title","patch":{"content":"Hi"}}',']}'])send({method:"session/update",params:{sessionId:"session",update:{sessionUpdate:"agent_message_chunk",content:{type:"text",text}}}});
 send({id,result:{stopReason:"end_turn"}});
 });`;
  const exe =
    process.platform === "win32"
      ? (() => {
          writeFileSync(script, code);
          const cmd = join(dir, "acp.cmd");
          writeFileSync(
            cmd,
            `@echo off\r\n"${process.execPath}" "${script}" %*\r\n`,
          );
          return cmd;
        })()
      : (() => {
          writeFileSync(script, "#!/usr/bin/env node\n" + code, {
            mode: 0o700,
          });
          return script;
        })();
  const previous = process.env.DUKA_OPENCODE;
  const previousIso = process.env.DUKA_OPENCODE_ISOLATED;
  t.after(() => {
    if (previous === undefined) delete process.env.DUKA_OPENCODE;
    else process.env.DUKA_OPENCODE = previous;
    if (previousIso === undefined) delete process.env.DUKA_OPENCODE_ISOLATED;
    else process.env.DUKA_OPENCODE_ISOLATED = previousIso;
  });
  process.env.DUKA_OPENCODE = exe;
  process.env.DUKA_OPENCODE_ISOLATED = "1";
  const controller = new AbortController();
  const acpEvents = [];
  const run = (prompt, onProgress = () => {}) =>
    generate(
      { prompt, model: "local", effort: "auto" },
      onProgress,
      controller.signal,
    );
  assert.equal((await models(controller.signal))[0].id, "local");
  assert.deepEqual(
    await run("design", (m) => acpEvents.push(m)),
    {
      intent: "edit",
      operations: [{ op: "update", nodeId: "title", patch: { content: "Hi" } }],
    },
  );
  const acpParsed = acpEvents
    .filter((m) => m.startsWith("\u001e"))
    .map((m) => JSON.parse(m.slice(1)));
  assert.ok(
    acpParsed.some((e) => e.type === "stream_intent" && e.intent === "edit"),
  );
  assert.ok(
    acpParsed.some(
      (e) => e.type === "stream_op" && e.count === 1 && e.op.nodeId === "title",
    ),
  );
  await assert.rejects(run("quota"), /Kontingent erschöpft.*2 Minuten/);
  await assert.rejects(run("tool"), /blockiert/);
  const waiting = run("wait");
  setTimeout(() => controller.abort(), 100);
  await assert.rejects(waiting, /Abgebrochen/);
});

import { prepare, seal } from "../prepare-update.mjs";
import { readFileSync, existsSync } from "node:fs";
test("detached skill and engine signing works independently and rejects tampering before delivery", (t) => {
  const root = folder(t),
    seed = join(root, "seed");
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const pem = publicKey.export({ format: "pem", type: "spki" });
  for (const name of ["skill/references", "node_modules", "licenses"])
    mkdirSync(join(seed, name), { recursive: true });
  for (const name of [
    "skill/SKILL.md",
    "skill/references/design.md",
    "duka.mjs",
    process.platform === "win32" ? "node.exe" : "node",
    "release-public.pem",
  ])
    writeFileSync(join(seed, name), pem);
  for (const kind of ["skill", "engine"]) {
    const dir = prepare(kind, 7, join(root, "updates"), seed);
    assert.throws(
      () => prepare(kind, 7, join(root, "updates"), seed),
      /exists/,
    );
    const bytes = readFileSync(join(dir, "manifest.json"));
    const { digest } = JSON.parse(bytes);
    const payload = join(dir, digest);
    assert.equal(
      existsSync(join(payload, kind === "skill" ? "duka.mjs" : "skill")),
      false,
    );
    const sig = sign(null, bytes, privateKey);
    assert.throws(() => seal(dir, Buffer.alloc(64), pem), /signature/);
    const file = join(payload, kind === "skill" ? "SKILL.md" : "duka.mjs");
    writeFileSync(file, "changed");
    assert.throws(() => seal(dir, sig, pem), /package/);
    writeFileSync(file, pem);
    seal(dir, sig, pem);
    assert.throws(() => seal(dir, sig, pem), /EEXIST/);
    renameSync(dir, join(root, "updates", kind));
    assert.equal(
      signedRelease(seed, root, kind, () => {}).path,
      join(root, "updates", kind, digest),
    );
  }
});

test("Claude Code supports local subscription mode and isolated API-key mode", async (t) => {
  const { models: claudeModels, generate: claudeGenerate } = await import(
    "../src-tauri/host/claude.mjs"
  );
  const dir = folder(t);
  const marker = join(dir, "logged-in");
  const script = join(dir, "claude.cjs");
  const code = `const fs = require("node:fs");
const args = process.argv.slice(2);
if (args.includes("--help")) {
  console.log("--bare --safe-mode --setting-sources --disable-slash-commands --tools --no-session-persistence --strict-mcp-config --effort --input-format --include-partial-messages");
  process.exit(0);
}
if (args[0] === "auth" && args[1] === "status") {
  if (fs.existsSync(${JSON.stringify(marker)})) {
    console.log(JSON.stringify({ loggedIn: true, authMethod: "claudeai" }));
    process.exit(0);
  }
  console.log(JSON.stringify({ loggedIn: false, authMethod: "none" }));
  process.exit(1);
}
const toolsIdx = args.indexOf("--tools");
if (toolsIdx < 0 || args[toolsIdx + 1] !== "") {
  console.log(JSON.stringify({ type: "system", subtype: "init", tools: ["bad"], mcp_servers: [] }));
  process.exit(0);
}
if (process.env.OPENAI_API_KEY || process.env.GEMINI_API_KEY || process.env.OPENCODE_API_KEY) {
  console.log(JSON.stringify({ type: "system", subtype: "init", tools: ["leaked-key"], mcp_servers: [] }));
  process.exit(0);
}
const isApi = Boolean(process.env.ANTHROPIC_API_KEY);
if (isApi && !args.includes("--bare")) process.exit(2);
if (!isApi && (args.includes("--bare") || !args.includes("--safe-mode") || !args.includes("--disable-slash-commands"))) process.exit(3);
let waiting = false;
const lines = require("node:readline").createInterface({ input: process.stdin });
lines.on("close", () => { if (!waiting) process.exit(0); });
lines.once("line", (line) => {
  const text = JSON.parse(line).message.content[0].text;
  if (text === "wait") {
    waiting = true;
    setInterval(() => {}, 1000);
    return;
  }
  if (text === "tool") {
    console.log(JSON.stringify({ type: "control_request" }));
    process.exit(0);
  }
  console.log(JSON.stringify({ type: "system", subtype: "init", tools: [], mcp_servers: [] }));
  console.log(JSON.stringify({ event: { delta: { type: "text_delta", text: '{"intent":"edit","operations":[{"op":"update","nodeId":"title","patch":{"content":"Neu"}}]}' } } }));
  console.log(JSON.stringify({ type: "result", subtype: "success", is_error: false, result: JSON.stringify({ intent: "edit", operations: [], mode: isApi ? "api" : "subscription" }) }));
  process.exit(0);
});`;
  const exe =
    process.platform === "win32"
      ? (() => {
          writeFileSync(script, code);
          const cmd = join(dir, "claude.cmd");
          writeFileSync(
            cmd,
            `@echo off\r\n"${process.execPath}" "${script}" %*\r\n`,
          );
          return cmd;
        })()
      : (() => {
          writeFileSync(script, "#!/usr/bin/env node\n" + code, {
            mode: 0o700,
          });
          return script;
        })();
  const saved = {
    ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
    DUKA_CLAUDE: process.env.DUKA_CLAUDE,
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    OPENCODE_API_KEY: process.env.OPENCODE_API_KEY,
  };
  t.after(() => {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });
  delete process.env.ANTHROPIC_API_KEY;
  process.env.DUKA_CLAUDE = exe;
  process.env.OPENAI_API_KEY = "leak";
  process.env.GEMINI_API_KEY = "leak";
  process.env.OPENCODE_API_KEY = "leak";
  assert.throws(() => claudeModels(), /claude auth login/);

  writeFileSync(marker, "1");
  assert.equal(claudeModels()[0].id, "sonnet");
  const controller = new AbortController();
  const claudeEvents = [];
  const subResult = await claudeGenerate(
    { model: "sonnet", effort: "medium", prompt: "design" },
    (m) => claudeEvents.push(m),
    controller.signal,
  );
  assert.equal(subResult.mode, "subscription");
  const claudeParsed = claudeEvents
    .filter((m) => m.startsWith("\u001e"))
    .map((m) => JSON.parse(m.slice(1)));
  assert.ok(
    claudeParsed.some((e) => e.type === "stream_intent" && e.intent === "edit"),
  );
  assert.ok(
    claudeParsed.some(
      (e) => e.type === "stream_op" && e.count === 1 && e.op.nodeId === "title",
    ),
  );
  await assert.rejects(
    claudeGenerate(
      { model: "sonnet", effort: "medium", prompt: "tool" },
      () => {},
      controller.signal,
    ),
    /blockiert/,
  );
  const waiting = claudeGenerate(
    { model: "sonnet", effort: "medium", prompt: "wait" },
    () => {},
    controller.signal,
  );
  setTimeout(() => controller.abort(), 150);
  await assert.rejects(waiting, /Abgebrochen/);

  process.env.ANTHROPIC_API_KEY = "duka-local-test";
  const apiResult = await claudeGenerate(
    { model: "sonnet", effort: "medium", prompt: "design" },
    () => {},
    AbortSignal.timeout(15000),
  );
  assert.equal(apiResult.mode, "api");

  process.env.DUKA_CLAUDE = process.execPath;
  assert.throws(() => claudeModels(), /isolierten Modus/);
});

test("cli helper resolves npm-installed Windows codex.cmd directly to native codex.exe", { skip: process.platform !== "win32" }, async (t) => {
  const { resolveCodexBinary } = await import("../src-tauri/host/cli.mjs");
  const dir = folder(t);
  const arch = process.arch === "arm64" ? "arm64" : "x64";
  const triple = (arch === "arm64" ? "aarch64" : "x86_64") + "-pc-windows-msvc";
  const pkg = "codex-win32-" + arch;
  writeFileSync(join(dir, "codex.cmd"), "@ECHO off\r\n");
  const exe = join(
    dir,
    "node_modules",
    "@openai",
    "codex",
    "node_modules",
    "@openai",
    pkg,
    "vendor",
    triple,
    "bin",
    "codex.exe",
  );
  mkdirSync(dirname(exe), { recursive: true });
  writeFileSync(exe, "binary");
  const prevPath = process.env.PATH;
  const prevCodex = process.env.DUKA_CODEX;
  t.after(() => {
    process.env.PATH = prevPath;
    if (prevCodex === undefined) delete process.env.DUKA_CODEX;
    else process.env.DUKA_CODEX = prevCodex;
  });
  delete process.env.DUKA_CODEX;
  process.env.PATH = dir;
  assert.deepEqual(resolveCodexBinary(), { command: exe, prefix: [] });
});

test("managed CLI launcher runs under directories with spaces, umlauts and en-dashes", (t) => {
  const root = mkdtempSync(join(tmpdir(), "Duka Café – launcher "));
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  const shared = join(root, "shared"),
    engine = join(shared, "releases", "a".repeat(64));
  mkdirSync(engine, { recursive: true });
  const win = process.platform === "win32";
  const runtime = join(engine, win ? "node.exe" : "node");
  writeFileSync(runtime, readFileSync(process.execPath), { mode: 0o700 });
  writeFileSync(
    join(engine, "duka.mjs"),
    "console.log(JSON.stringify({ ok: true, args: process.argv.slice(2) }));\n",
  );
  launcher(shared, engine);
  const bin = join(shared, "bin");
  const content = readFileSync(join(bin, win ? "duka.cmd" : "duka"), "utf8");
  assert.ok(content.includes("a".repeat(64)));
  const out = win
    ? execFileSync(
        join(process.env.SystemRoot, "System32", "cmd.exe"),
        ["/d", "/c", "duka.cmd", "ping"],
        {
          cwd: root,
          env: { SystemRoot: process.env.SystemRoot, PATH: bin },
          encoding: "utf8",
          windowsHide: true,
        },
      )
    : execFileSync(join(bin, "duka"), ["ping"], {
        cwd: root,
        env: { PATH: "" },
        encoding: "utf8",
      });
  assert.deepEqual(JSON.parse(out), { ok: true, args: ["ping"] });
});
