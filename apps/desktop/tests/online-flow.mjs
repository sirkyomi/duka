// Explicit, bounded provider acceptance. Defaults to local responses.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { writeFileSync, mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { dispatch } from "../src-tauri/host/workspace.mjs";
import * as opencode from "../src-tauri/host/opencode.mjs";
const args = process.argv.slice(2);
const dry = args[0] === "--public-dry-run";
const synthetic = dry || args[0] === "--public-test";
const live = synthetic || args[0] === "--online";
const provider = live ? args[1] : "Codex";
if (
  args.length &&
  (!live ||
    args.length !== 4 ||
    (synthetic && provider !== "OpenCode") ||
    !["Codex", "OpenCode", "Claude Code", "Google"].includes(provider) ||
    !args[2] ||
    !args[3])
)
  throw Error(
    "Expected --online <Codex|OpenCode|Claude Code|Google> <model> <effort>",
  );
const seed = resolve("src-tauri/seed");
process.env.DUKA_SKILL_DIR = join(seed, "skill");
delete process.env.DUKA_ENGINE_DIR;
const root = mkdtempSync(join(tmpdir(), "duka-acceptance-"));
try {
  const shared = join(root, "shared"),
    folder = join(root, "test");
  mkdirSync(folder);
  // Public model smoke tests use a synthetic contract only. Never send local skills.
  let instructions;
  if (synthetic) {
    if (!/^opencode\/[a-z0-9.-]+-free$/.test(args[2]))
      throw Error("Expected an explicitly free OpenCode test model");
    delete process.env.OPENCODE_API_KEY;
    process.env.DUKA_OPENCODE_ISOLATED = "1";
    const skill = join(root, "test-skill");
    mkdirSync(join(skill, "references"), { recursive: true });
    instructions = `For this synthetic login screen use flat absolute positions. Insert operations have this format: {"op":"insert","parentId":"root_main","node":{"id":"screen","type":"frame","name":"Login","width":390,"height":780,"fills":[{"type":"solid","color":"#FAFAFA"}]}}. Add each child via a separate insert with parentId screen. Use type rect or text, unique id, name, x,y,width,height, solid fills. Text uses content, fontSize and fontFamily IBM Plex Sans. Never supply children. For a follow-up label change use intent edit with just {"op":"update","nodeId":"caption","patch":{"content":"Weiter"}}.`;
    writeFileSync(join(skill, "SKILL.md"), instructions);
    process.env.DUKA_SKILL_DIR = skill;
  }
  const controller = new AbortController();
  const signal = controller.signal;
  const fixture = {
    generate: async ({ images, prompt }) => {
      assert.match(prompt, /Duka desktop design turn/);
      if (images.length) {
        assert.match(images[0], /^data:image\/png;base64,/);
        return {
          intent: "edit",
          operations: [
            { op: "update", nodeId: "caption", patch: { content: "Weiter" } },
          ],
        };
      }
      return {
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
              name: "Button",
              id: "caption",
              content: "Anmelden",
              width: 160,
              height: 48,
              x: 32,
              y: 180,
              fontSize: 18,
              fills: [{ type: "solid", color: "#222222" }],
            },
          },
        ],
      };
    },
  };
  // Verify the exact skill at the transport boundary. An installation fallback
  // or extra local reference must never silently become part of a public test.
  const publicAgent = {
    models: dry
      ? async () => [{ id: args[2], efforts: ["auto"] }]
      : opencode.models,
    generate(input, progress, signal) {
      const firstLine = input.prompt.indexOf("\n");
      const contract = input.prompt.indexOf("\nDesktop response contract:");
      if (
        firstLine < 0 ||
        contract <= firstLine ||
        input.prompt.slice(firstLine + 1, contract) !== instructions ||
        input.model !== args[2] ||
        input.effort !== "auto" ||
        input.images.length !== turns - 1 ||
        process.env.OPENCODE_API_KEY ||
        input.prompt.includes(root)
      )
        throw Error("Public test stopped before sending unexpected data");
      return (dry ? fixture : opencode).generate(input, progress, signal);
    },
  };
  const ask = (action, data = {}) =>
    dispatch(
      { folder, shared, action, data: { provider, ...data } },
      seed,
      () => {},
      signal,
      synthetic ? publicAgent : live ? undefined : fixture,
    );
  const read = (id, version) =>
    JSON.parse(
      execFileSync(process.execPath, [join(seed, "duka.mjs"), "read", "-"], {
        cwd: folder,
        input: JSON.stringify({ id, version }),
        timeout: 30000,
      }),
    ).source;
  if (live) {
    const models = await ask("models");
    assert.ok(
      models.some((m) => m.id === args[2] && m.efforts.includes(args[3])),
      "Model or effort unavailable",
    );
  }
  const { id } = await ask("create");
  let turns = 0;
  const send = (revision, prompt) => {
    assert.ok(++turns <= 2);
    return ask("generate", {
      id,
      revision,
      prompt,
      model: args[2],
      effort: args[3],
      sharePreview: true,
      includeHistory: false,
    });
  };
  const first = await send(
    0,
    "Erstelle einen schlichten mobilen Login-Screen mit E-Mail, Passwort und einem Button. Der Buttontext muss ein eigener Textknoten mit ID caption und dem Inhalt Anmelden sein. Keine Bilder.",
  );
  assert.equal(first.id, id);
  assert.equal(first.preview?.version, 1);
  const original = read(id, 1);
  assert.ok(
    original.nodes.caption?.content === "Anmelden",
    "Initial label missing",
  );
  const second = await send(
    1,
    "Ändere ausschließlich den Inhalt des Textknotens caption von Anmelden zu Weiter. Kein anderes Element oder Attribut ändern.",
  );
  assert.equal(second.id, id);
  assert.equal(second.preview?.version, 2);
  assert.ok(first.preview.png !== second.preview.png, "No visible change");
  const expected = structuredClone(original);
  expected.nodes.caption.content = "Weiter";
  const final = read(id, 2);
  assert.ok(
    JSON.stringify(final.nodes) === JSON.stringify(expected.nodes),
    "Unexpected node changes",
  );
  const old = await ask("versionPreview", { id, version: 1, revision: 2 });
  assert.ok(old.png === first.preview.png, "Old preview changed");
  const next = await ask("open");
  assert.ok(
    next.preview.png === second.preview.png && next.id === id,
    "Reopen mismatch",
  );
  assert.equal(next.history.length, 2);
  assert.equal(next.screens.length, 1);
  assert.equal(next.screens[0].approved, null);
  console.log(
    dry
      ? "Offline public rehearsal"
      : live
        ? provider +
          (synthetic ? " online (synthetic instructions)" : " online")
        : "Offline fixture",
    "OK: two turns, isolated text edit, original preserved, reopened",
  );
} finally {
  rmSync(root, { recursive: true, force: true, maxRetries: 5 });
}
