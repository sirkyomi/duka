import test from "node:test";
import assert from "node:assert/strict";
import {
  readFileSync,
  writeFileSync,
  unlinkSync,
  mkdtempSync,
  mkdirSync,
  rmSync,
  existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { execFileSync } from "node:child_process";
import { checkedEdit, dispatch } from "../src-tauri/host/workspace.mjs";
const seed = resolve("src-tauri/seed");
const sample = JSON.parse(readFileSync("../../engine/tests/dashboard.json"));
test("only design operations can reach the project", () => {
  assert.throws(() =>
    checkedEdit({ operations: [{ op: "approve" }] }, "screen", 0),
  );
  assert.throws(() =>
    checkedEdit(
      { operations: [{ op: "insert", embedFile: "../secret" }] },
      "screen",
      0,
    ),
  );
  assert.deepEqual(
    checkedEdit({ ...sample, base: 23, id: "other" }, "start", 0),
    { id: "start", base: 0, operations: sample.operations },
  );
});
test("isolated runtime creates, edits, refreshes and refuses stale writes", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "duka desktop test "));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const folder = join(root, "Project");
  mkdirSync(folder);
  const shared = join(root, "shared");
  const controller = new AbortController();
  const ask = (action, data = {}, generate, onProgress = () => {}) =>
    dispatch(
      { action, data, shared, folder },
      seed,
      onProgress,
      controller.signal,
      { generate },
    );
  await assert.rejects(ask("open"));
  assert.equal(existsSync(join(folder, ".duka")), false);
  const project = await ask("create");
  assert.equal(project.preview, null);
  const lock = join(folder, ".duka", ".lock");
  writeFileSync(lock, "active");
  await assert.rejects(ask("open"), /Projekt gesperrt/);
  assert.equal(readFileSync(lock, "utf8"), "active");
  unlinkSync(lock);
  const pending = join(folder, ".duka", ".pending-test");
  mkdirSync(pending);
  await assert.rejects(ask("open"), /Speichern unterbrochen/);
  assert.ok(existsSync(pending));
  rmSync(pending, { recursive: true });
  await assert.rejects(ask("create"));
  const data = { id: project.id, revision: 0, prompt: "Startseite" };
  const firstEvents = [];
  const first = await ask(
    "generate",
    data,
    async ({ prompt }) => {
      assert.match(prompt, /root_main/);
      assert.ok(!prompt.includes(folder));
      return sample;
    },
    (msg) => firstEvents.push(msg),
  );
  const firstParsed = firstEvents
    .filter((m) => m.startsWith("\u001e"))
    .map((m) => JSON.parse(m.slice(1)));
  assert.ok(
    firstParsed.some(
      (e) => e.type === "stream_init" && e.round === 1 && e.document === null,
    ),
  );
  assert.equal(first.history[0].prompt, data.prompt);
  assert.equal(first.preview.version, 1);
  assert.equal(first.preview.width, 900);
  assert.equal(
    first.preview.boxes.find((b) => b.id === "title").style.font.size,
    46,
  );
  assert.match(first.preview.png, /^iVBOR/);
  assert.ok(first.preview.svg && typeof first.preview.svg === "string");
  assert.match(
    Buffer.from(first.preview.svg, "base64").toString("utf8"),
    /<svg\b[^>]*viewBox=/,
  );
  await assert.rejects(
    ask("generate", data, () => assert.fail()),
    /aktuell/,
  );
  const secondEvents = [];
  let secondTurnCall = 0;
  const second = await ask(
    "generate",
    { ...data, revision: 1, includeHistory: true, maxRounds: 2 },
    async ({ prompt }) => {
      secondTurnCall++;
      if (secondTurnCall === 1) {
        assert.ok(prompt.includes("Your projects"));
        assert.deepEqual(JSON.parse(prompt.split("\n").at(-1)).previousTurns, [
          { request: data.prompt, summary: first.history[0].note },
        ]);
        return {
          intent: "edit",
          operations: [
            {
              op: "update",
              nodeId: "title",
              patch: { content: "Andere Projekte" },
            },
          ],
        };
      }
      return { done: true, note: "Sieht sauber aus.", operations: [] };
    },
    (msg) => secondEvents.push(msg),
  );
  const secondParsed = secondEvents
    .filter((m) => m.startsWith("\u001e"))
    .map((m) => JSON.parse(m.slice(1)));
  assert.ok(
    secondParsed.some(
      (e) => e.type === "stream_init" && e.round === 1 && e.document !== null,
    ),
  );
  assert.ok(
    secondParsed.some(
      (e) =>
        e.type === "round_commit" &&
        e.round === 1 &&
        typeof e.png === "string" &&
        e.png.length > 0,
    ),
  );
  assert.ok(
    secondParsed.some(
      (e) => e.type === "stream_init" && e.round === 2 && e.document !== null,
    ),
  );
  assert.equal(second.preview.version, 2);
  assert.notEqual(first.preview.png, second.preview.png);
  const older = { id: data.id, revision: 2, version: 1 };
  assert.deepEqual(await ask("versionPreview", older), {
    version: 1,
    png: first.preview.png,
    svg: first.preview.svg,
    sha256: first.screens[0].sha256,
  });
  for (const patch of [
    { version: 0 },
    { version: 3 },
    { version: 1.5 },
    { id: "unknown" },
    { revision: 1 },
  ]) {
    await assert.rejects(
      ask("versionPreview", { ...older, ...patch }),
      /Version|geändert/,
    );
  }
  const reopened = await ask("open");
  assert.equal(reopened.revision, 2);
  assert.deepEqual(reopened.preview, second.preview);
  assert.deepEqual(
    reopened.history.map((t) => t.revision),
    [2, 1],
  );
  await assert.rejects(
    ask("generate", { ...data, revision: 2 }, async ({ prompt }) => {
      assert.equal(
        JSON.parse(prompt.split("\n").at(-1)).previousTurns,
        undefined,
      );
      execFileSync(process.execPath, [join(seed, "duka.mjs"), "edit", "-"], {
        cwd: folder,
        input: JSON.stringify({ id: data.id, base: 2, operations: [] }),
      });
      return { ...sample, intent: "edit" };
    }),
    /geändert/,
  );
  assert.equal((await ask("refresh")).revision, 3);
  await assert.rejects(
    ask("generate", { ...data, revision: 3 }, async () => {
      controller.abort();
      return sample;
    }),
    { name: "AbortError" },
  );
  assert.equal((await ask("refresh")).revision, 3);
  assert.deepEqual((await ask("open")).history, reopened.history);
  await ask("clearHistory");
  const cleared = await ask("open");
  assert.deepEqual(cleared.history, []);
  assert.equal(cleared.revision, 3);
  const local = (action, data, exportPath) =>
    dispatch(
      { action, folder, shared, data, exportPath },
      seed,
      () => {},
      new AbortController().signal,
    );
  const restore = { id: data.id, revision: 3, version: 1 };
  await assert.rejects(
    local("restore", { ...restore, revision: 2 }),
    /geändert/,
  );
  await assert.rejects(local("restore", { ...restore, version: 3 }), /aktuell/);
  const restored = await local("restore", restore);
  assert.equal(restored.revision, 4);
  assert.equal(restored.preview.version, 4);
  assert.equal(restored.preview.png, first.preview.png);
  assert.equal(
    (await local("versionPreview", { ...restore, revision: 4, version: 2 }))
      .png,
    second.preview.png,
  );
  assert.deepEqual(restored.history, []);
  for (const format of ["png", "svg", "html", "jsx"]) {
    const path = join(root, "screen." + format);
    const input = { ...restore, version: 4, revision: 4, format };
    assert.equal(await local("export", input, path), "screen." + format);
    if (format === "png")
      assert.equal(readFileSync(path, "base64"), first.preview.png);
    else
      assert.match(
        readFileSync(path, "utf8"),
        { svg: /<svg/, html: /</, jsx: /export function/ }[format],
      );
    await assert.rejects(local("export", input, path), /existiert/);
  }
  await assert.rejects(
    local("export", {
      ...restore,
      revision: 4,
      format: "png",
      exportPath: join(root, "bad.png"),
    }),
    /Endung/,
  );
  assert.equal((await local("open", {})).revision, 4);
  const review = {
    id: data.id,
    version: 2,
    revision: 4,
    sha256: second.screens[0].sha256,
    confirmed: true,
  };
  for (const patch of [
    { confirmed: false },
    { sha256: first.screens[0].sha256 },
    { revision: 3 },
  ])
    await assert.rejects(
      local("approve", { ...review, ...patch }),
      /bestätigen|geändert/,
    );
  const approved = await local("approve", review);
  assert.equal(approved.screens[0].approved, 2);
  assert.equal(approved.preview.version, 4);
  const exportApproved = {
    ...review,
    approved: true,
    revision: 5,
    format: "png",
  };
  await assert.rejects(
    local("export", { ...exportApproved, version: 4 }, join(root, "wrong.png")),
    /Freigabe/,
  );
  const file = join(root, "approved.png");
  await local("export", exportApproved, file);
  assert.equal(readFileSync(file, "base64"), second.preview.png);
  await local(
    "export",
    { ...exportApproved, format: "svg" },
    join(root, "approved.svg"),
  );
  assert.match(readFileSync(join(root, "approved.svg"), "utf8"), /<svg/);
  assert.equal((await local("open", {})).screens[0].approved, 2);
});
test("new screen uses a read-only reference, isolates history and preserves the original", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "duka screens "));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const folder = join(root, "project");
  mkdirSync(folder);
  const ask = (action, data = {}, generate) =>
    dispatch(
      { folder, shared: join(root, "shared"), action, data },
      seed,
      () => {},
      new AbortController().signal,
      { generate },
    );
  const { id } = await ask("create");
  const data = { id, prompt: "Startseite", revision: 0 };
  const first = await ask("generate", data, async () => sample);
  const next = {
    ...data,
    newScreen: true,
    includeHistory: true,
    revision: 1,
    prompt: "Details",
  };
  await assert.rejects(
    ask("generate", next, async () => ({ operations: [] })),
    /Designoperationen/,
  );
  assert.equal((await ask("open")).screens.length, 1);
  const second = await ask("generate", next, async ({ prompt }) => {
    const context = JSON.parse(prompt.split("\n").at(-1));
    assert.equal(context.source, null);
    assert.equal(context.previousTurns, undefined);
    assert.equal(context.referenceScreen.id, id);
    assert.ok(context.referenceScreen.source);
    const result = structuredClone(sample);
    result.operations[0].node.name = "Details";
    result.id = id;
    return result;
  });
  assert.equal(second.id, "screen-2");
  assert.equal(second.history[0].screen, second.id);
  assert.equal(second.screens.length, 2);
  assert.equal(second.preview.version, 1);
  assert.deepEqual((await ask("refresh", { id })).preview, first.preview);
  await assert.rejects(
    ask("generate", next, () => assert.fail()),
    /aktuell/,
  );
  const third = await ask(
    "generate",
    {
      ...data,
      revision: 2,
      prompt: "Ich will noch ein Design für die Einstellungen",
    },
    async ({ prompt }) => {
      assert.equal(
        JSON.parse(prompt.split("\n").at(-1)).requestedIntent,
        "auto",
      );
      return { ...sample, intent: "new", id };
    },
  );
  assert.equal(third.id, "screen-3");
  assert.equal(third.screens.length, 3);
  const unclear = { ...data, revision: 3, prompt: "Mach noch was anderes" };
  for (const intent of ["ask", undefined, "unknown"]) {
    assert.deepEqual(
      await ask("generate", unclear, async () => ({ ...sample, intent })),
      { clarify: true },
    );
  }
  await assert.rejects(
    ask("generate", { ...unclear, intent: "variant" }, async () => ({
      ...sample,
      intent: "edit",
    })),
    /Ziel/,
  );
  const unchanged = await ask("open");
  assert.equal(unchanged.id, third.id);
  assert.equal(unchanged.revision, 3);
  assert.deepEqual(unchanged.history, third.history);
  const variant = await ask(
    "generate",
    { ...unclear, prompt: "Erstelle eine alternative Startseite" },
    async () => ({ ...sample, intent: "variant", id }),
  );
  assert.equal(variant.id, "variant-2");
  assert.equal(variant.preview.version, 1);
  assert.deepEqual((await ask("refresh", { id })).preview, first.preview);
  const chosen = await ask(
    "generate",
    { ...unclear, revision: 4, intent: "new" },
    async ({ prompt }) => {
      assert.equal(
        JSON.parse(prompt.split("\n").at(-1)).requestedIntent,
        "new",
      );
      return { ...sample, intent: "new" };
    },
  );
  assert.equal(chosen.id, "screen-4");
  await ask("refresh", { id: second.id });
  const resumed = await ask("open");
  assert.equal(resumed.id, second.id);
  assert.equal(resumed.revision, chosen.revision);
  assert.deepEqual(resumed.history, chosen.history);
});
test("inspector saves one revision, preserving previous values and rejecting stale or locked changes", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "duka-style-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const folder = join(root, "Project");
  mkdirSync(folder);
  const ask = (action, data = {}) =>
    dispatch(
      { action, folder, shared: join(root, "shared"), data },
      seed,
      () => {},
      new AbortController().signal,
      { generate: async () => sample },
    );
  const { id } = await ask("create");
  const first = await ask("generate", { id, revision: 0, prompt: "Start" });
  const change = (changes, override = {}) =>
    ask("changeStyle", {
      id,
      version: 1,
      revision: first.revision,
      nodeId: "title",
      changes,
      ...override,
    });
  for (const changes of [
    { opacity: 3 },
    { content: "   " },
    { content: "a".repeat(8193) },
    { rotation: Infinity },
    { width: 0 },
    { height: 4097 },
    { fontSize: 46 },
    { color: "url(x)" },
    { cornerRadius: 4 },
  ])
    await assert.rejects(change(changes));
  const next = await change({
    content: "Neuigkeiten",
    x: 32,
    y: 80,
    width: 500,
    height: 90,
    rotation: 8,
    opacity: 0.75,
    fontSize: 38,
    color: "#cc2233",
    letterSpacing: 1,
    lineHeight: 1.2,
  });
  assert.equal(next.preview.version, 2);
  assert.notEqual(next.preview.png, first.preview.png);
  const style = next.preview.boxes.find((b) => b.id === "title").style;
  assert.equal(style.content, "Neuigkeiten");
  assert.deepEqual(style.geometry, {
    x: 32,
    y: 80,
    width: 500,
    height: 90,
    rotation: 8,
  });
  assert.equal(style.opacity, 0.75);
  assert.equal(style.font.size, 38);
  assert.equal(style.fills[0].colors[0].value, "#cc2233");
  assert.deepEqual(next.history, first.history);
  await assert.rejects(change({ opacity: 0.6 }), /aktuell/);
  assert.equal(
    (await ask("versionPreview", { id, version: 1, revision: next.revision }))
      .png,
    first.preview.png,
  );
  const locked = await dispatch(
    {
      action: "generate",
      folder,
      shared: join(root, "shared"),
      data: { id, revision: next.revision, prompt: "Sperren" },
    },
    seed,
    () => {},
    new AbortController().signal,
    {
      generate: async () => ({
        intent: "edit",
        operations: [
          { op: "update", nodeId: "screen", patch: { locked: true } },
        ],
      }),
    },
  );
  await assert.rejects(
    change(
      { opacity: 0.3 },
      { revision: locked.revision, version: locked.preview.version },
    ),
    /schreibgeschützt/,
  );
});
test("local timeline persists after reopening and separates provider context", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "duka-timeline-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const folder = join(root, "Project");
  mkdirSync(folder);
  const ask = (action, data = {}, generate) =>
    dispatch(
      { action, folder, shared: join(root, "shared"), data },
      seed,
      () => {},
      new AbortController().signal,
      { generate },
    );
  const { id } = await ask("create");
  const first = await ask(
    "generate",
    { id, revision: 0, prompt: "Start" },
    async () => sample,
  );
  const next = await ask(
    "generate",
    {
      id,
      revision: 1,
      prompt: "Titel",
      includeHistory: true,
      provider: "OpenCode",
      sharePreview: true,
    },
    async ({ prompt, images }) => {
      assert.match(images[0], /^data:image\/png;base64,/);
      assert.equal(JSON.parse(prompt.split("\n").at(-1)).currentScreenImage, 1);
      assert.deepEqual(JSON.parse(prompt.split("\n").at(-1)).previousTurns, []);
      return {
        intent: "edit",
        operations: [
          { op: "update", nodeId: "title", patch: { content: "ABC" } },
        ],
      };
    },
  );
  assert.equal(next.screens[0].undo, true);
  await assert.rejects(ask("undo", { id, version: 2, revision: 1 }));
  const undo = await ask("undo", { id, version: 2, revision: 2 });
  assert.equal(undo.preview.png, first.preview.png);
  const opened = await ask("open");
  assert.equal(opened.screens[0].redo, true);
  const redo = await ask("redo", { id, version: 3, revision: 3 });
  const cards = await ask("thumbnails", { page: 0, revision: redo.revision });
  assert.equal(cards[0].version, redo.preview.version);
  assert.match(cards[0].png, /^iVBOR/);
  assert.equal(redo.preview.png, next.preview.png);
  assert.deepEqual(redo.history, next.history);
});

