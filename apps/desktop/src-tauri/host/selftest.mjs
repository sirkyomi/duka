// Exercise the packaged bridge with disposable local data and no provider credentials.
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { once } from "node:events";
const home = mkdtempSync(join(tmpdir(), "duka-package-"));
const folder = join(home, "Test – Café"),
  shared = join(home, "shared");
const env = {
  HOME: home,
  USERPROFILE: home,
  PATH: "",
  TEMP: home,
  TMP: home,
  TMPDIR: home,
};
if (process.env.SystemRoot) env.SystemRoot = process.env.SystemRoot;
const exportPath = join(home, "handoff.png");
async function request(action, data = {}, destination = folder) {
  const child = spawn(process.execPath, [resolve("host/main.mjs")], {
    env,
    stdio: ["pipe", "pipe", "inherit"],
    windowsHide: true,
    timeout: 60000,
  });
  const closed = once(child, "close");
  const lines = await import("node:readline");
  const stream = lines.createInterface({ input: child.stdout });
  child.stdin.on("error", () => {});
  child.stdin.write(
    JSON.stringify({
      action,
      data,
      shared,
      folder: destination,
      source: folder,
      exportPath,
    }) + "\n",
  );
  let reply;
  try {
    for await (const line of stream) {
      const msg = JSON.parse(line);
      if ("error" in msg || "result" in msg) {
        reply = msg;
        break;
      }
    }
  } finally {
    child.stdin.end();
  }
  const [code] = await closed;
  assert.equal(code, 0);
  assert.ok(reply, "No response from host");
  if (reply.error) throw Error(reply.error);
  return reply.result;
}
try {
  mkdirSync(folder);
  const initial = await request("create");
  const id = initial.id;
  assert.equal(initial.revision, 0);
  assert.ok(
    existsSync(
      join(shared, "bin", process.platform === "win32" ? "duka.cmd" : "duka"),
    ),
  );
  const release = join(
    shared,
    "releases",
    readFileSync("seed/revision", "utf8").trim(),
  );
  assert.match(
    readFileSync(join(release, "skill", "SKILL.md"), "utf8"),
    /name: duka/,
  );
  const engine = (command, data) =>
    JSON.parse(
      execFileSync(
        join(release, process.platform === "win32" ? "node.exe" : "node"),
        [join(release, "duka.mjs"), command, "-"],
        {
          env,
          cwd: folder,
          input: JSON.stringify(data),
          timeout: 30000,
          windowsHide: true,
        },
      ),
    );
  assert.equal(engine("capabilities", {}).protocol, 1);
  engine("edit", {
    id,
    base: 0,
    operations: [
      {
        op: "insert",
        parentId: "root_main",
        node: {
          type: "frame",
          id: "card",
          name: "Café",
          width: 240,
          height: 160,
          fills: [{ type: "solid", color: "#00aa88" }],
        },
      },
      {
        op: "insert",
        parentId: "card",
        node: {
          type: "text",
          id: "heading",
          name: "Title",
          content: "Café",
          fontFamily: "IBM Plex Sans",
          fontSize: 18,
          width: 150,
          height: 48,
          x: 12,
          y: 12,
          fills: [{ type: "solid", color: "#ffffff" }],
        },
      },
    ],
  });
  const first = await request("refresh", { id });
  assert.equal(first.preview.version, 1);
  const edit = {
    id,
    revision: 1,
    version: 1,
    nodeId: "heading",
    changes: { color: "#bb3344", content: "Frühstück", x: 24, rotation: 3 },
  };
  const next = await request("changeStyle", edit);
  assert.notEqual(next.preview.png, first.preview.png);
  await assert.rejects(request("changeStyle", edit), /aktuell/);
  const undo = await request("undo", { id, version: 2, revision: 2 });
  assert.equal(undo.preview.png, first.preview.png);
  const redo = await request("redo", { id, version: 3, revision: 3 });
  assert.equal(redo.preview.png, next.preview.png);
  const reopened = await request("open");
  assert.equal(reopened.revision, 4);
  const title = reopened.preview.boxes.find((b) => b.id === "heading").style;
  assert.equal(title.content, "Frühstück");
  assert.equal(title.geometry.x, 24);
  assert.equal(title.rotation, 3);
  assert.equal(reopened.screens[0].approved, null);
  const output = { id, revision: 4, version: 4, format: "png" };
  await request("export", output);
  await assert.rejects(request("export", output), /existiert bereits/);
  assert.equal(readFileSync(exportPath, "base64"), next.preview.png);
  assert.equal(reopened.history.length, 0);
  const dest = join(home, "Gerettet");
  mkdirSync(dest);
  mkdirSync(join(folder, ".duka", ".pending-interrupted"));
  const { fingerprint } = await request("recoveryList");
  const rescued = await request(
    "recover",
    { id, version: 1, fingerprint },
    dest,
  );
  assert.equal(rescued.preview.png, first.preview.png);
  assert.equal(rescued.screens[0].approved, null);
  assert.equal((await request("open", {}, dest)).revision, 1);
  assert.ok(existsSync(join(folder, ".duka", ".pending-interrupted")));
  console.log(
    "Duka package OK: offline startup, skill, CLI, external edit, refresh, conflict, undo, redo, reopen, PNG, overwrite protection and recovery.",
  );
} finally {
  rmSync(home, { recursive: true, force: true, maxRetries: 5 });
}
