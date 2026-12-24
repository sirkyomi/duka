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
import { join } from "node:path";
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
test(
  "isolated ACP accepts streamed JSON, refuses tool access and honors cancellation",
  { skip: process.platform === "win32" },
  async (t) => {
    const exe = join(folder(t), "acp");
    const previous = process.env.DUKA_OPENCODE;
    t.after(() => {
      if (previous === undefined) delete process.env.DUKA_OPENCODE;
      else process.env.DUKA_OPENCODE = previous;
    });
    process.env.DUKA_OPENCODE = exe;
    writeFileSync(
      exe,
      `#!/usr/bin/env node
 const lines=require("node:readline").createInterface({input:process.stdin});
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
 for(const text of ['{"operations":','[]}'])send({method:"session/update",params:{sessionId:"session",update:{sessionUpdate:"agent_message_chunk",content:{type:"text",text}}}});
 send({id,result:{stopReason:"end_turn"}});
 });`,
      { mode: 0o700 },
    );
    const controller = new AbortController();
    const run = (prompt) =>
      generate(
        { prompt, model: "local", effort: "auto" },
        () => {},
        controller.signal,
      );
    assert.equal((await models(controller.signal))[0].id, "local");
    assert.deepEqual(await run("design"), { operations: [] });
    await assert.rejects(run("quota"), /Kontingent erschöpft.*2 Minuten/);
    await assert.rejects(run("tool"), /blockiert/);
    const waiting = run("wait");
    setTimeout(() => controller.abort(), 100);
    await assert.rejects(waiting, /Abgebrochen/);
  },
);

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

test("Claude refuses missing API credentials and unsupported CLI versions", async (t) => {
  const { models } = await import("../src-tauri/host/claude.mjs");
  const original = process.env.ANTHROPIC_API_KEY,
    path = process.env.DUKA_CLAUDE;
  t.after(() => {
    for (const [k, v] of [
      ["ANTHROPIC_API_KEY", original],
      ["DUKA_CLAUDE", path],
    ])
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
  });
  delete process.env.ANTHROPIC_API_KEY;
  assert.throws(() => models(), /ANTHROPIC_API_KEY/);
  process.env.ANTHROPIC_API_KEY = "duka-local-test";
  process.env.DUKA_CLAUDE = process.execPath;
  assert.throws(() => models(), /isolierten Modus/);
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