test("recovery reads locked backups, refuses unsafe targets and stale or damaged data", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "duka rescue "));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const source = join(root, "Sicherung Ä"),
    folder = join(root, "Ziel"),
    shared = join(root, "shared");
  for (const dir of [source, folder]) mkdirSync(dir);
  const ask = (action, data = {}, target = folder) =>
    dispatch(
      { action, data, shared, folder: target, source },
      seed,
      () => {},
      new AbortController().signal,
      { generate: async () => sample },
    );
  const { id } = await ask("create", {}, source);
  const original = await ask(
    "generate",
    { id, revision: 0, prompt: "Startseite" },
    source,
  );
  const meta = join(source, ".duka"),
    lock = join(meta, ".lock"),
    index = join(meta, "project.json");
  writeFileSync(lock, "active");
  const { screens, fingerprint } = await ask("recoveryList");
  assert.deepEqual(screens, [{ id, latest: 1 }]);
  const data = { id, version: 1, fingerprint };
  const nested = join(source, "nested");
  mkdirSync(nested);
  await assert.rejects(ask("recover", data, nested), /außerhalb/);
  await assert.rejects(ask("recover", data, source), /außerhalb/);
  await assert.rejects(ask("recover", { ...data, version: 2 }), /beschädigt/);
  await assert.rejects(
    ask("recover", { ...data, id: "../unsafe" }),
    /beschädigt/,
  );
  const saved = readFileSync(index);
  writeFileSync(index, Buffer.concat([saved, Buffer.from(" ")]));
  await assert.rejects(ask("recover", data), /geändert/);
  writeFileSync(index, saved);
  const path = join(meta, "history", id, "1", "design.duka");
  const bytes = readFileSync(path);
  writeFileSync(path, "{}");
  await assert.rejects(ask("recover", data), /beschädigt/);
  assert.equal(existsSync(join(folder, ".duka")), false);
  writeFileSync(path, bytes);
  const rescued = await ask("recover", data);
  assert.equal(rescued.preview.png, original.preview.png);
  assert.deepEqual(rescued.history, []);
  await assert.rejects(ask("recover", data), /leeren/);
  assert.deepEqual(readFileSync(index), saved);
  assert.equal(readFileSync(lock, "utf8"), "active");
  assert.deepEqual(readFileSync(path), bytes);
});

