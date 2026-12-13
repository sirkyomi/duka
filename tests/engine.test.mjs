import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
  existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
const sample = JSON.parse(readFileSync("examples/dashboard.json"));
const update = (nodeId, patch) => ({ op: "update", nodeId, patch });
function workspace(t) {
  const cwd = mkdtempSync(join(tmpdir(), "duka test "));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const run = (cmd, payload = {}, fails = false) => {
    const p = spawnSync(
      process.execPath,
      [resolve("dist/duka.mjs"), cmd, "-"],
      { cwd, input: JSON.stringify(payload), encoding: "utf8" },
    );
    if (fails) {
      assert.notEqual(p.status, 0);
      assert.match(p.stderr, /error/);
      return p.stderr;
    }
    assert.equal(p.status, 0, p.stderr);
    return JSON.parse(p.stdout);
  };
  run("init");
  return { run, dir: join(cwd, ".duka") };
}

test("multiple screens, stale writes, component propagation and pinned handoff", (t) => {
  const { run, dir } = workspace(t);
  run("component", { ...sample, id: "sidebar" });
  for (const [i, id] of ["home", "details"].entries()) {
    run("edit", {
      id,
      base: i + 1,
      bindings: { slot: "sidebar" },
      operations: [
        sample.operations[0],
        {
          op: "insert",
          parentId: "screen",
          node: { type: "frame", id: "slot", name: "Sidebar" },
        },
      ],
    });
  }
  run("edit", { ...sample, base: 3 });
  run("edit", sample, true);
  const id = "home";
  const first = run("read", { id });
  run("approve", { id, base: 4, version: 1, sha256: "bad" }, true);
  run("approve", { id, base: 4, version: 1, sha256: first.sha256 });
  const changed = run("component", {
    id: "sidebar",
    base: 5,
    operations: [update("title", { content: "Library" })],
  });
  assert.deepEqual(changed.changed.sort(), [
    "screens/details.duka",
    "screens/home.duka",
  ]);
  assert.equal(
    run("read", { id }).document.nodes["slot::title"].content,
    "Library",
  );
  assert.equal(
    run("approved", { id }).document.nodes["slot::title"].content,
    "Your projects",
  );
  run("approved", { id: "details" }, true);
  const next = run("edit", {
    id: "details",
    base: 6,
    operations: [update("screen", { name: "More" })],
  });
  assert.deepEqual(next.changed, ["screens/details.duka"]);
  assert.equal(run("init").screens.home.latest, 2);
  run("restore", { id, base: 7, version: 1 });
  assert.equal(run("read", { id }).sha256, first.sha256);
  assert.equal(run("history", { id }).length, 3);
  run("compare", { id, from: 1, to: 2 });
  for (const path of [
    "previews/overview.png",
    "previews/comparisons/home-v1-v2.png",
    "history/home/1/design.svg",
  ])
    assert.ok(existsSync(join(dir, path)));
  writeFileSync(
    join(dir, "history/home/1/design.duka"),
    JSON.stringify(first.document),
  );
  run("approved", { id }, true);
});

test("old vector document imports as an editable standalone snapshot", (t) => {
  const { run } = workspace(t);
  const document = JSON.parse(readFileSync("tests/legacy.duka"));
  run("import", { id: "old", base: 0, document });
  const doc = run("read", { id: "old" }).document;
  assert.deepEqual(Object.keys(doc.nodes), Object.keys(document.nodes));
  run("edit", {
    id: "old",
    base: 1,
    operations: [update("Shell", { name: "Updated" })],
  });
  assert.equal(run("read", { id: "old" }).document.nodes.Shell.name, "Updated");
});

test("tokens, audit, rejected edits and lock protection", (t) => {
  const { run, dir } = workspace(t);
  const id = sample.id;
  run("edit", {
    ...sample,
    styles: { screen: { radius: "md" } },
    operations: [
      ...sample.operations,
      update("title", {
        fills: [{ type: "solid", color: "$colors.primary" }],
        width: 10,
        height: 10,
      }),
    ],
  });
  run("tokens", {
    base: 1,
    tokens: { colors: { primary: "#334455" }, radii: { md: 25 } },
  });
  const { document, audit } = run("read", { id });
  assert.equal(document.tokens.colors.primary, "#334455");
  assert.equal(document.nodes.screen.cornerRadius, 25);
  assert.ok(audit.geometry.some((h) => h.type === "text-overflow"));
  run("edit", { ...sample, id: "../unsafe", base: 2 }, true);
  run(
    "edit",
    { id, base: 2, operations: [update("screen", { width: 5000 })] },
    true,
  );
  assert.equal(run("list").revision, 2);
  writeFileSync(join(dir, ".lock"), "active");
  run("init", {}, true);
});

test("unrelated token changes keep the current screen version", (t) => {
  const { run } = workspace(t);
  run("edit", sample);
  const result = run("tokens", {
    base: 1,
    tokens: { colors: { other: "#2468ac" }, spacing: { extra: 81 } },
  });
  assert.deepEqual(result.changed, []);
  assert.equal(result.screens.dashboard.latest, 1);
});

test("legacy import checks images only inside the selected frame", (t) => {
  const { run } = workspace(t);
  const document = JSON.parse(readFileSync("tests/legacy.duka"));
  const root = document.nodes[document.pages[0].rootId];
  const [frame] = root.children;
  const expected = Object.keys(document.nodes).sort();
  root.children.unshift("gallery");
  document.nodes.gallery = {
    type: "frame", id: "gallery", name: "Gallery", children: ["photo"],
  };
  document.nodes.photo = { type: "image", id: "photo", name: "Photo" };
  const input = { id: "old", base: 0, document };
  assert.match(
    run("import", { ...input, frame: "gallery" }, true),
    /Image layers are not supported/,
  );
  run("import", { ...input, frame });
  const { nodes } = run("read", { id: input.id }).document;
  assert.deepEqual(nodes[root.id].children, [frame]);
  assert.deepEqual(Object.keys(nodes).sort(), expected);
});

test("failed preview write rolls back new directories and permits retry", (t) => {
  const { run, dir } = workspace(t);
  const blocker = join(dir, "previews");
  writeFileSync(blocker, "blocked");
  assert.match(run("edit", sample, true), /previews/);
  assert.equal(readFileSync(blocker, "utf8"), "blocked");
  assert.equal(run("list").revision, 0);
  assert.equal(existsSync(join(dir, "history", sample.id)), false);
  rmSync(blocker);
  run("edit", sample);
  assert.equal(run("history", { id: sample.id }).length, 1);
  assert.ok(existsSync(join(dir, "history", sample.id, "1", "preview.png")));
});