test("partial runtime copies are preserved and replaced alongside the old installation", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "duka install "));
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  const folder = join(root, "project"),
    shared = join(root, "shared");
  mkdirSync(folder);
  const ask = (action) =>
    dispatch(
      { action, data: {}, folder, shared },
      seed,
      () => {},
      new AbortController().signal,
    );
  await ask("create");
  const base = join(
    shared,
    "releases",
    readFileSync(join(seed, "revision"), "utf8").trim(),
  );
  const old = join(base, "duka.mjs");
  writeFileSync(old, "truncated");
  const index = join(folder, ".duka", "project.json");
  const original = readFileSync(index);
  await ask("open");
  assert.equal(readFileSync(old, "utf8"), "truncated");
  const repaired = base + "-repair-1";
  assert.deepEqual(
    readFileSync(join(repaired, "duka.mjs")),
    readFileSync(join(seed, "duka.mjs")),
  );
  await ask("open");
  assert.ok(!existsSync(base + "-repair-2"));
  assert.deepEqual(readFileSync(index), original);
  const launcher = join(
    shared,
    "bin",
    process.platform === "win32" ? "duka.cmd" : "duka",
  );
  assert.match(readFileSync(launcher, "utf8"), /-repair-1/);
});

test("multi-round visual review refines draft and stops when done", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "duka review loop "));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const folder = join(root, "Project");
  const shared = join(root, "shared");
  mkdirSync(folder);
  const controller = new AbortController();
  const ask = (action, data = {}, generate, onProgress = () => {}) =>
    dispatch(
      { action, data, shared, folder },
      seed,
      onProgress,
      controller.signal,
      { generate },
    );
  const project = await ask("create");
  let call = 0;
  const result = await ask(
    "generate",
    {
      id: project.id,
      revision: 0,
      prompt: "Dashboard entwerfen",
      maxRounds: 3,
    },
    async ({ prompt, images }) => {
      call++;
      if (call === 1) {
        return sample;
      }
      assert.equal(images.length, 1);
      assert.match(images[0], /^data:image\/png;base64,iVBOR/);
      assert.ok(prompt.includes('"audit"'));
      assert.ok(prompt.includes("Anti-Slop Gate"));
      assert.ok(prompt.includes("root_main"));
      if (call === 2) {
        return {
          done: false,
          note: "Titel angepasst",
          operations: [
            {
              op: "update",
              nodeId: "title",
              patch: { content: "Verfeinerte Projekte" },
            },
          ],
        };
      }
      return {
        done: true,
        note: "Alles sauber gerendert.",
        operations: [],
      };
    },
  );
  assert.equal(call, 3);
  assert.equal(result.preview.version, 2);
  assert.equal(result.revision, 2);
  assert.equal(result.history[0].note, "Alles sauber gerendert.");
});

test("systemStatus inspects engine, skill, CLI and providers; installSystem installs components and global skill", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "duka system setup "));
  const prevGlobalSkill = process.env.DUKA_GLOBAL_SKILL_DIR;
  const globalSkillDir = join(root, "global-skills", "duka");
  process.env.DUKA_GLOBAL_SKILL_DIR = globalSkillDir;
  t.after(() => {
    if (prevGlobalSkill === undefined) delete process.env.DUKA_GLOBAL_SKILL_DIR;
    else process.env.DUKA_GLOBAL_SKILL_DIR = prevGlobalSkill;
    rmSync(root, { recursive: true, force: true });
  });

  const shared = join(root, "shared");
  const controller = new AbortController();
  const ask = (action, data = {}) =>
    dispatch({ action, data, shared }, seed, () => {}, controller.signal);

  const before = await ask("systemStatus");
  assert.equal(before.allCoreReady, false);
  assert.equal(before.engine.installedInShared, false);
  assert.equal(before.engine.ready, true);
  assert.equal(before.skill.bundledReady, true);
  assert.ok(before.skill.referenceCount > 0);
  assert.equal(before.skill.globalInstalled, false);
  assert.equal(before.skill.globalUpToDate, false);
  assert.equal(before.cli.installed, false);
  for (const key of ["Codex", "Claude Code", "Google", "OpenCode"]) {
    assert.ok(key in before.providers);
    assert.equal(typeof before.providers[key].cliInstalled, "boolean");
    assert.equal(typeof before.providers[key].installHint, "string");
  }

  const after = await ask("installSystem", { installGlobalSkill: true });
  assert.equal(after.allCoreReady, true);
  assert.equal(after.engine.installedInShared, true);
  assert.equal(after.engine.ready, true);
  assert.equal(after.cli.installed, true);
  assert.equal(after.skill.globalInstalled, true);
  assert.equal(after.skill.globalUpToDate, true);
  assert.ok(existsSync(join(globalSkillDir, "SKILL.md")));
  assert.ok(existsSync(join(globalSkillDir, "references")));

  // Tamper with global SKILL.md and confirm outdated detection + repair.
  writeFileSync(join(globalSkillDir, "SKILL.md"), "# outdated\n", "utf8");
  const outdated = await ask("systemStatus");
  assert.equal(outdated.skill.globalInstalled, true);
  assert.equal(outdated.skill.globalUpToDate, false);

  const repaired = await ask("installSystem", { installGlobalSkill: true });
  assert.equal(repaired.skill.globalUpToDate, true);
});

test("skill version detection picks up newer global skill, avoids downgrades, and prefers newer bundled over older global", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "duka skill versions "));
  const prevGlobalSkill = process.env.DUKA_GLOBAL_SKILL_DIR;
  const prevSkillDir = process.env.DUKA_SKILL_DIR;
  const globalSkillDir = join(root, "global-skills", "duka");
  const folder = join(root, "project");
  const shared = join(root, "shared");
  mkdirSync(folder, { recursive: true });
  mkdirSync(join(globalSkillDir, "references"), { recursive: true });
  process.env.DUKA_GLOBAL_SKILL_DIR = globalSkillDir;
  delete process.env.DUKA_SKILL_DIR;
  t.after(() => {
    if (prevGlobalSkill === undefined) delete process.env.DUKA_GLOBAL_SKILL_DIR;
    else process.env.DUKA_GLOBAL_SKILL_DIR = prevGlobalSkill;
    if (prevSkillDir === undefined) delete process.env.DUKA_SKILL_DIR;
    else process.env.DUKA_SKILL_DIR = prevSkillDir;
    rmSync(root, { recursive: true, force: true });
  });

  const controller = new AbortController();
  const ask = (action, data = {}, generate) =>
    dispatch(
      { action, data, shared, folder },
      seed,
      () => {},
      controller.signal,
      { generate },
    );

  // Case A: newer global skill (9.9.9) is picked up automatically and not downgraded.
  const newerSkillMd =
    "---\nname: duka\nversion: 9.9.9\ndescription: Newer test skill.\n---\n\nDUKA_NEWER_GLOBAL_SKILL\n";
  writeFileSync(join(globalSkillDir, "SKILL.md"), newerSkillMd, "utf8");
  writeFileSync(
    join(globalSkillDir, "references", "engine.md"),
    "# engine\n",
    "utf8",
  );

  const newerStatus = await ask("systemStatus");
  assert.equal(newerStatus.skill.globalRelation, "newer");
  assert.equal(newerStatus.skill.globalUpToDate, true);
  assert.equal(newerStatus.skill.activeSource, "global");
  assert.equal(newerStatus.skill.activeVersion, "9.9.9");
  assert.equal(newerStatus.skill.globalVersion, "9.9.9");

  const created = await ask("create");
  await ask(
    "generate",
    { id: created.id, revision: 0, prompt: "Startseite" },
    async ({ prompt }) => {
      assert.ok(prompt.includes("DUKA_NEWER_GLOBAL_SKILL"));
      return sample;
    },
  );

  const afterSyncNewer = await ask("installSystem", {
    installGlobalSkill: true,
  });
  assert.equal(afterSyncNewer.skill.globalRelation, "newer");
  assert.ok(
    readFileSync(join(globalSkillDir, "SKILL.md"), "utf8").includes(
      "DUKA_NEWER_GLOBAL_SKILL",
    ),
  );

  // Case B: older global skill (0.1.0) does not shadow bundled skill and gets upgraded on sync.
  const olderSkillMd =
    "---\nname: duka\nversion: 0.1.0\ndescription: Older test skill.\n---\n\nDUKA_OLDER_GLOBAL_SKILL\n";
  writeFileSync(join(globalSkillDir, "SKILL.md"), olderSkillMd, "utf8");

  const olderStatus = await ask("systemStatus");
  assert.equal(olderStatus.skill.globalRelation, "older");
  assert.equal(olderStatus.skill.globalUpToDate, false);
  assert.notEqual(olderStatus.skill.activeSource, "global");

  await ask(
    "generate",
    { id: created.id, revision: 1, prompt: "Aktualisieren" },
    async ({ prompt }) => {
      assert.ok(!prompt.includes("DUKA_OLDER_GLOBAL_SKILL"));
      return {
        intent: "edit",
        operations: [
          {
            op: "update",
            nodeId: "title",
            patch: { content: "Aktualisierte Projekte" },
          },
        ],
      };
    },
  );

  const upgraded = await ask("installSystem", { installGlobalSkill: true });
  assert.equal(upgraded.skill.globalRelation, "current");
  assert.equal(upgraded.skill.globalUpToDate, true);
});

test("multi-variant generation isolates sandboxes, supports partial failure, applyVariant and discardVariants", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "duka variants "));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const folder = join(root, "project");
  const shared = join(root, "shared");
  mkdirSync(folder);
  const controller = new AbortController();
  const ask = (action, data = {}, generate, onProgress = () => {}) =>
    dispatch(
      { action, data, shared, folder },
      seed,
      onProgress,
      controller.signal,
      { generate },
    );

  const created = await ask("create");
  await assert.rejects(
    ask("generate", { id: created.id, revision: 0, prompt: "Test", variantCount: 0 }),
    /1 und 5/,
  );
  await assert.rejects(
    ask("generate", { id: created.id, revision: 0, prompt: "Test", variantCount: 6 }),
    /1 und 5/,
  );

  // 3 variants on an empty project must leave .duka untouched until adopted.
  const events = [];
  const gen = await ask(
    "generate",
    { id: created.id, revision: 0, prompt: "Startseite", variantCount: 3, maxRounds: 1 },
    async ({ prompt }) => {
      const match = /candidate option (\d+) of 3/.exec(prompt);
      const opt = Number(match?.[1] ?? 1);
      const ops = sample.operations.map((op) =>
        op.op === "update" || (op.op === "insert" && op.node?.id === "title")
          ? {
              ...op,
              node: op.node ? { ...op.node, content: `Variante ${opt}` } : undefined,
            }
          : op,
      );
      return {
        intent: "new",
        note: `Entwurf Option ${opt}`,
        operations: ops,
      };
    },
    (msg) => events.push(msg),
  );

  const parsed = events
    .filter((m) => typeof m === "string" && m.startsWith("\u001e"))
    .map((m) => JSON.parse(m.slice(1)));
  assert.ok(
    parsed.some(
      (e) =>
        e.type === "variant_start" && e.count === 3 && e.document === null,
    ),
  );
  assert.ok(
    parsed.filter((e) => e.type === "variant_update" && e.phase === "done")
      .length === 3,
  );
  assert.ok(gen.variantsResult);
  assert.equal(gen.variantsResult.variants.length, 3);
  assert.equal(gen.variantsResult.failedCount, 0);
  for (const v of gen.variantsResult.variants) {
    assert.match(v.png, /^iVBOR/);
    assert.ok(v.svg && typeof v.svg === "string");
  }

  // Real project must still be empty at revision 0.
  const beforeApply = await ask("open");
  assert.equal(beforeApply.revision, 0);
  assert.equal(beforeApply.screens.length, 0);

  // Adopt variant 2 only.
  const v2 = gen.variantsResult.variants.find((v) => v.index === 2);
  const applied = await ask("applyVariant", {
    id: created.id,
    revision: 0,
    batchId: gen.variantsResult.batchId,
    variantId: v2.id,
  });
  assert.equal(applied.revision, 1);
  assert.equal(applied.screens.length, 1);
  assert.equal(applied.preview.version, 1);
  assert.equal(applied.preview.png, v2.png);
  assert.equal(applied.history.length, 1);
  assert.equal(applied.history[0].note, "Entwurf Option 2");
  // Staged batch file should be removed after applying.
  assert.equal(
    existsSync(join(shared, "variants", gen.variantsResult.batchId + ".json")),
    false,
  );

  // Partial failure (2 variants, 1 fails, 1 succeeds) on existing screen.
  // Also verifies clone document in variant_start and variant_stream_op forwarding.
  const partialEvents = [];
  const partial = await ask(
    "generate",
    {
      id: applied.id,
      revision: 1,
      prompt: "Titel ändern",
      variantCount: 2,
      maxRounds: 1,
    },
    async ({ prompt }, onProgress) => {
      const match = /candidate option (\d+) of 2/.exec(prompt);
      const opt = Number(match?.[1] ?? 1);
      if (opt === 1) throw Error("Simulierter Fehler");
      const op = {
        op: "update",
        nodeId: "title",
        patch: { content: "Neue Überschrift" },
      };
      onProgress("\u001e" + JSON.stringify({ type: "stream_op", op, count: 1 }));
      return {
        intent: "edit",
        note: "Titel angepasst",
        operations: [op],
      };
    },
    (msg) => partialEvents.push(msg),
  );
  const partialParsed = partialEvents
    .filter((m) => typeof m === "string" && m.startsWith("\u001e"))
    .map((m) => JSON.parse(m.slice(1)));
  assert.ok(
    partialParsed.some(
      (e) =>
        e.type === "variant_start" &&
        e.count === 2 &&
        e.document !== null &&
        typeof e.document === "object",
    ),
  );
  assert.ok(
    partialParsed.some(
      (e) => e.type === "variant_stream_op" && e.index === 2 && e.op?.nodeId === "title",
    ),
  );
  assert.equal(partial.variantsResult.variants.length, 1);
  assert.equal(partial.variantsResult.failedCount, 1);
  const partialBatchPath = join(
    shared,
    "variants",
    partial.variantsResult.batchId + ".json",
  );
  assert.ok(existsSync(partialBatchPath));

  // Stale revision rejection in applyVariant.
  await assert.rejects(
    ask("applyVariant", {
      id: applied.id,
      revision: 0,
      batchId: partial.variantsResult.batchId,
      variantId: partial.variantsResult.variants[0].id,
    }),
    /aktuell/,
  );

  // discardVariants deletes staged batch without modifying project.
  assert.equal(
    await ask("discardVariants", { batchId: partial.variantsResult.batchId }),
    true,
  );
  assert.equal(existsSync(partialBatchPath), false);
  const afterDiscard = await ask("open");
  assert.equal(afterDiscard.revision, 1);
  assert.equal(afterDiscard.preview.version, 1);
});
