import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
  existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawn, spawnSync } from "node:child_process";
const sample = JSON.parse(readFileSync("examples/dashboard.json"));
const update = (nodeId, patch) => ({ op: "update", nodeId, patch });
function workspace(t) {
  const cwd = mkdtempSync(join(tmpdir(), "duka test "));
  t.after(() =>
    rmSync(cwd, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }),
  );
  const run = (cmd, payload = {}, fails = false) => {
    const p = spawnSync(
      process.execPath,
      [resolve("dist/duka.mjs"), cmd, "-"],
      {
        cwd,
        input: JSON.stringify(payload),
        encoding: "utf8",
        maxBuffer: 16 * 1024 * 1024,
      },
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
    "previews/overview.html",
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
  document.nodes.photo = {
    type: "image",
    id: "photo",
    name: "Photo",
    src: "https://example.com/photo.png",
  };
  const input = { id: "old", base: 0, document };
  assert.match(
    run("import", { ...input, frame: "gallery" }, true),
    /Image layers require an embedded/,
  );
  run("import", { ...input, frame });
  const { nodes } = run("read", { id: input.id }).document;
  assert.deepEqual(nodes[root.id].children, [frame]);
  assert.deepEqual(Object.keys(nodes).sort(), expected);

  document.nodes.photo.src =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  run("import", { id: "old-img", base: 1, document, frame: "gallery" });
  const importedGallery = run("read", { id: "old-img" }).document;
  assert.equal(importedGallery.nodes.photo.type, "image");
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

test("PNG text follows SVG baselines for labels and explicit line breaks", async (t) => {
  const { createCanvas, GlobalFonts, loadImage } = await import("@napi-rs/canvas");
  const { fileURLToPath } = await import("node:url");
  const { run, dir } = workspace(t);
  const labels = [
    ["sans", 600, 15, "center", "Aufgabe anlegen"],
    ["mono", 400, 12, "right", "12:30"],
    ["sans", 700, 24, "left", "Überfällig\nPrüfung"],
    ["mono", 500, 18, "left", "Heute\nMorgen"],
  ].map(([face, fontWeight, fontSize, textAlign, content], i) => {
    const fontFamily = face === "sans" ? "IBM Plex Sans" : "IBM Plex Mono";
    const pkg = "ibm-plex-" + face;
    const url = import.meta.resolve(
      `@fontsource/${pkg}/files/${pkg}-latin-${fontWeight}-normal.woff`,
    );
    assert.ok(GlobalFonts.registerFromPath(fileURLToPath(url), "Reference weight " + i));
    return {
      type: "text", id: "label" + i, name: "Label " + i,
      x: 10, y: 10 + i * 100, width: 360, height: 85,
      fontFamily, fontWeight, fontSize, textAlign, content, lineHeight: 1.5,
      fills: [{ type: "solid", color: "#000000" }],
    };
  });
  run("edit", {
    id: "labels", base: 0,
    operations: [
      sample.operations[0],
      ...labels.map(node => ({ op: "insert", parentId: "screen", node })),
    ],
  });
  const path = join(dir, "history/labels/1");
  const svg = readFileSync(join(path, "design.svg"), "utf8");
  const png = await loadImage(join(path, "preview.png"));
  const actual = createCanvas(png.width, png.height).getContext("2d");
  actual.drawImage(png, 0, 0);
  const expected = createCanvas(png.width, png.height).getContext("2d");
  expected.fillStyle = "white";
  expected.fillRect(0, 0, png.width, png.height);
  expected.fillStyle = "black";
  expected.textBaseline = "alphabetic";
  // Compare occupied pixel rows, independent of small antialiasing differences.
  function rows(ctx, y) {
    const pixels = ctx.getImageData(0, y, 400, 100).data;
    const ink = new Set();
    for (let i = 0; i < pixels.length; i += 4)
      if (pixels[i] < 128) ink.add(Math.floor(i / 1600));
    return [...ink];
  }
  for (const [i, node] of labels.entries()) {
    const text = svg.split(`<text id="${node.id}"`)[1].split("</text>")[0];
    const spans = [...text.matchAll(/<tspan x="([^"]+)" dy="([^"]+)">([^<]+)<\/tspan>/g)];
    assert.equal(spans.length, node.content.split("\n").length);
    expected.font = `400 ${node.fontSize}px "Reference weight ${i}", sans-serif`;
    expected.textAlign = node.textAlign;
    let baseline = Number(text.match(/ y="([^"]+)"/)[1]);
    for (const [, x, dy, line] of spans) {
      baseline += Number(dy);
      expected.fillText(line, Number(x), baseline);
    }
    const reference = rows(expected, i * 100);
    assert.ok(reference.length);
    assert.deepEqual(rows(actual, i * 100), reference, node.content);
  }
});

test("three latest views travel in one offline overview with separate PNGs", async (t) => {
  const { loadImage } = await import("@napi-rs/canvas");
  const { run, dir } = workspace(t);
  const previews = join(dir, "previews");
  const html = () => readFileSync(join(previews, "overview.html"), "utf8");
  const sizes = [
    [1440, 900],
    [390, 844],
    [700, 700],
  ];
  const names = ["Today · Desktop", "Today · Mobile", "Übersicht & <script>{{rows}}</script>"];
  for (const [base, [width, height]] of sizes.entries()) {
    run("edit", {
      base,
      id: "view-" + base,
      operations: [
        ...sample.operations,
        update("screen", { width, height, name: names[base] }),
        update("title", { content: "2 of 5", fontWeight: 700 }),
        {
          op: "insert",
          parentId: "screen",
          node: {
            id: "progress",
            type: "rect",
            name: "Progress",
            x: 40,
            y: 302,
            width: 57.2,
            height: 8,
            cornerRadius: 12,
            fills: [{ type: "solid", color: "#0067cc" }],
          },
        },
      ],
    });
    if (base === 0) assert.match(html(), />1 view</);
    const png = await loadImage(join(previews, "screens", "view-" + base + ".png"));
    assert.deepEqual([png.width, png.height], [width, height]);
  }
  assert.deepEqual(
    readdirSync(previews).filter((f) => f.startsWith("overview")),
    ["overview.html"],
  );
  const page = html();
  assert.match(page, />3 views</);
  assert.match(page, /Today · Desktop/);
  assert.match(page, /Today · Mobile/);
  assert.ok(page.includes("Übersicht &amp; &lt;script&gt;{{rows}}&lt;/script&gt;"));
  assert.match(page, /default-src 'none'/);
  assert.doesNotMatch(page, /(?:src|href)="(?!data:)|url\(["']?(?:https?:|\/)/);
  const images = [...page.matchAll(/<img alt="" src="data:image\/svg\+xml;base64,([^"]+)"/g)];
  assert.equal(images.length, 3);
  for (const [i, [, data]] of images.entries()) {
    const svg = Buffer.from(data, "base64").toString();
    assert.ok(svg.includes(`viewBox="0 0 ${sizes[i].join(" ")}"`));
    assert.doesNotMatch(svg, /<text|<image/);
    // A radius of 12 must clamp to 4 on the 8px-high progress segment.
    assert.match(svg, /M44 302L[^"]+L44 310Q40 310 40 306[^"]*Q40 302 44 302Z/);
    assert.match(svg, /<path fill="#1D1D1F" d="M/i);
  }
  run("edit", { id: "view-0", base: 3, operations: [update("screen", { name: "Tomorrow" })] });
  assert.match(html(), /Tomorrow/);
  assert.doesNotMatch(html(), /Today · Desktop/);
});

test("overview SVG matches PNG for layer-blur and drop-shadow effects", async (t) => {
  const { createCanvas, loadImage } = await import("@napi-rs/canvas");
  const { run, dir } = workspace(t);
  run("edit", {
    id: "effects",
    base: 0,
    operations: [
      {
        op: "insert",
        parentId: "root_main",
        node: {
          type: "frame",
          id: "screen",
          name: "Soft edges",
          x: 120,
          y: -40,
          width: 480,
          height: 180,
          fills: [{ type: "solid", color: "#ffffff" }],
        },
      },
      {
        op: "insert",
        parentId: "screen",
        node: {
          id: "blurred",
          type: "rect",
          name: "Blurred",
          x: 40,
          y: 40,
          width: 100,
          height: 100,
          fills: [{ type: "solid", color: "#0067cc" }],
          effects: [{ type: "layer-blur", radius: 6 }],
        },
      },
      {
        op: "insert",
        parentId: "screen",
        node: {
          id: "shadowed",
          type: "rect",
          name: "Shadowed",
          x: 200,
          y: 40,
          width: 100,
          height: 100,
          fills: [{ type: "solid", color: "#0067cc" }],
          strokes: [{ color: "#111111", width: 2 }],
          effects: [
            {
              type: "drop-shadow",
              color: "rgba(0,0,0,0.8)",
              offsetX: 8,
              offsetY: 12,
              blur: 16,
            },
          ],
        },
      },
      {
        op: "insert",
        parentId: "screen",
        node: {
          id: "both",
          type: "rect",
          name: "Both",
          x: 350,
          y: 40,
          width: 80,
          height: 80,
          rotation: 15,
          fills: [{ type: "solid", color: "#0067cc" }],
          effects: [
            { type: "layer-blur", radius: 4 },
            {
              type: "drop-shadow",
              color: "rgba(0,0,0,0.6)",
              offsetX: 6,
              offsetY: 8,
              blur: 12,
            },
          ],
        },
      },
    ],
  });
  const html = readFileSync(join(dir, "previews/overview.html"), "utf8");
  const [, data] = html.match(/src="data:image\/svg\+xml;base64,([^"]+)"/);
  const svg = Buffer.from(data, "base64").toString("utf8");
  assert.match(svg, /<feGaussianBlur /);
  assert.match(svg, /<feOffset /);
  assert.doesNotMatch(svg, /duka-fx:/);
  const draw = async (source) => {
    const img = await loadImage(source);
    const ctx = createCanvas(480, 180).getContext("2d");
    ctx.drawImage(img, 0, 0);
    return ctx;
  };
  const png = await draw(join(dir, "previews/screens/effects.png"));
  const vec = await draw(Buffer.from(svg));
  const points = [
    [90, 90], // center of layer-blur rect
    [36, 90], // outer blur edge
    [39, 90], // blur border
    [42, 90], // inner blur edge
    [250, 90], // center of drop-shadow rect
    [301, 90], // sharp stroke edge
    [307, 90], // shadow core
    [312, 90], // soft shadow falloff
    [318, 90], // outer shadow fade
    [250, 156], // bottom shadow falloff
    [390, 80], // center of rotated blur+shadow rect
    [438, 92], // rotated shadow edge
  ];
  for (const [x, y] of points) {
    const a = png.getImageData(x, y, 1, 1).data;
    const b = vec.getImageData(x, y, 1, 1).data;
    for (let ch = 0; ch < 3; ch++) {
      assert.ok(
        Math.abs(a[ch] - b[ch]) <= 8,
        `pixel (${x},${y}) ch ${ch}: png=${a[ch]} svg=${b[ch]}`,
      );
    }
  }
  // Confirm blurred rect is blue in the center and shadow softens across the edge.
  assert.ok(vec.getImageData(90, 90, 1, 1).data[0] < 10);
  assert.ok(vec.getImageData(90, 90, 1, 1).data[2] > 190);
  const s1 = vec.getImageData(307, 90, 1, 1).data[0];
  const s2 = vec.getImageData(312, 90, 1, 1).data[0];
  const s3 = vec.getImageData(318, 90, 1, 1).data[0];
  assert.ok(s1 < s2 && s2 < s3 && s3 < 255, `soft shadow: ${s1}, ${s2}, ${s3}`);
});

async function startLive(cwd, extraArgs = []) {
  const proc = spawn(
    process.execPath,
    [resolve("dist/duka.mjs"), "live", "--port", "0", ...extraArgs],
    { cwd, stdio: ["ignore", "pipe", "pipe"] },
  );
  const stop = async () => {
    if (proc.exitCode === null && proc.signalCode === null) {
      await new Promise((resolveClose) => {
        const forceTimer = setTimeout(() => {
          try {
            proc.kill("SIGKILL");
          } catch {}
        }, 2000);
        forceTimer.unref?.();
        proc.once("close", () => {
          clearTimeout(forceTimer);
          resolveClose();
        });
        try {
          proc.kill();
        } catch {
          clearTimeout(forceTimer);
          resolveClose();
        }
      });
    }
    proc.stdout?.destroy();
    proc.stderr?.destroy();
  };
  let stdout = "";
  let stderr = "";
  proc.stderr.on("data", (chunk) => {
    stderr += chunk.toString();
  });
  let info;
  try {
    info = await new Promise((resolveInfo, rejectInfo) => {
      const timer = setTimeout(
        () => rejectInfo(Error("Timed out starting live server: " + stderr)),
        8000,
      );
      proc.stdout.on("data", (chunk) => {
        stdout += chunk.toString();
        const idx = stdout.indexOf("\n");
        if (idx !== -1) {
          clearTimeout(timer);
          try {
            resolveInfo(JSON.parse(stdout.slice(0, idx)));
          } catch (err) {
            rejectInfo(err);
          }
        }
      });
      proc.once("exit", (code) => {
        clearTimeout(timer);
        rejectInfo(Error(`Live server exited early (${code}): ${stderr}`));
      });
    });
  } catch (err) {
    await stop();
    throw err;
  }
  return { ...info, proc, stop };
}

test("empty live projects send a first-screen prompt and open the saved draft", async (t) => {
  const { run, dir } = workspace(t);
  const cwd = resolve(dir, "..");
  const live = await startLive(cwd, ["--ack-timeout", "5000"]);
  let waiter;
  let finished;

  try {
    const post = (path, body) => fetch(live.url + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const state = () => fetch(live.url + "/api/state").then((res) => res.json());
    const html = await fetch(live.url).then((res) => res.text());
    assert.match(html, /id="start-prompt"/);
    const asset = await fetch(live.url + "/assets/tools.webp");
    assert.equal(asset.headers.get("content-type"), "image/webp");
    assert.deepEqual(Buffer.from(await asset.arrayBuffer()), readFileSync("website/public/tools.webp"));
    assert.deepEqual((await state()).views, []);
    assert.equal((await post("/api/feedback", { kind: "create", prompt: " " })).status, 400);

    const manual = await post("/api/feedback", { kind: "create", prompt: "A calendar", manual: true });
    assert.equal(manual.status, 201);
    const { request: copied } = await manual.json();
    assert.equal(copied.status, "timeout");
    assert.equal(copied.prompt, "A calendar");
    assert.equal((await post(`/api/feedback/${copied.id}/cancel`, {})).status, 200);

    waiter = spawn(process.execPath, [resolve("dist/duka.mjs"), "live-wait", "--timeout", "5"], { cwd });
    let stdout = "";
    let stderr = "";
    waiter.stdout.on("data", (chunk) => { stdout += chunk; });
    waiter.stderr.on("data", (chunk) => { stderr += chunk; });
    finished = new Promise((done, reject) => {
      waiter.once("error", reject);
      waiter.once("close", done);
    });

    const replies = await Promise.all([
      post("/api/feedback", { kind: "create", prompt: "A meal planner" }),
      post("/api/feedback", { kind: "create", prompt: "A recipe box" }),
    ]);
    assert.deepEqual(replies.map((res) => res.status).sort(), [201, 409]);
    const accepted = await replies.find((res) => res.status === 201).json();
    assert.equal(await finished, 0, stderr);
    const event = JSON.parse(stdout);
    assert.equal(event.event, "feedback");
    assert.equal(event.request.id, accepted.request.id);
    assert.equal(event.request.kind, "create");
    assert.equal(event.request.status, "generating");
    assert.equal(event.request.nodeId, null);
    assert.match(event.structuredRequest, /Create the first screen with duka/);

    assert.equal((await post("/api/agent/complete", { requestId: event.request.id })).status, 409);
    const asked = await post("/api/agent/question", { requestId: event.request.id, question: "Which week?" });
    assert.equal(asked.status, 200);
    assert.equal((await state()).activeRequest.status, "awaiting_input");
    const answered = await post(`/api/feedback/${event.request.id}/answer`, { answer: "Next week", manual: true });
    assert.equal(answered.status, 200);
    assert.equal((await state()).activeRequest.latestAnswer.answer, "Next week");

    run("edit", { ...sample, id: "another-screen" });
    assert.equal((await state()).activeRequest.id, event.request.id);
    run("edit", { ...sample, base: 1, id: event.request.screenId });
    const created = await state();
    assert.equal(created.activeRequest, null);
    assert.ok(created.views.some((view) => view.id === event.request.screenId));
    assert.equal(run("list").screens[event.request.screenId].approved, null);
    assert.equal((await post("/api/feedback", { kind: "create", prompt: "Another prompt" })).status, 409);
  } finally {
    if (waiter && waiter.exitCode === null && waiter.signalCode === null) {
      waiter.kill();
      await finished.catch(() => {});
    }
    await live.stop();
  }
});

test("live server exposes hitboxes, handles ack/update/discard exact restore and accept persistence", async (t) => {
  const { run, dir } = workspace(t);
  const cwd = resolve(dir, "..");

  // Create a 2-view project matching Scope v2 acceptance criteria.
  run("edit", {
    id: "today-desktop",
    base: 0,
    operations: [
      ...sample.operations,
      update("screen", { width: 1440, height: 900, name: "Today · Desktop" }),
      {
        op: "insert",
        parentId: "screen",
        node: {
          id: "card_progress",
          type: "frame",
          name: "Daily progress",
          x: 620,
          y: 140,
          width: 320,
          height: 120,
          fills: [{ type: "solid", color: "#e9f3fe" }],
        },
      },
      {
        op: "insert",
        parentId: "card_progress",
        node: {
          id: "progress_bar",
          type: "rect",
          name: "Progress bar",
          x: 20,
          y: 86,
          width: 120,
          height: 8,
          cornerRadius: 4,
          fills: [{ type: "solid", color: "#0067cc" }],
        },
      },
    ],
  });
  run("edit", {
    id: "today-mobile",
    base: 1,
    operations: [
      ...sample.operations,
      update("screen", { width: 390, height: 844, name: "Today · Mobile" }),
    ],
  });

  // Verify static offline overview stays strict and offline.
  const staticHtml = readFileSync(join(dir, "previews/overview.html"), "utf8");
  assert.match(staticHtml, /default-src 'none'; img-src data:/);
  assert.doesNotMatch(staticHtml, /connect-src/);

  const live = await startLive(cwd, ["--ack-timeout", "4000"]);
  try {
  assert.match(live.url, /^http:\/\/127\.0\.0\.1:\d+$/);
  assert.ok(existsSync(join(dir, "live/session.json")));

  // Live HTML uses targeted localhost CSP and keeps calm overview.html header.
  const pageRes = await fetch(live.url + "/");
  assert.equal(pageRes.status, 200);
  const csp = pageRes.headers.get("content-security-policy") || "";
  assert.match(csp, /default-src 'none'/);
  assert.match(csp, /connect-src 'self'/);
  const pageHtml = await pageRes.text();
  assert.match(pageHtml, /<body class="is-canvas">/);
  assert.match(pageHtml, /id="canvas-view"/);
  assert.doesNotMatch(pageHtml, /id="btn-open-view"/);
  const pageWithoutArtwork = pageHtml.replaceAll('"/assets/tools.webp"', '"data:image/webp"');
  assert.doesNotMatch(pageWithoutArtwork, /(?:src|href)="(?!data:)|url\(["']?(?:https?:|\/)/);

  // Reject cross-origin POST requests.
  const badOrigin = await fetch(live.url + "/api/feedback", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "https://evil.example",
    },
    body: JSON.stringify({ screenId: "today-desktop", nodeId: "card_progress", prompt: "x" }),
  });
  assert.equal(badOrigin.status, 403);

  // State includes both views with exact layout hitboxes.
  const state0 = await fetch(live.url + "/api/state").then((r) => r.json());
  assert.equal(state0.views.length, 2);
  const desktopView = state0.views.find((v) => v.id === "today-desktop");
  assert.ok(desktopView);
  const cardBox = desktopView.boxes.find((b) => b.id === "card_progress");
  assert.deepEqual(
    { x: cardBox.x, y: cardBox.y, width: cardBox.width, height: cardBox.height },
    { x: 620, y: 140, width: 320, height: 120 },
  );
  const barBox = desktopView.boxes.find((b) => b.id === "progress_bar");
  assert.deepEqual(
    { x: barBox.x, y: barBox.y, width: barBox.width, height: barBox.height },
    { x: 640, y: 226, width: 120, height: 8 },
  );

  // Capture exact pre-change .duka bytes for Discard diff check.
  const screenFile = join(dir, "screens/today-desktop.duka");
  const beforeBytes = readFileSync(screenFile);

  // Submit feedback -> ack -> agent edits screen -> server transitions to review.
  const fbRes = await fetch(live.url + "/api/feedback", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      screenId: "today-desktop",
      nodeId: "card_progress",
      prompt: "Make the progress bar thicker",
      quickEffects: ["Contrast"],
      sketches: [
        {
          id: 1,
          points: [[640, 226], [760, 234]],
          bounds: { x: 640, y: 226, width: 120, height: 8 },
        },
      ],
    }),
  });
  assert.equal(fbRes.status, 201);
  const { request } = await fbRes.json();
  assert.equal(request.status, "queued");
  assert.ok(existsSync(join(dir, "live/pending.json")));

  // Submitting feedback on another screen while a request is active must fail with 409.
  const conflictRes = await fetch(live.url + "/api/feedback", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      screenId: "today-mobile",
      nodeId: "screen",
      prompt: "Should not overwrite active request",
    }),
  });
  assert.equal(conflictRes.status, 409);
  const conflictBody = await conflictRes.json();
  assert.equal(conflictBody.activeRequest.id, request.id);

  const ackRes = await fetch(live.url + "/api/agent/ack", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ requestId: request.id }),
  }).then((r) => r.json());
  assert.equal(ackRes.request.status, "generating");

  // Agent edits the screen via standard duka CLI.
  run("edit", {
    id: "today-desktop",
    base: 2,
    operations: [update("progress_bar", { height: 14 })],
  });
  const editedBytes = readFileSync(screenFile);
  assert.notEqual(Buffer.compare(beforeBytes, editedBytes), 0);

  // Agent can optionally post a summary; state enters review with updated view.
  const completeRes = await fetch(live.url + "/api/agent/complete", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      requestId: request.id,
      summary: "Updated progress bar thickness",
    }),
  }).then((r) => r.json());
  assert.equal(completeRes.request.status, "review");
  assert.equal(completeRes.request.summary, "Updated progress bar thickness");

  // Discard must restore .duka/screens/today-desktop.duka byte-for-byte!
  const discardRes = await fetch(
    `${live.url}/api/feedback/${request.id}/discard`,
    { method: "POST" },
  ).then((r) => r.json());
  assert.equal(discardRes.status, "discarded");
  const afterDiscardBytes = readFileSync(screenFile);
  assert.equal(Buffer.compare(beforeBytes, afterDiscardBytes), 0);

  const stateAfterDiscard = await fetch(live.url + "/api/state").then((r) => r.json());
  assert.equal(stateAfterDiscard.activeRequest, null);
  const restoredBar = stateAfterDiscard.views
    .find((v) => v.id === "today-desktop")
    .boxes.find((b) => b.id === "progress_bar");
  assert.equal(restoredBar.height, 8);

  // Second cycle: Accept keeps the change across full reload.
  const fb2 = await fetch(live.url + "/api/feedback", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      screenId: "today-desktop",
      nodeId: "card_progress",
      prompt: "Make the progress bar 14px tall",
      quickEffects: ["Spacing"],
    }),
  }).then((r) => r.json());

  const revNow = run("list").revision;
  run("edit", {
    id: "today-desktop",
    base: revNow,
    operations: [update("progress_bar", { height: 14 })],
  });

  // Poll /api/state to confirm automatic disk detection transitions to review.
  const stateReview2 = await fetch(live.url + "/api/state").then((r) => r.json());
  assert.equal(stateReview2.activeRequest.status, "review");
  assert.equal(
    stateReview2.views
      .find((v) => v.id === "today-desktop")
      .boxes.find((b) => b.id === "progress_bar").height,
    14,
  );

  const acceptRes = await fetch(
    `${live.url}/api/feedback/${fb2.request.id}/accept`,
    { method: "POST" },
  ).then((r) => r.json());
  assert.equal(acceptRes.status, "accepted");

  // Simulate full reload: state & .duka file still have height=14.
  const reloaded = await fetch(live.url + "/api/state").then((r) => r.json());
  assert.equal(reloaded.activeRequest, null);
  assert.equal(
    reloaded.views
      .find((v) => v.id === "today-desktop")
      .boxes.find((b) => b.id === "progress_bar").height,
    14,
  );
  assert.equal(
    run("read", { id: "today-desktop" }).document.nodes.progress_bar.height,
    14,
  );
  } finally {
    await live.stop();
  }
});

test("live server triggers timeout fallback when no agent confirms within ack timeout", async (t) => {
  const { run, dir } = workspace(t);
  const cwd = resolve(dir, "..");
  run("edit", sample);

  const live = await startLive(cwd, ["--ack-timeout", "120"]);
  try {
  const fb = await fetch(live.url + "/api/feedback", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      screenId: sample.id,
      nodeId: "title",
      prompt: "Increase contrast",
      quickEffects: ["Contrast"],
    }),
  }).then((r) => r.json());
  assert.equal(fb.request.status, "queued");

  await new Promise((r) => setTimeout(r, 250));
  const timedOut = await fetch(live.url + "/api/state").then((r) => r.json());
  assert.equal(timedOut.activeRequest.status, "timeout");
  assert.ok(timedOut.activeRequest.timedOutAt);

  const cancel = await fetch(
    `${live.url}/api/feedback/${fb.request.id}/cancel`,
    { method: "POST" },
  ).then((r) => r.json());
  assert.equal(cancel.status, "cancelled");
  const cleared = await fetch(live.url + "/api/state").then((r) => r.json());
  assert.equal(cleared.activeRequest, null);
  } finally {
    await live.stop();
  }

  // Invalid --ack-timeout must fail fast instead of silently firing after 1 ms.
  const badTimeout = spawnSync(
    process.execPath,
    [resolve("dist/duka.mjs"), "live", "--port", "0", "--ack-timeout", "abc"],
    { cwd, encoding: "utf8" },
  );
  assert.notEqual(badTimeout.status, 0);
  assert.match(badTimeout.stderr, /Invalid ack timeout/);
});

test("bundled Instrument Serif and Plus Jakarta Sans render in PNG, SVG, and overview.html", async (t) => {
  const { createCanvas, loadImage } = await import("@napi-rs/canvas");
  const { run, dir } = workspace(t);
  run("edit", {
    id: "editorial-poster",
    base: 0,
    operations: [
      {
        op: "insert",
        parentId: "root_main",
        node: {
          id: "screen",
          name: "Editorial Poster",
          type: "frame",
          width: 640,
          height: 320,
          fills: [{ type: "solid", color: "#FFFFFF" }],
        },
      },
      {
        op: "insert",
        parentId: "screen",
        node: {
          id: "serif_heading",
          name: "Serif Heading",
          type: "text",
          content: "Editorial craft",
          x: 32,
          y: 36,
          width: 560,
          height: 80,
          fontFamily: "Instrument Serif",
          fontWeight: 400,
          fontSize: 56,
          lineHeight: 1.1,
          fills: [{ type: "solid", color: "#111113" }],
        },
      },
      {
        op: "insert",
        parentId: "screen",
        node: {
          id: "grotesk_subhead",
          name: "Grotesk Subhead",
          type: "text",
          content: "Sharp display grotesk at 600 weight",
          x: 32,
          y: 140,
          width: 560,
          height: 48,
          fontFamily: "Plus Jakarta Sans",
          fontWeight: 600,
          fontSize: 22,
          lineHeight: 1.3,
          fills: [{ type: "solid", color: "#111113" }],
        },
      },
    ],
  });

  const revDir = join(dir, "history/editorial-poster/1");
  const svg = readFileSync(join(revDir, "design.svg"), "utf8");
  assert.match(svg, /font-family="Instrument Serif, serif"/);
  assert.match(svg, /font-family="Plus Jakarta Sans, sans-serif"/);

  const png = await loadImage(join(revDir, "preview.png"));
  assert.equal(png.width, 640);
  assert.equal(png.height, 320);
  const ctx = createCanvas(png.width, png.height).getContext("2d");
  ctx.drawImage(png, 0, 0);
  const hasInkInBand = (yStart, yEnd) => {
    const data = ctx.getImageData(0, yStart, png.width, yEnd - yStart).data;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] < 128 && data[i + 1] < 128 && data[i + 2] < 128) return true;
    }
    return false;
  };
  assert.ok(hasInkInBand(36, 116), "Instrument Serif text should render visible ink");
  assert.ok(hasInkInBand(140, 188), "Plus Jakarta Sans text should render visible ink");

  const html = readFileSync(join(dir, "previews/overview.html"), "utf8");
  const embeddedMatch = html.match(/src="data:image\/svg\+xml;base64,([^"]+)"/);
  assert.ok(embeddedMatch, "overview.html should embed the view SVG");
  const overviewSvg = Buffer.from(embeddedMatch[1], "base64").toString("utf8");
  assert.match(overviewSvg, /<path\b/, "overview.html SVG should contain outlined glyph paths");
  assert.match(html, /--bg-chalk:#F7F7F5/, "overview.html should use the v6a light palette");
  assert.match(html, /font-family:"IBM Plex Sans"/, "overview.html should embed IBM Plex Sans");
  assert.doesNotMatch(html, /font-family:Geist/, "overview.html should not embed Geist");
});

test("live-wait connects agent, auto-acks without duplicate claims, and live-complete posts summary", async (t) => {
  const { run, dir } = workspace(t);
  const cwd = resolve(dir, "..");
  run("edit", sample);

  const live = await startLive(cwd, ["--ack-timeout", "5000"]);
  const spawnWait = (args = []) => {
    const proc = spawn(
      process.execPath,
      [resolve("dist/duka.mjs"), "live-wait", ...args],
      { cwd, stdio: ["ignore", "pipe", "pipe"] },
    );
    let out = "";
    let err = "";
    proc.stdout.on("data", (c) => (out += c.toString()));
    proc.stderr.on("data", (c) => (err += c.toString()));
    const done = new Promise((resolveDone) => {
      proc.once("exit", (code) => resolveDone({ code, out, err }));
    });
    return { proc, done };
  };

  try {
    // Initially no agent is connected.
    const s0 = await fetch(live.url + "/api/state").then((r) => r.json());
    assert.equal(s0.agentConnected, false);

    // Start two concurrent live-wait listeners; only one may claim a request.
    const w1 = spawnWait(["--timeout", "3"]);
    const w2 = spawnWait(["--timeout", "1"]);

    // Wait briefly for SSE connection to register.
    for (let i = 0; i < 40; i++) {
      const s = await fetch(live.url + "/api/state").then((r) => r.json());
      if (s.agentConnected) break;
      await new Promise((r) => setTimeout(r, 50));
    }
    const s1 = await fetch(live.url + "/api/state").then((r) => r.json());
    assert.equal(s1.agentConnected, true);

    // Submit feedback; winner must auto-ack and exit with the JSON event.
    const fb = await fetch(live.url + "/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        screenId: sample.id,
        nodeId: "title",
        prompt: "Tighten tracking",
        quickEffects: ["Copy"],
      }),
    }).then((r) => r.json());

    const [r1, r2] = await Promise.all([w1.done, w2.done]);
    assert.equal(r1.code, 0, r1.err);
    assert.equal(r2.code, 0, r2.err);
    const e1 = JSON.parse(r1.out.trim());
    const e2 = JSON.parse(r2.out.trim());
    const winners = [e1, e2].filter((e) => e.event === "feedback");
    const losers = [e1, e2].filter((e) => e.event === "timeout");
    assert.equal(winners.length, 1, "exactly one listener should claim the request");
    assert.equal(losers.length, 1, "second listener should ignore already-claimed request");
    assert.equal(winners[0].request.id, fb.request.id);
    assert.equal(winners[0].request.status, "generating");
    assert.match(winners[0].structuredRequest, /Tighten tracking/);

    // Verify server state is now generating (auto-acked).
    const s2 = await fetch(live.url + "/api/state").then((r) => r.json());
    assert.equal(s2.activeRequest.status, "generating");

    // Edit screen and complete via live-complete JSON stdin.
    run("edit", {
      id: sample.id,
      base: 1,
      operations: [update("title", { content: "Updated" })],
    });
    const comp = spawnSync(
      process.execPath,
      [resolve("dist/duka.mjs"), "live-complete", "-"],
      {
        cwd,
        input: JSON.stringify({
          requestId: fb.request.id,
          summary: "Tightened title tracking",
        }),
        encoding: "utf8",
      },
    );
    assert.equal(comp.status, 0, comp.stderr);
    const compData = JSON.parse(comp.stdout);
    assert.equal(compData.request.status, "review");
    assert.equal(compData.request.summary, "Tightened title tracking");

    await fetch(`${live.url}/api/feedback/${fb.request.id}/accept`, {
      method: "POST",
    });

    // Manual copy-for-chat submission enters timeout immediately and persists manual: true.
    const manualFb = await fetch(live.url + "/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        screenId: sample.id,
        nodeId: "title",
        prompt: "Manual request",
        manual: true,
      }),
    }).then((r) => r.json());
    assert.equal(manualFb.request.status, "timeout");
    assert.equal(manualFb.request.manual, true);
    const manualState = await fetch(live.url + "/api/state").then((r) => r.json());
    assert.equal(manualState.activeRequest.manual, true);
    await fetch(`${live.url}/api/feedback/${manualFb.request.id}/cancel`, {
      method: "POST",
    });

    // Invalid --poll-ms must fail fast instead of firing with NaN.
    for (const bad of ["abc", "-5"]) {
      const res = spawnSync(
        process.execPath,
        [resolve("dist/duka.mjs"), "live-wait", "--url", live.url, "--poll-ms", bad],
        { cwd, encoding: "utf8" },
      );
      assert.notEqual(res.status, 0);
      assert.match(res.stderr, /Invalid poll interval/);
    }

    // The request panel owns generation status. Keep connection state out of the header.
    const liveHtml = await fetch(live.url + "/").then((r) => r.text());
    assert.doesNotMatch(liveHtml, /agent-pill|agent ready/);
    assert.match(liveHtml, /id="gen-title"[^>]+role="status"/);
    assert.match(liveHtml, /id="gen-variants"/);
    assert.match(liveHtml, /Ready to copy/);
    assert.doesNotMatch(liveHtml, /font-family:Geist/);
  } finally {
    await live.stop();
  }
});

test("live-wait defers timeout while an ack request is in flight", async (t) => {
  const { createServer } = await import("node:http");
  const { dir } = workspace(t);
  const cwd = resolve(dir, "..");
  let sseRes = null;
  const reqObj = {
    id: "req-slow-ack",
    screenId: "home",
    screenName: "Home",
    nodeId: "title",
    nodeName: "Title",
    prompt: "Check slow ack",
    quickEffects: [],
    sketches: [],
    manual: false,
    status: "queued",
  };
  const mock = createServer((req, res) => {
    if (req.url === "/api/agent/events") {
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      res.write(`event: connected\ndata: ${JSON.stringify({ pending: null })}\n\n`);
      sseRes = res;
      setTimeout(() => {
        res.write(`event: feedback-created\ndata: ${JSON.stringify(reqObj)}\n\n`);
      }, 30);
      return;
    }
    if (req.url === "/api/agent/ack" && req.method === "POST") {
      req.resume();
      req.on("end", () => {
        setTimeout(() => {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              ok: true,
              claimed: true,
              request: { ...reqObj, status: "generating" },
            }),
          );
        }, 260);
      });
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise((r) => mock.listen(0, "127.0.0.1", r));
  const port = mock.address().port;
  try {
    const proc = spawn(
      process.execPath,
      [
        resolve("dist/duka.mjs"),
        "live-wait",
        "--url",
        `http://127.0.0.1:${port}`,
        "--timeout",
        "0.12",
      ],
      { cwd, stdio: ["ignore", "pipe", "pipe"] },
    );
    let out = "";
    let err = "";
    proc.stdout.on("data", (c) => (out += c.toString()));
    proc.stderr.on("data", (c) => (err += c.toString()));
    const code = await new Promise((r) => proc.once("exit", r));
    assert.equal(code, 0, err);
    const lines = out.trim().split("\n").filter(Boolean);
    assert.equal(lines.length, 1, `expected single JSON event, got: ${out}`);
    const evt = JSON.parse(lines[0]);
    assert.equal(evt.event, "feedback");
    assert.equal(evt.request.id, "req-slow-ack");
    assert.equal(evt.request.status, "generating");
  } finally {
    try {
      sseRes?.end();
    } catch {}
    await new Promise((r) => mock.close(r));
  }
});

test("long pickup identifiers wrap without overflowing fixed artwork", (t) => {
  const { run } = workspace(t);
  run("edit", {
    ...sample,
    operations: [
      ...sample.operations,
      update("title", {
        content: "NordwestlichesStadtteilbibliotheksNebeneingang",
        width: 180, height: 110, fontSize: 22, lineHeight: 1.25,
      }),
    ],
  });
  const { audit } = run("read", { id: sample.id });
  assert.ok(!audit.geometry.some((hint) => hint.id === "title" && hint.type === "text-overflow"));
});

test("bundled regular and bold type render with visibly different weights", async (t) => {
  const { createCanvas, loadImage } = await import("@napi-rs/canvas");
  const { run, dir } = workspace(t);
  run("edit", {
    ...sample,
    operations: [
      ...sample.operations,
      update("title", { content: "Next departures", fontWeight: 400 }),
      {
        op: "insert",
        parentId: "screen",
        node: { ...sample.operations[1].node, id: "bold", y: 156, content: "Next departures", fontWeight: 700 },
      },
    ],
  });
  const image = await loadImage(join(dir, "previews", "screens", sample.id + ".png"));
  const ctx = createCanvas(image.width, image.height).getContext("2d");
  ctx.drawImage(image, 0, 0);
  const darkPixels = (y) => ctx.getImageData(64, y, 700, 70).data
    .filter((channel, index) => index % 4 === 0 && channel < 128).length;
  assert.ok(darkPixels(156) > darkPixels(56) * 1.15);
});

test("live feedback keeps each note and restores a version without moving its approval", async (t) => {
  const { run, dir } = workspace(t);
  run("edit", sample);
  const original = run("read", { id: sample.id });
  const live = await startLive(resolve(dir, ".."));
  try {
    const post = (path, body = {}) => fetch(live.url + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const state = () => fetch(live.url + "/api/state").then((response) => response.json());

    const invalid = await post("/api/feedback", {
      screenId: sample.id,
      targets: [{ nodeId: "missing", note: "Not on the screen" }],
    });
    assert.equal(invalid.status, 400);
    const targets = [
      { nodeId: "title", note: "Shorten this heading" },
      { targetRegion: { x: 20, y: 145, width: 220, height: 90 }, note: "Add a status signal" },
      { targetRegion: { x: 480, y: 320, width: 180, height: 90 }, note: "Leave space for two actions" },
    ];
    const feedback = await post("/api/feedback", { screenId: sample.id, targets, manual: true });
    assert.equal(feedback.status, 201);
    const { request } = await feedback.json();
    const { request: pending } = await fetch(live.url + "/api/agent/pending").then((response) => response.json());
    assert.deepEqual(pending.targets.map((target) => target.note), targets.map((target) => target.note));
    assert.deepEqual(pending.targets[1].targetRegion, targets[1].targetRegion);
    assert.equal(pending.nodeId, "title");

    run("edit", { id: sample.id, base: 1, operations: [update("title", { content: "Projects" })] });
    assert.equal((await state()).activeRequest.status, "review");
    assert.equal((await post(`/api/feedback/${request.id}/accept`)).status, 200);
    const accepted = run("read", { id: sample.id });
    run("approve", { id: sample.id, base: run("list").revision, version: 2, sha256: accepted.sha256 });
    assert.deepEqual((await state()).undoScreens, [sample.id]);
    assert.equal((await post("/api/feedback/undo", { screenId: sample.id })).status, 200);
    const restored = run("read", { id: sample.id });
    assert.equal(restored.version, 3);
    assert.equal(restored.sha256, original.sha256);
    assert.equal(run("approved", { id: sample.id }).sha256, accepted.sha256);
    assert.deepEqual((await state()).undoScreens, []);
    assert.equal((await post("/api/feedback/undo", { screenId: sample.id })).status, 404);

    const second = await post("/api/feedback", { screenId: sample.id, targets, manual: true });
    const secondRequest = (await second.json()).request;
    const editTitle = (content) => run("edit", {
      id: sample.id,
      base: run("list").revision,
      operations: [update("title", { content })],
    });
    editTitle("Projects this week");
    assert.equal((await state()).activeRequest.status, "review");
    assert.equal((await post(`/api/feedback/${secondRequest.id}/accept`)).status, 200);
    editTitle("New work from another editor");
    assert.deepEqual((await state()).undoScreens, []);
    assert.equal((await post("/api/feedback/undo", { screenId: sample.id })).status, 409);
    assert.equal(run("read", { id: sample.id }).document.nodes.title.content, "New work from another editor");
  } finally {
    await live.stop();
  }
});

test("live server accepts targetRegion without nodeId, validates variants 1..4, and forwards them to live-wait", async (t) => {
  const { run, dir } = workspace(t);
  const cwd = resolve(dir, "..");
  run("edit", sample);

  const live = await startLive(cwd, ["--ack-timeout", "5000"]);
  try {
    // Missing both nodeId and targetRegion -> 400.
    const missing = await fetch(live.url + "/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ screenId: sample.id, prompt: "No target" }),
    });
    assert.equal(missing.status, 400);

    // Invalid targetRegion -> 400.
    for (const badRegion of [
      "nope",
      { x: 10, y: 10, width: 0, height: 20 },
      { x: 10, y: 10, width: -5, height: 20 },
      { x: 99999, y: 99999, width: 50, height: 50 },
    ]) {
      const res = await fetch(live.url + "/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          screenId: sample.id,
          targetRegion: badRegion,
          prompt: "Bad region",
        }),
      });
      assert.equal(res.status, 400, `expected 400 for ${JSON.stringify(badRegion)}`);
    }

    // Invalid variants -> 400.
    for (const badVariants of [0, 5, -1, 1.5, "2", true]) {
      const res = await fetch(live.url + "/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          screenId: sample.id,
          nodeId: "title",
          variants: badVariants,
          prompt: "Bad variants",
        }),
      });
      assert.equal(res.status, 400, `expected 400 for variants=${JSON.stringify(badVariants)}`);
    }

    // Start live-wait and submit a pure region request (no nodeId) with variants=3.
    const waitProc = spawn(
      process.execPath,
      [resolve("dist/duka.mjs"), "live-wait", "--timeout", "3"],
      { cwd, stdio: ["ignore", "pipe", "pipe"] },
    );
    let waitOut = "";
    let waitErr = "";
    waitProc.stdout.on("data", (c) => (waitOut += c.toString()));
    waitProc.stderr.on("data", (c) => (waitErr += c.toString()));
    const waitDone = new Promise((r) => waitProc.once("exit", (code) => r(code)));

    for (let i = 0; i < 40; i++) {
      const s = await fetch(live.url + "/api/state").then((r) => r.json());
      if (s.agentConnected) break;
      await new Promise((r) => setTimeout(r, 50));
    }

    const fbRes = await fetch(live.url + "/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        screenId: sample.id,
        nodeId: null,
        targetRegion: { x: 24, y: 30, width: 120, height: 48 },
        nodeIds: ["title"],
        variants: 3,
        prompt: "Explore 3 compact header styles",
        sketches: [{ id: 1, points: [[24, 30], [144, 78]], bounds: { x: 24, y: 30, width: 120, height: 48 } }],
      }),
    });
    assert.equal(fbRes.status, 201);
    const { request } = await fbRes.json();
    assert.equal(request.nodeId, null);
    assert.deepEqual(request.targetRegion, { x: 24, y: 30, width: 120, height: 48 });
    assert.deepEqual(request.nodeIds, ["title"]);
    assert.equal(request.variants, 3);

    const code = await waitDone;
    assert.equal(code, 0, waitErr);
    const evt = JSON.parse(waitOut.trim());
    assert.equal(evt.event, "feedback");
    assert.equal(evt.request.nodeId, null);
    assert.deepEqual(evt.request.targetRegion, { x: 24, y: 30, width: 120, height: 48 });
    assert.deepEqual(evt.request.nodeIds, ["title"]);
    assert.equal(evt.request.variants, 3);
    assert.match(evt.structuredRequest, /Target region: x=24, y=30, width=120, height=48/);
    assert.match(evt.structuredRequest, /Captured elements: title/);
    assert.match(evt.structuredRequest, /Variants: 3/);
    assert.match(evt.structuredRequest, new RegExp(`Request ID: ${request.id}`));
    assert.match(evt.structuredRequest, /live-complete/);
    assert.doesNotMatch(evt.structuredRequest, /Element: screen/);

    // Check HTML structure: bottom dock with variants 1..4 slider and mode buttons, not in topbar.
    const html = await fetch(live.url + "/").then((r) => r.text());
    assert.match(html, /id="tool-dock"/);
    assert.match(html, /id="variant-group"/);
    assert.match(html, /id="variant-slider"[^>]*type="range"[^>]*min="1"[^>]*max="4"/);
    assert.match(html, /id="review-variants"/);
    assert.match(html, /id="review-all-btn"/);
    const headerMatch = html.match(/<header class="topbar">[\s\S]*?<\/header>/);
    assert.ok(headerMatch);
    assert.doesNotMatch(headerMatch[0], /id="mode-select"/);
    assert.doesNotMatch(headerMatch[0], /id="mode-sketch"/);

    await fetch(`${live.url}/api/feedback/${request.id}/cancel`, { method: "POST" });
  } finally {
    await live.stop();
  }
});

test("live multi-variant review stages temp files in liveDir, switches V1..V3, persists Accept, restores Discard, and falls back for 1 variant", async (t) => {
  const { run, dir } = workspace(t);
  const cwd = resolve(dir, "..");
  run("edit", sample);

  const screenFile = join(dir, `screens/${sample.id}.duka`);
  const baseDoc = run("read", { id: sample.id }).document;
  const makeVariantDoc = (text) => {
    const copy = structuredClone(baseDoc);
    copy.nodes.title.content = text;
    return copy;
  };

  const live = await startLive(cwd, ["--ack-timeout", "5000"]);
  try {
    // 1. Cycle: 3 variants -> switch to V2 -> Accept persists V2 and cleans up temp dir.
    const beforeAcceptBytes = readFileSync(screenFile);
    const fb1 = await fetch(live.url + "/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        screenId: sample.id,
        targetRegion: { x: 10, y: 10, width: 100, height: 40 },
        variants: 3,
        prompt: "Try 3 title variants",
      }),
    }).then((r) => r.json());
    const reqId1 = fb1.request.id;

    await fetch(live.url + "/api/agent/ack", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ requestId: reqId1 }),
    });

    // Invalid complete payloads must return 400 and leave no temp folder.
    const badPath = await fetch(live.url + "/api/agent/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        requestId: reqId1,
        variants: [{ path: "../outside.duka" }],
      }),
    });
    assert.equal(badPath.status, 400);
    assert.equal(existsSync(join(dir, "live/variants", reqId1)), false);

    const tooMany = await fetch(live.url + "/api/agent/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        requestId: reqId1,
        variants: [1, 2, 3, 4, 5].map((n) => ({ document: makeVariantDoc(`V${n}`) })),
      }),
    });
    assert.equal(tooMany.status, 400);

    // Complete via live-complete stdin with 3 variants.
    const comp = spawnSync(
      process.execPath,
      [resolve("dist/duka.mjs"), "live-complete", "-"],
      {
        cwd,
        input: JSON.stringify({
          requestId: reqId1,
          summary: "Three title options",
          variants: [
            { id: "v1", summary: "Option one", document: makeVariantDoc("Alpha") },
            { id: "v2", summary: "Option two", document: makeVariantDoc("Beta") },
            { id: "v3", summary: "Option three", document: makeVariantDoc("Gamma") },
          ],
        }),
        encoding: "utf8",
      },
    );
    assert.equal(comp.status, 0, comp.stderr);
    const compData = JSON.parse(comp.stdout);
    assert.equal(compData.request.status, "review");
    assert.equal(compData.request.reviewVariants.length, 3);

    // Temp files live under .duka/live/variants/<reqId1>/; main .duka screen is untouched!
    assert.ok(existsSync(join(dir, "live/variants", reqId1, "v1.duka")));
    assert.ok(existsSync(join(dir, "live/variants", reqId1, "v2.duka")));
    assert.ok(existsSync(join(dir, "live/variants", reqId1, "v3.duka")));
    assert.equal(Buffer.compare(beforeAcceptBytes, readFileSync(screenFile)), 0);

    // Browser state includes svgDataUrl for all 3 variants.
    const stReview = await fetch(live.url + "/api/state").then((r) => r.json());
    assert.equal(stReview.activeRequest.activeVariantIndex, 0);
    assert.equal(stReview.activeRequest.reviewVariants.length, 3);
    assert.match(stReview.activeRequest.reviewVariants[1].svgDataUrl, /^data:image\/svg\+xml;base64,/);

    // Switch to V2 (index 1).
    const sw = await fetch(`${live.url}/api/feedback/${reqId1}/variant`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ index: 1 }),
    });
    assert.equal(sw.status, 200);
    assert.equal((await sw.json()).activeVariantIndex, 1);

    // Accept active variant (V2 -> "Beta").
    const acc = await fetch(`${live.url}/api/feedback/${reqId1}/accept`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    }).then((r) => r.json());
    assert.equal(acc.status, "accepted");
    assert.equal(acc.activeVariantIndex, 1);
    assert.equal(run("read", { id: sample.id }).document.nodes.title.content, "Beta");
    assert.equal(existsSync(join(dir, "live/variants", reqId1)), false);

    // 2. Cycle: variants=2 with intermediate disk edit (must NOT auto-enter review) -> Discard restores exact bytes.
    const beforeDiscardBytes = readFileSync(screenFile);
    const fb2 = await fetch(live.url + "/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        screenId: sample.id,
        targetRegion: { x: 10, y: 10, width: 100, height: 40 },
        variants: 2,
        prompt: "Try 2 variants and discard",
      }),
    }).then((r) => r.json());
    const reqId2 = fb2.request.id;
    await fetch(live.url + "/api/agent/ack", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ requestId: reqId2 }),
    });

    const initial = await fetch(live.url + "/api/state").then((r) => r.json());
    const revBeforeEdit = run("list").revision;
    run("edit", {
      id: sample.id,
      base: revBeforeEdit,
      operations: [
        update("screen", { height: 820 }),
        update("title", { content: "Intermediate", y: 180 }),
      ],
    });
    const stMid = await fetch(live.url + "/api/state").then((r) => r.json());
    assert.equal(stMid.activeRequest.status, "generating", "variants > 1 must wait for complete");
    assert.ok(stMid.revision > initial.revision);
    assert.deepEqual(stMid.views, initial.views, "intermediate edits must not move the preview");
    assert.equal(stMid.activeRequest.submittedView, undefined);

    await fetch(live.url + "/api/agent/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        requestId: reqId2,
        variants: [
          { document: makeVariantDoc("Draft A") },
          { document: makeVariantDoc("Draft B") },
        ],
      }),
    });
    assert.ok(existsSync(join(dir, "live/variants", reqId2, "v1.duka")));

    const disc = await fetch(`${live.url}/api/feedback/${reqId2}/discard`, {
      method: "POST",
    }).then((r) => r.json());
    assert.equal(disc.status, "discarded");
    assert.equal(Buffer.compare(beforeDiscardBytes, readFileSync(screenFile)), 0);
    assert.equal(existsSync(join(dir, "live/variants", reqId2)), false);

    // 3. Cycle: requested variants=3, agent delivers only 1 -> single-review fallback, Accept persists.
    const fb3 = await fetch(live.url + "/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        screenId: sample.id,
        targetRegion: { x: 10, y: 10, width: 100, height: 40 },
        variants: 3,
        prompt: "Only one delivered",
      }),
    }).then((r) => r.json());
    const reqId3 = fb3.request.id;
    const comp3 = await fetch(live.url + "/api/agent/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        requestId: reqId3,
        variants: [{ summary: "Only option", document: makeVariantDoc("Solo") }],
      }),
    }).then((r) => r.json());
    assert.equal(comp3.request.status, "review");
    assert.equal(comp3.request.reviewVariants.length, 1);

    await fetch(`${live.url}/api/feedback/${reqId3}/accept`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    assert.equal(run("read", { id: sample.id }).document.nodes.title.content, "Solo");
    assert.equal(existsSync(join(dir, "live/variants", reqId3)), false);
  } finally {
    await live.stop();
  }
});

test("live server review fixes: negative targetRegion clipping, variant path safety, atomic staging, and accept concurrency", async (t) => {
  const { request: httpRequest } = await import("node:http");
  const { run, dir } = workspace(t);
  const cwd = resolve(dir, "..");
  run("edit", sample);

  const baseDoc = run("read", { id: sample.id }).document;
  const makeVariantDoc = (text) => {
    const copy = structuredClone(baseDoc);
    copy.nodes.title.content = text;
    return copy;
  };

  const live = await startLive(cwd, ["--ack-timeout", "5000"]);
  try {
    // 1. Negative targetRegion: completely outside -> 400; partially outside -> clipped.
    for (const bad of [
      { x: -50, y: 10, width: 20, height: 20 },
      { x: 10, y: -50, width: 20, height: 20 },
    ]) {
      const res = await fetch(live.url + "/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ screenId: sample.id, targetRegion: bad, prompt: "Out" }),
      });
      assert.equal(res.status, 400);
    }
    const clippedRes = await fetch(live.url + "/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        screenId: sample.id,
        targetRegion: { x: -10, y: -5, width: 30, height: 25 },
        variants: 2,
        prompt: "Clipped",
      }),
    });
    assert.equal(clippedRes.status, 201);
    const { request: req1 } = await clippedRes.json();
    assert.deepEqual(req1.targetRegion, { x: 0, y: 0, width: 20, height: 20 });

    // 2. Variant path safety: directories, symlinks outside .duka, symlinked dirs, and oversized files -> 400.
    const outsideDir = join(cwd, "outside");
    mkdirSync(outsideDir, { recursive: true });
    const outsideFile = join(outsideDir, "ext.duka");
    writeFileSync(outsideFile, JSON.stringify(makeVariantDoc("External")));
    symlinkSync(outsideFile, join(dir, "live/link.duka"));
    symlinkSync(outsideDir, join(dir, "live/linkdir"));
    const hugeFile = join(dir, "live/huge.duka");
    writeFileSync(hugeFile, Buffer.alloc(8 * 1024 * 1024 + 1));

    for (const badPath of [
      ".duka",
      ".duka/live",
      ".duka/live/link.duka",
      ".duka/live/linkdir/ext.duka",
      ".duka/live/huge.duka",
    ]) {
      const res = await fetch(live.url + "/api/agent/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId: req1.id, variants: [{ path: badPath }] }),
      });
      assert.equal(res.status, 400, `expected 400 for path=${badPath}`);
    }
    rmSync(hugeFile, { force: true });

    // 3. Atomic staging: failed second complete keeps active variants; reusing own reqDir path succeeds.
    const okComp = await fetch(live.url + "/api/agent/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        requestId: req1.id,
        variants: [
          { document: makeVariantDoc("Alpha") },
          { document: makeVariantDoc("Beta") },
        ],
      }),
    });
    assert.equal(okComp.status, 200);

    const badRetry = await fetch(live.url + "/api/agent/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        requestId: req1.id,
        variants: [{ path: "../does-not-exist.duka" }],
      }),
    });
    assert.equal(badRetry.status, 400);
    assert.ok(existsSync(join(dir, "live/variants", req1.id, "v1.duka")));
    assert.ok(existsSync(join(dir, "live/variants", req1.id, "v2.duka")));
    const leftovers = readdirSync(join(dir, "live/variants")).filter(
      (n) => n.includes(".tmp-") || n.includes(".old-"),
    );
    assert.deepEqual(leftovers, []);

    const selfReuse = await fetch(live.url + "/api/agent/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        requestId: req1.id,
        variants: [{ path: `.duka/live/variants/${req1.id}/v2.duka` }],
      }),
    });
    assert.equal(selfReuse.status, 200);

    // 4a. While accept is in flight (blocked on .lock), cancel/variant/complete/accept return 409.
    const revBeforeAccept = run("list").revision;
    const lockFile = join(dir, ".lock");
    writeFileSync(lockFile, "99999");
    let accept1Promise;
    try {
      accept1Promise = fetch(`${live.url}/api/feedback/${req1.id}/accept`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      await new Promise((r) => setTimeout(r, 120));
      const [cRes, vRes, compRes, a2Res] = await Promise.all([
        fetch(`${live.url}/api/feedback/${req1.id}/cancel`, { method: "POST" }),
        fetch(`${live.url}/api/feedback/${req1.id}/variant`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ index: 0 }),
        }),
        fetch(`${live.url}/api/agent/complete`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ requestId: req1.id, summary: "Late" }),
        }),
        fetch(`${live.url}/api/feedback/${req1.id}/accept`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        }),
      ]);
      assert.equal(cRes.status, 409);
      assert.equal(vRes.status, 409);
      assert.equal(compRes.status, 409);
      assert.equal(a2Res.status, 409);
    } finally {
      if (existsSync(lockFile)) unlinkSync(lockFile);
    }
    const accept1Res = await accept1Promise;
    assert.equal(accept1Res.status, 200);
    assert.equal(run("read", { id: sample.id }).document.nodes.title.content, "Beta");
    assert.equal(run("list").revision, revBeforeAccept + 1);

    // 4b. Race around await readJsonBody(req): slow accept loses to concurrent accept without double-publish or 500.
    const fb2 = await fetch(live.url + "/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        screenId: sample.id,
        nodeId: "title",
        variants: 2,
        prompt: "Race accept",
      }),
    }).then((r) => r.json());
    await fetch(live.url + "/api/agent/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        requestId: fb2.request.id,
        variants: [
          { document: makeVariantDoc("Race1") },
          { document: makeVariantDoc("Race2") },
        ],
      }),
    });
    const revBeforeRace = run("list").revision;
    const urlObj = new URL(`${live.url}/api/feedback/${fb2.request.id}/accept`);
    const slowAccept = new Promise((resolveStatus, rejectStatus) => {
      const r = httpRequest(
        {
          hostname: urlObj.hostname,
          port: urlObj.port,
          path: urlObj.pathname,
          method: "POST",
          headers: { "Content-Type": "application/json", "Content-Length": "2" },
        },
        (res) => {
          res.resume();
          res.on("end", () => resolveStatus(res.statusCode));
        },
      );
      r.on("error", rejectStatus);
      r.write("{");
      setTimeout(() => r.end("}"), 150);
    });
    await new Promise((r) => setTimeout(r, 30));
    const fastAccept = await fetch(`${live.url}/api/feedback/${fb2.request.id}/accept`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    assert.equal(fastAccept.status, 200);
    const slowStatus = await slowAccept;
    assert.ok(slowStatus === 404 || slowStatus === 409, `expected 404/409, got ${slowStatus}`);
    assert.equal(run("list").revision, revBeforeRace + 1);

    // 5. HTML checks: multi-variant Copy for chat hint & variant-switch error preserved after finally.
    const html = await fetch(live.url + "/").then((r) => r.text());
    assert.match(html, /Request ID:/);
    assert.match(html, /finish via live-complete/);
    assert.match(html, /if \(errorMessage\) hintEl\.textContent = errorMessage;/);
  } finally {
    await live.stop();
  }
});

test("live server exposes beforeView only with includeVariantMedia for 1 and multi variants, and serves Scope v3 compare/dock UI", async (t) => {
  const { run, dir } = workspace(t);
  const cwd = resolve(dir, "..");
  run("edit", sample);

  const baseDoc = run("read", { id: sample.id }).document;
  const makeVariantDoc = (text) => {
    const copy = structuredClone(baseDoc);
    copy.nodes.title.content = text;
    return copy;
  };

  const live = await startLive(cwd, ["--ack-timeout", "5000"]);
  try {
    // 1. Single-variant flow: beforeView in /api/state, omitted from POST response, pending.json, agent endpoints, and live-wait SSE.
    const waitProc = spawn(
      process.execPath,
      [resolve("dist/duka.mjs"), "live-wait", "--timeout", "3"],
      { cwd, stdio: ["ignore", "pipe", "pipe"] },
    );
    let waitOut = "";
    waitProc.stdout.on("data", (c) => (waitOut += c.toString()));
    const waitDone = new Promise((r) => waitProc.once("exit", (code) => r(code)));
    for (let i = 0; i < 40; i++) {
      const s = await fetch(live.url + "/api/state").then((r) => r.json());
      if (s.agentConnected) break;
      await new Promise((r) => setTimeout(r, 50));
    }

    const fb1Res = await fetch(live.url + "/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        screenId: sample.id,
        nodeId: "title",
        variants: 1,
        prompt: "Single variant compare test",
      }),
    });
    assert.equal(fb1Res.status, 201);
    const fb1 = await fb1Res.json();
    assert.equal("beforeView" in fb1.request, false, "POST /api/feedback must omit beforeView");

    const pendingFile = JSON.parse(readFileSync(join(dir, "live/pending.json"), "utf8"));
    assert.equal("beforeView" in pendingFile, false, "pending.json must omit beforeView");

    const waitCode = await waitDone;
    assert.equal(waitCode, 0);
    const waitEvt = JSON.parse(waitOut.trim());
    assert.equal("beforeView" in waitEvt.request, false, "live-wait SSE event must omit beforeView");

    const state1 = await fetch(live.url + "/api/state").then((r) => r.json());
    assert.ok(state1.activeRequest.beforeView, "GET /api/state must include beforeView");
    assert.match(state1.activeRequest.beforeView.svgDataUrl, /^data:image\/svg\+xml;base64,/);
    const baseView = state1.views.find((v) => v.id === sample.id);
    assert.equal(state1.activeRequest.beforeView.width, baseView.width);
    assert.equal(state1.activeRequest.beforeView.height, baseView.height);

    // Edit screen -> review keeps original beforeView distinct from updated view.
    const revBefore = run("list").revision;
    run("edit", {
      id: sample.id,
      base: revBefore,
      operations: [update("title", { content: "Updated Once" })],
    });
    let state1Review = null;
    for (let i = 0; i < 30; i++) {
      const s = await fetch(live.url + "/api/state").then((r) => r.json());
      if (s.activeRequest?.status === "review") {
        state1Review = s;
        break;
      }
      await new Promise((r) => setTimeout(r, 80));
    }
    assert.ok(state1Review, "expected single-variant review state");
    assert.equal(
      state1Review.activeRequest.beforeView.svgDataUrl,
      state1.activeRequest.beforeView.svgDataUrl,
    );
    const updatedView = state1Review.views.find((v) => v.id === sample.id);
    assert.notEqual(state1Review.activeRequest.beforeView.svgDataUrl, updatedView.svgDataUrl);

    await fetch(`${live.url}/api/feedback/${fb1.request.id}/discard`, { method: "POST" });

    // 2. Multi-variant flow: beforeView also included in /api/state and omitted from /api/agent/complete response.
    const fb2 = await fetch(live.url + "/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        screenId: sample.id,
        nodeId: "title",
        variants: 2,
        prompt: "Multi variant compare test",
      }),
    }).then((r) => r.json());
    const comp2 = await fetch(live.url + "/api/agent/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        requestId: fb2.request.id,
        variants: [
          { document: makeVariantDoc("Var A") },
          { document: makeVariantDoc("Var B") },
        ],
      }),
    }).then((r) => r.json());
    assert.equal("beforeView" in comp2.request, false, "complete response must omit beforeView");

    const state2 = await fetch(live.url + "/api/state").then((r) => r.json());
    assert.ok(state2.activeRequest.beforeView?.svgDataUrl);
    assert.equal(state2.activeRequest.reviewVariants.length, 2);
    assert.notEqual(
      state2.activeRequest.beforeView.svgDataUrl,
      state2.activeRequest.reviewVariants[0].svgDataUrl,
    );

    await fetch(`${live.url}/api/feedback/${fb2.request.id}/cancel`, { method: "POST" });

    // 3. Unified live infinite canvas HTML checks.
    const html = await fetch(live.url + "/").then((r) => r.text());
    assert.match(html, /<body class="is-canvas">/);
    assert.match(html, /id="canvas-view"/);
    assert.match(html, /id="views-panel"[^>]*hidden/);
    assert.match(html, /id="canvas-minimap"/);
    assert.doesNotMatch(html, /id="btn-open-view"/);
    assert.doesNotMatch(html, /will-change:transform/);
    assert.doesNotMatch(html, /scale\(\$\{zoom\}\)/);
    assert.match(html, /id="project-chat"[^>]*aria-label="Project chat"/);
    assert.match(html, /id="prompt-input"[^>]*aria-controls="mention-options"/);
    assert.match(html, /id="mention-options"[^>]*role="listbox"/);
    assert.doesNotMatch(html, /id="target-list"|id="saved-target-markers"|id="selection-box"/);
    assert.match(html, /id="variant-slider"/);
    assert.match(html, /id="review-all-btn"/);
    assert.match(html, /id="compare-layer"/);
    assert.match(html, /id="compare-handle"[^>]*role="slider"/);
    assert.match(html, /id="review-compare-btn"/);
    assert.match(html, /Pick a variant or Discard/);
    assert.match(html, /Hold Shift to pass through dock/);
    assert.match(html, /Hold Shift to pass through bar/);
    assert.match(html, /Shift active: pass-through/);
    assert.match(html, /visibilitychange/);
    assert.match(html, /isTextInputFocused/);
    assert.match(html, /function hasBeforeView/);
    assert.match(html, /\.compare-before-clip\s*\{[^}]*background:var\(--bg-white\)/);
    assert.match(html, /event\.preventDefault\(\);\s*compareHandle\.focus\(\{\s*preventScroll:\s*true\s*\}\);/);
    assert.doesNotMatch(html, /reviewViewingOriginal\s*=\s*false;\s*selectReviewVariant\(i\);/);
    assert.match(
      html,
      /await apiPost\(`\/api\/feedback\/\$\{encodeURIComponent\(req\.id\)\}\/variant`,\s*\{\s*index\s*\}\);[\s\S]{0,160}reviewViewingOriginal\s*=\s*false;/,
    );
  } finally {
    await live.stop();
  }
});

test("project chat retains inline references, legacy context, outcomes, and dock side across a restart", async (t) => {
  const { run, dir } = workspace(t);
  const cwd = resolve(dir, "..");
  run("edit", sample);
  const baseDoc = run("read", { id: sample.id }).document;
  const makeVariantDoc = (text) => {
    const copy = structuredClone(baseDoc);
    copy.nodes.title.content = text;
    return copy;
  };
  let live = await startLive(cwd);
  const post = (path, body) => fetch(live.url + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  try {
    assert.equal((await post("/api/chat/side", { side: "top" })).status, 400);
    assert.equal((await post("/api/chat/side", { side: "left" })).status, 200);
    const inlinePrompt = "Give @title more room and align @region with the heading.";
    const markedFeedback = {
      screenId: sample.id, variants: 3, prompt: inlinePrompt, manual: true,
      targets: [
        { nodeId: "title", mention: "@title" },
        { targetRegion: { x: 10, y: 30, width: 40, height: 50 }, mention: "@region" },
      ],
    };
    const duplicate = await post("/api/feedback", {
      ...markedFeedback,
      targets: [markedFeedback.targets[0], { ...markedFeedback.targets[1], mention: "@title" }],
    });
    assert.equal(duplicate.status, 400);
    const feedback = await post("/api/feedback", markedFeedback);
    assert.equal(feedback.status, 201);
    const { request } = await feedback.json();
    assert.equal(request.prompt, inlinePrompt);
    assert.deepEqual(request.targets.map(({ mention }) => mention), ["@title", "@region"]);
    assert.equal((await post("/api/agent/question", {
      requestId: request.id, question: "Keep the colors?",
    })).status, 200);
    assert.equal((await post(`/api/feedback/${request.id}/answer`, {
      answer: "Yes", manual: true,
    })).status, 200);
    assert.equal((await post("/api/agent/complete", {
      requestId: request.id, summary: "Three spacing options",
      variants: ["A", "B", "C"].map((name) => ({ document: makeVariantDoc(name) })),
    })).status, 200);
    assert.equal((await post(`/api/feedback/${request.id}/accept`, { variantIndex: 1 })).status, 200);
    await live.stop();
    live = await startLive(cwd);
    const { activeRequest, chat } = await fetch(live.url + "/api/state").then((r) => r.json());
    assert.equal(activeRequest, null);
    assert.equal(chat.side, "left");
    const [entry] = chat.history;
    assert.equal(entry.id, request.id);
    assert.equal(entry.variants, 3);
    assert.equal(entry.status, "accepted");
    assert.equal(entry.summary, "Three spacing options");
    assert.equal(entry.qaHistory[0].answer, "Yes");
    assert.equal(entry.prompt, inlinePrompt);
    assert.deepEqual(entry.targets.map(({ mention }) => mention), ["@title", "@region"]);
    assert.equal(entry.targets[0].nodeId, "title");
    assert.deepEqual(entry.targets[1].targetRegion, { x: 10, y: 30, width: 40, height: 50 });
    const legacy = await post("/api/feedback", {
      screenId: sample.id, manual: true, targets: [{ nodeId: "title", note: "Keep it on one line" }],
    });
    assert.equal(legacy.status, 201);
    const { request: legacyRequest } = await legacy.json();
    assert.equal((await post(`/api/feedback/${legacyRequest.id}/cancel`, {})).status, 200);
    const legacyChat = await fetch(live.url + "/api/state").then((response) => response.json());
    assert.equal(legacyChat.chat.history.at(-1).targets[0].note, "Keep it on one line");
    const whole = await post("/api/feedback", {
      screenId: sample.id, wholeScreen: true, prompt: "Rebalance the composition", manual: true,
    });
    assert.equal(whole.status, 201);
    assert.equal((await whole.json()).request.wholeScreen, true);
  } finally {
    await live.stop();
  }
});

test("live-ask routes clarifying questions to web UI and resumes live-wait on reply, manual fallback, or disk edit", async (t) => {
  const { run, dir } = workspace(t);
  const cwd = resolve(dir, "..");
  run("edit", sample);

  const live = await startLive(cwd, ["--ack-timeout", "5000"]);
  const spawnWait = (args = []) => {
    const proc = spawn(
      process.execPath,
      [resolve("dist/duka.mjs"), "live-wait", ...args],
      { cwd, stdio: ["ignore", "pipe", "pipe"] },
    );
    let out = "";
    let err = "";
    proc.stdout.on("data", (c) => (out += c.toString()));
    proc.stderr.on("data", (c) => (err += c.toString()));
    const done = new Promise((resolveDone) => {
      proc.once("exit", (code) => resolveDone({ code, out, err }));
    });
    return { proc, done };
  };

  try {
    // 1. Create a feedback request and ack it.
    const fb = await fetch(live.url + "/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        screenId: sample.id,
        targetRegion: { x: 10, y: 10, width: 120, height: 80 },
        prompt: "Replace logo and update label",
      }),
    }).then((r) => r.json());
    const reqId = fb.request.id;

    // Answering before awaiting_input returns 409.
    const earlyAnswer = await fetch(
      `${live.url}/api/feedback/${reqId}/answer`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answer: "Too early" }),
      },
    );
    assert.equal(earlyAnswer.status, 409);

    await fetch(live.url + "/api/agent/ack", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ requestId: reqId }),
    });

    // Empty question is rejected with 400.
    const emptyAsk = await fetch(live.url + "/api/agent/question", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ requestId: reqId }),
    });
    assert.equal(emptyAsk.status, 400);

    // 2. Ask structured multi-question via CLI `live-ask -`.
    const asked = run("live-ask", {
      requestId: reqId,
      message: "I can't do the logo part yet: there's no logo file.",
      questions: [
        {
          id: "logo",
          label: "Logo",
          prompt: "Where did you put the SVG?",
          placeholder: "assets/logo.svg",
        },
        {
          id: "ondo",
          label: "ondo",
          prompt: "How should it read?",
          options: ["ondo under logo", "on-geo ondo"],
        },
      ],
    });
    assert.equal(asked.ok, true);
    assert.equal(asked.request.status, "awaiting_input");
    assert.equal(asked.question.questions.length, 2);
    assert.deepEqual(asked.question.questions[1].options, [
      "ondo under logo",
      "on-geo ondo",
    ]);

    // pending.json reflects awaiting_input and the question.
    const pending = JSON.parse(readFileSync(join(dir, "live", "pending.json"), "utf8"));
    assert.equal(pending.status, "awaiting_input");
    assert.equal(pending.question.id, asked.question.id);

    // 3. Connect live-wait while awaiting_input; it must NOT auto-ack it.
    const waiter = spawnWait(["--timeout", "5"]);
    for (let i = 0; i < 40; i++) {
      const s = await fetch(live.url + "/api/state").then((r) => r.json());
      if (s.agentConnected) break;
      await new Promise((r) => setTimeout(r, 50));
    }
    await new Promise((r) => setTimeout(r, 150));
    const stillWaiting = await fetch(live.url + "/api/state").then((r) => r.json());
    assert.equal(stillWaiting.activeRequest.status, "awaiting_input");

    // 4. Submit structured answers from the web UI; live-wait wakes up with feedback-answer.
    const answered = await fetch(`${live.url}/api/feedback/${reqId}/answer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        answers: [
          { id: "logo", value: "Saved at assets/on-geo-logo.svg" },
          { id: "ondo", value: "ondo under logo" },
        ],
      }),
    }).then((r) => r.json());
    assert.equal(answered.ok, true);
    assert.equal(answered.request.turn, 1);
    assert.equal(answered.request.question, null);
    assert.equal(answered.request.qaHistory.length, 1);
    assert.match(answered.answer.answer, /Logo: Saved at assets\/on-geo-logo\.svg/);
    assert.match(answered.answer.answer, /ondo: ondo under logo/);

    const waitRes = await waiter.done;
    assert.equal(waitRes.code, 0, waitRes.err);
    const evt = JSON.parse(waitRes.out.trim());
    assert.equal(evt.event, "feedback-answer");
    assert.equal(evt.request.id, reqId);
    assert.equal(evt.request.turn, 1);
    assert.equal(evt.request.status, "generating");
    assert.match(evt.answer.answer, /on-geo-logo\.svg/);
    assert.match(evt.structuredRequest, /Clarifications:/);
    assert.match(evt.structuredRequest, /Q1:/);
    assert.match(evt.structuredRequest, /A1:/);

    // 5. Follow-up unlabeled multi-question: partial reply keeps q2 identifier.
    run("live-ask", {
      requestId: reqId,
      questions: ["Where is the logo?", "Which label text?"],
    });
    const partialAns = await fetch(`${live.url}/api/feedback/${reqId}/answer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        answers: [{ id: "q2", value: "on-geo" }],
        manual: true,
      }),
    }).then((r) => r.json());
    assert.equal(partialAns.request.status, "timeout");
    assert.equal(partialAns.request.manual, true);
    assert.equal(partialAns.request.turn, 2);
    assert.equal(partialAns.request.qaHistory.length, 2);
    assert.match(partialAns.answer.answer, /q2: on-geo/);

    // 6. Ask again, then resolve via disk edit (user answered in chat instead of browser).
    run("live-ask", {
      requestId: reqId,
      question: "Any final tweak?",
    });
    const list = run("list");
    run("edit", {
      id: sample.id,
      base: list.revision,
      operations: [update("title", { content: "ondo updated" })],
    });
    let afterEdit;
    for (let i = 0; i < 40; i++) {
      afterEdit = await fetch(live.url + "/api/state").then((r) => r.json());
      if (afterEdit.activeRequest?.status === "review") break;
      await new Promise((r) => setTimeout(r, 50));
    }
    assert.equal(afterEdit.activeRequest.status, "review");
    assert.equal(afterEdit.activeRequest.question, null);

    // Asking when already in review returns 409.
    const askInReview = await fetch(live.url + "/api/agent/question", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ requestId: reqId, question: "Too late?" }),
    });
    assert.equal(askInReview.status, 409);

    await fetch(`${live.url}/api/feedback/${reqId}/accept`, { method: "POST" });

    // 7. HTML includes question panel and draft-preserving logic.
    const html = await fetch(live.url + "/").then((r) => r.text());
    assert.match(html, /id="panel-question"/);
    assert.match(html, /Needs input/);
    assert.match(html, /Agent needs your input/);
    assert.match(html, /renderedQuestionId/);
    assert.match(html, /async function submitQuestionAnswer/);
    assert.match(html, /\.feedback-panel\.is-question/);
    assert.match(html, /id="send-answer-btn"[^>]*>Send reply/);
  } finally {
    await live.stop();
  }
});

test("static overview.html ships infinite canvas, dock, views panel, minimap and strict offline tokens", (t) => {
  const { run, dir } = workspace(t);
  let res = run("edit", {
    base: 0,
    id: "desktop",
    operations: [...sample.operations, update("screen", { width: 1440, height: 900, name: "Today Desktop" })],
  });
  res = run("edit", {
    base: res.revision,
    id: "desktop",
    operations: [update("screen", { name: "Today Desktop" })],
  });
  run("edit", {
    base: res.revision,
    id: "mobile",
    operations: [...sample.operations, update("screen", { width: 390, height: 844, name: "Today Mobile" })],
  });

  const html = readFileSync(join(dir, "previews/overview.html"), "utf8");
  assert.match(html, /<body class="is-canvas">/);
  assert.match(html, /id="canvas-view"/);
  assert.match(html, /id="btn-mode-canvas"[^>]*>Canvas</);
  assert.match(html, /id="btn-mode-grid"[^>]*>Grid</);
  assert.match(html, /id="btn-views-toggle"/);
  assert.match(html, /id="views-panel"[^>]*hidden/);
  assert.match(html, /Views on canvas/);
  assert.match(html, /id="btn-tool-select"/);
  assert.match(html, /id="btn-tool-pan"/);
  assert.match(html, /id="btn-zoom-out"/);
  assert.match(html, /id="btn-zoom-pct"/);
  assert.match(html, /id="btn-zoom-in"/);
  assert.match(html, /id="btn-zoom-fit"/);
  assert.match(html, /id="btn-open-view"/);
  assert.match(html, /id="canvas-minimap"/);
  assert.doesNotMatch(html, /will-change:transform/);
  assert.doesNotMatch(html, /scale\(\$\{zoom\}\)/);
  assert.match(html, /<\/main>\s*<output id="zoom-announcement"/);
  assert.match(html, /data-version="v2"/);
  assert.match(html, /data-version="v1"/);
  assert.match(html, /--shadow-ambient:[^;]*#0F172A12/i);
  assert.match(html, /--shadow-panel:[^;]*#0F172A1A/i);
  assert.match(html, /--hairline-strong:#D1D5DB/i);
  assert.match(html, /default-src 'none'; img-src data:/);
  assert.doesNotMatch(html, /connect-src/);
  assert.doesNotMatch(html, /(?:src|href)="(?!data:)|url\(["']?(?:https?:|\/)/);

  const images = [...html.matchAll(/<img alt="" src="data:image\/svg\+xml;base64,([^"]+)"/g)];
  assert.equal(images.length, 2);

  const styleBlock = html.match(/<style>([\s\S]*?)<\/style>/)[1];
  const radii = [...styleBlock.matchAll(/border-radius\s*:\s*([^;}\n]+)/g)].map((m) => m[1].trim());
  for (const r of radii) {
    assert.ok(["0", "0px", "4px", "8px", "12px", "inherit"].includes(r), `unexpected border-radius: ${r}`);
  }
});

async function makeTestRaster(format = "png", width = 20, height = 10) {
  const { createCanvas } = await import("@napi-rs/canvas");
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");
  const third = Math.floor(width / 4);
  ctx.fillStyle = "#ff0000";
  ctx.fillRect(0, 0, third, height);
  ctx.fillStyle = "#00ff00";
  ctx.fillRect(third, 0, width - 2 * third, height);
  ctx.fillStyle = "#0000ff";
  ctx.fillRect(width - third, 0, third, height);
  const mime = "image/" + format;
  const buffer = canvas.toBuffer(mime);
  return {
    mime,
    buffer,
    dataUrl: `data:${mime};base64,${buffer.toString("base64")}`,
  };
}

test("embedded images render across formats, objectFit modes, clipping, and effects in PNG, SVG, and overview.html", async (t) => {
  const { createCanvas, loadImage } = await import("@napi-rs/canvas");
  const { run, dir } = workspace(t);
  const png = await makeTestRaster("png", 20, 10);
  const jpeg = await makeTestRaster("jpeg", 16, 16);
  const webp = await makeTestRaster("webp", 16, 16);
  const gifBuf = Buffer.from(
    "R0lGODlhAQABAPAAAP8AAP///yH5BAAAAAAALAAAAAABAAEAAAICRAEAOw==",
    "base64",
  );
  const gifUrl = `data:image/gif;base64,${gifBuf.toString("base64")}`;

  run("edit", {
    id: "img-modes",
    base: 0,
    operations: [
      {
        op: "insert",
        parentId: "root_main",
        node: {
          type: "frame",
          id: "screen",
          name: "Image Modes",
          width: 300,
          height: 180,
          fills: [{ type: "solid", color: "#ffffff" }],
        },
      },
      {
        op: "insert",
        parentId: "screen",
        node: {
          type: "image",
          id: "img_cover",
          name: "Cover",
          src: png.dataUrl,
          objectFit: "cover",
          cornerRadius: 12,
          x: 10,
          y: 10,
          width: 40,
          height: 40,
        },
      },
      {
        op: "insert",
        parentId: "screen",
        node: {
          type: "image",
          id: "img_contain",
          name: "Contain",
          src: png.dataUrl,
          objectFit: "contain",
          x: 60,
          y: 10,
          width: 40,
          height: 40,
        },
      },
      {
        op: "insert",
        parentId: "screen",
        node: {
          type: "image",
          id: "img_fill",
          name: "Fill",
          src: png.dataUrl,
          objectFit: "fill",
          x: 110,
          y: 10,
          width: 40,
          height: 40,
        },
      },
      {
        op: "insert",
        parentId: "screen",
        node: {
          type: "image",
          id: "img_jpeg",
          name: "JPEG",
          src: jpeg.dataUrl,
          objectFit: "cover",
          x: 160,
          y: 10,
          width: 40,
          height: 40,
          effects: [{ type: "layer-blur", radius: 4 }],
        },
      },
      {
        op: "insert",
        parentId: "screen",
        node: {
          type: "image",
          id: "img_webp",
          name: "WebP",
          src: webp.dataUrl,
          objectFit: "cover",
          x: 210,
          y: 10,
          width: 40,
          height: 40,
          effects: [
            {
              type: "drop-shadow",
              color: "rgba(0,0,0,0.6)",
              offsetX: 4,
              offsetY: 6,
              blur: 8,
            },
          ],
        },
      },
      {
        op: "insert",
        parentId: "screen",
        node: {
          type: "image",
          id: "img_gif",
          name: "GIF",
          src: gifUrl,
          objectFit: "fill",
          x: 10,
          y: 70,
          width: 30,
          height: 30,
          strokes: [{ color: "#111111", width: 2 }],
        },
      },
    ],
  });

  const html = readFileSync(join(dir, "previews/overview.html"), "utf8");
  assert.match(html, /default-src 'none'; img-src data:/);
  const [, b64] = html.match(/src="data:image\/svg\+xml;base64,([^"]+)"/);
  const overviewSvg = Buffer.from(b64, "base64").toString("utf8");
  assert.match(overviewSvg, /<feGaussianBlur /);
  assert.match(overviewSvg, /<feOffset /);
  assert.doesNotMatch(overviewSvg, /duka-fx:/);

  const draw = async (source) => {
    const img = await loadImage(source);
    const ctx = createCanvas(300, 180).getContext("2d");
    ctx.drawImage(img, 0, 0);
    return ctx;
  };
  const pngCtx = await draw(join(dir, "previews/screens/img-modes.png"));
  const svgCtx = await draw(Buffer.from(overviewSvg));

  // Cover: center & inner horizontal edge are green, rounded corner (11,11) clipped to white
  assert.ok(pngCtx.getImageData(30, 30, 1, 1).data[1] > 200);
  assert.ok(pngCtx.getImageData(15, 30, 1, 1).data[1] > 200);
  assert.deepEqual([...pngCtx.getImageData(11, 11, 1, 1).data], [255, 255, 255, 255]);

  // Contain: center is green, top letterbox (80, 12) stays white
  assert.ok(pngCtx.getImageData(80, 30, 1, 1).data[1] > 200);
  assert.deepEqual([...pngCtx.getImageData(80, 12, 1, 1).data], [255, 255, 255, 255]);

  // Fill: left is red, right is blue
  assert.ok(pngCtx.getImageData(112, 30, 1, 1).data[0] > 200);
  assert.ok(pngCtx.getImageData(148, 30, 1, 1).data[2] > 200);

  // GIF: red fill and dark stroke
  assert.ok(pngCtx.getImageData(25, 85, 1, 1).data[0] > 200);
  assert.ok(pngCtx.getImageData(10, 85, 1, 1).data[0] < 40);

  // Overview SVG parity for cover, contain, fill, blur, shadow, and GIF
  for (const [x, y] of [
    [30, 30],
    [11, 11],
    [80, 30],
    [80, 12],
    [112, 30],
    [148, 30],
    [180, 30],
    [230, 30],
    [25, 85],
  ]) {
    const a = pngCtx.getImageData(x, y, 1, 1).data;
    const b = svgCtx.getImageData(x, y, 1, 1).data;
    for (let ch = 0; ch < 3; ch++) {
      assert.ok(
        Math.abs(a[ch] - b[ch]) <= 12,
        `pixel (${x},${y}) ch ${ch}: png=${a[ch]} svg=${b[ch]}`,
      );
    }
  }
  // Drop-shadow visible below WebP image in both PNG and overview SVG
  assert.ok(pngCtx.getImageData(230, 56, 1, 1).data[0] < 245);
  assert.ok(svgCtx.getImageData(230, 56, 1, 1).data[0] < 245);
});

test("embedded images enforce URL format, MIME/magic-bytes, dimensions, and size limits", async (t) => {
  const { run } = workspace(t);
  const png = await makeTestRaster("png", 12, 12);
  const jpeg = await makeTestRaster("jpeg", 12, 12);

  const insertImage = (src, id = "bad-img") => ({
    id,
    base: 0,
    operations: [
      {
        op: "insert",
        parentId: "root_main",
        node: { type: "frame", id: "screen", name: "Test", width: 200, height: 200 },
      },
      {
        op: "insert",
        parentId: "screen",
        node: { type: "image", id: "img", name: "Img", src, width: 100, height: 100 },
      },
    ],
  });

  for (const badSrc of [
    "",
    "https://example.com/pic.png",
    "file:///tmp/pic.png",
    "assets/pic.png",
    "data:image/svg+xml;base64,PHN2Zy8+",
  ]) {
    assert.match(run("edit", insertImage(badSrc), true), /Image layers require an embedded/);
  }

  // MIME/magic-byte mismatch (JPEG bytes labeled as image/png)
  const fakePngMime = `data:image/png;base64,${jpeg.buffer.toString("base64")}`;
  assert.match(run("edit", insertImage(fakePngMime), true), /do not match declared MIME/);

  // Corrupt PNG payload (valid 8-byte PNG signature + invalid body) and truncated PNG
  const corruptPng = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.from("corrupt-ihdr-and-idat"),
  ]);
  assert.match(
    run("edit", insertImage(`data:image/png;base64,${corruptPng.toString("base64")}`), true),
    /Corrupt or unreadable embedded image/,
  );
  const truncatedPng = png.buffer.subarray(0, 35);
  assert.match(
    run("edit", insertImage(`data:image/png;base64,${truncatedPng.toString("base64")}`), true),
    /Corrupt or unreadable embedded image/,
  );

  // Dimension bomb (> 4096 px in PNG IHDR)
  const bombPng = Buffer.from(png.buffer);
  bombPng.writeUInt32BE(5000, 16);
  assert.match(
    run("edit", insertImage(`data:image/png;base64,${bombPng.toString("base64")}`), true),
    /1–4096 px per side/,
  );

  // > 1 MiB single image
  const oversized = Buffer.alloc(1024 * 1024 + 1, 0);
  png.buffer.copy(oversized, 0, 0, Math.min(png.buffer.length, 32));
  assert.match(
    run("edit", insertImage(`data:image/png;base64,${oversized.toString("base64")}`), true),
    /exceeds 1 MB limit/,
  );

  // > 4 MiB total images across one screen (5 distinct ~900 KB noisy PNGs)
  const { createCanvas } = await import("@napi-rs/canvas");
  const bigOps = [
    {
      op: "insert",
      parentId: "root_main",
      node: { type: "frame", id: "screen", name: "Big", width: 200, height: 200 },
    },
  ];
  for (let i = 0; i < 5; i++) {
    const c = createCanvas(520, 520);
    const ctx = c.getContext("2d");
    const imgData = ctx.createImageData(520, 520);
    let s = (i + 1) * 1234567;
    for (let p = 0; p < imgData.data.length; p += 4) {
      s = (s * 1664525 + 1013904223) >>> 0;
      imgData.data[p] = s & 255;
      imgData.data[p + 1] = (s >> 8) & 255;
      imgData.data[p + 2] = (s >> 16) & 255;
      imgData.data[p + 3] = 255;
    }
    ctx.putImageData(imgData, 0, 0);
    const buf = c.toBuffer("image/png");
    assert.ok(buf.length > 850 * 1024 && buf.length <= 1024 * 1024, `size=${buf.length}`);
    bigOps.push({
      op: "insert",
      parentId: "screen",
      node: {
        type: "image",
        id: "big_" + i,
        name: "Big " + i,
        src: `data:image/png;base64,${buf.toString("base64")}`,
        width: 50,
        height: 50,
      },
    });
  }
  assert.match(
    run("edit", { id: "too-many-bytes", base: 0, operations: bigOps }, true),
    /exceed 4 MB per screen/,
  );
});

test("embed-image CLI, embedFile on edit/component, approvals, and path security guards", async (t) => {
  const { run, dir } = workspace(t);
  const cwd = resolve(dir, "..");
  const assetsDir = join(cwd, "assets");
  mkdirSync(assetsDir, { recursive: true });
  const pngA = await makeTestRaster("png", 32, 24);
  const pngB = await makeTestRaster("jpeg", 48, 36);
  writeFileSync(join(assetsDir, "a.png"), pngA.buffer);
  writeFileSync(join(assetsDir, "b.jpg"), pngB.buffer);
  writeFileSync(join(assetsDir, "notes.txt"), "not an image");

  const outsideDir = mkdtempSync(join(tmpdir(), "duka-outside-"));
  t.after(() => rmSync(outsideDir, { recursive: true, force: true }));
  writeFileSync(join(outsideDir, "secret.png"), pngA.buffer);
  symlinkSync(join(outsideDir, "secret.png"), join(assetsDir, "escape.png"));

  // Read-only embed-image CLI does not increment project revision
  const embedded = run("embed-image", { path: "assets/a.png" });
  assert.equal(embedded.mimeType, "image/png");
  assert.equal(embedded.width, 32);
  assert.equal(embedded.height, 24);
  assert.equal(embedded.src, pngA.dataUrl);
  assert.equal(run("list").revision, 0);

  // Security & validation rejections
  assert.match(run("embed-image", { path: "../outside.png" }, true), /inside the project directory/);
  assert.match(run("embed-image", { path: "assets/escape.png" }, true), /inside the project directory/);
  assert.match(run("embed-image", { path: "assets/notes.txt" }, true), /Unsupported image format/);

  // embedFile inside shared component (defaults missing width/height to natural dimensions)
  run("component", {
    id: "badge",
    base: 0,
    operations: [
      {
        op: "insert",
        parentId: "root_main",
        node: { type: "frame", id: "comp_root", name: "Badge", width: 120, height: 80 },
      },
      {
        op: "insert",
        parentId: "comp_root",
        embedFile: "assets/a.png",
        node: { type: "image", id: "thumb", name: "Thumb", x: 10, y: 10 },
      },
    ],
  });

  run("edit", {
    id: "home",
    base: 1,
    bindings: { slot: "badge" },
    operations: [
      {
        op: "insert",
        parentId: "root_main",
        node: { type: "frame", id: "screen", name: "Home", width: 400, height: 300 },
      },
      {
        op: "insert",
        parentId: "screen",
        node: { type: "frame", id: "slot", name: "Badge Slot", x: 20, y: 20 },
      },
    ],
  });

  const v1 = run("read", { id: "home" });
  assert.equal(v1.document.nodes["slot::thumb"].src, pngA.dataUrl);
  assert.equal(v1.document.nodes["slot::thumb"].width, 32);
  assert.equal(v1.document.nodes["slot::thumb"].height, 24);
  run("approve", { id: "home", base: 2, version: 1, sha256: v1.sha256 });

  // Update component via embedFile -> propagates to v2 while approved v1 remains pinned
  run("component", {
    id: "badge",
    base: 3,
    operations: [{ op: "update", nodeId: "thumb", embedFile: "assets/b.jpg" }],
  });
  assert.equal(run("read", { id: "home" }).document.nodes["slot::thumb"].src, pngB.dataUrl);
  assert.equal(run("approved", { id: "home" }).document.nodes["slot::thumb"].src, pngA.dataUrl);

  // Reject embedFile misuse on edit
  assert.match(
    run(
      "edit",
      {
        id: "home",
        base: 4,
        operations: [{ op: "update", nodeId: "screen", embedFile: "assets/a.png" }],
      },
      true,
    ),
    /only supported for image layers/,
  );
  assert.match(
    run(
      "edit",
      {
        id: "home",
        base: 4,
        operations: [
          {
            op: "insert",
            parentId: "screen",
            embedFile: "assets/a.png",
            node: { type: "image", id: "dup", name: "Dup", src: pngA.dataUrl },
          },
        ],
      },
      true,
    ),
    /either src or embedFile/,
  );
});

test("examples/embedded-image.json renders cleanly and exports self-contained HTML, JSX, and SVG", (t) => {
  const { run } = workspace(t);
  const example = JSON.parse(readFileSync("examples/embedded-image.json", "utf8"));
  const edited = run("edit", example);
  assert.equal(edited.revision, 1);

  const v1 = run("read", { id: example.id });
  assert.ok(v1.audit.score >= 90, `unexpected audit score: ${v1.audit.score}`);
  assert.deepEqual(v1.audit.geometry, []);

  const sampleSrc = v1.document.nodes.sample_image.src;
  assert.match(sampleSrc, /^data:image\/png;base64,/);

  const htmlExp = run("export", { id: example.id, format: "html" });
  assert.equal(htmlExp.format, "html");
  assert.equal(htmlExp.version, 1);
  assert.ok(htmlExp.code.includes(`<img src="${sampleSrc}"`));
  assert.doesNotMatch(htmlExp.code, /src="(?!data:)/);

  const jsxExp = run("export", { id: example.id, format: "jsx" });
  assert.equal(jsxExp.format, "jsx");
  assert.ok(jsxExp.code.includes(`src="${sampleSrc}"`));
  assert.ok(jsxExp.code.includes("export function EmbeddedImage()"));

  const svgExp = run("export", { id: example.id, format: "svg" });
  assert.equal(svgExp.format, "svg");
  assert.ok(svgExp.code.includes(`href="${sampleSrc}"`));
  assert.ok(svgExp.code.includes("<clipPath"));

  // export is read-only and respects approved flag
  assert.equal(run("list").revision, 1);
  run("approve", { id: example.id, base: 1, version: 1, sha256: v1.sha256 });
  run("edit", {
    id: example.id,
    base: 2,
    operations: [update("sample_image", { objectFit: "contain" })],
  });
  const approvedSvg = run("export", { id: example.id, format: "svg", approved: true });
  assert.equal(approvedSvg.version, 1);
  assert.ok(approvedSvg.code.includes('preserveAspectRatio="xMidYMid slice"'));
  assert.match(run("export", { id: example.id, format: "pdf" }, true), /Unsupported export format/);
});

test("live preview server supports embedded images, discard restore, and variant validation", async (t) => {
  const { run, dir } = workspace(t);
  const cwd = resolve(dir, "..");
  const example = JSON.parse(readFileSync("examples/embedded-image.json", "utf8"));
  run("edit", example);

  const live = await startLive(cwd, ["--ack-timeout", "4000"]);
  try {
    const pageRes = await fetch(live.url + "/");
    assert.match(
      pageRes.headers.get("content-security-policy") || "",
      /default-src 'none'.*img-src 'self' data:/,
    );

    const state = await fetch(live.url + "/api/state").then((r) => r.json());
    const view = state.views.find((v) => v.id === example.id);
    assert.ok(view);
    assert.match(view.svgDataUrl, /^data:image\/svg\+xml;base64,/);
    const decodedSvg = Buffer.from(
      view.svgDataUrl.slice("data:image/svg+xml;base64,".length),
      "base64",
    ).toString("utf8");
    assert.match(decodedSvg, /xlink:href="data:image\/png;base64,/);
    assert.ok(view.boxes.some((b) => b.id === "sample_image" && b.type === "image"));

    const screenFile = join(dir, "screens", example.id + ".duka");
    const beforeBytes = readFileSync(screenFile);

    const fb1 = await fetch(live.url + "/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        screenId: example.id,
        nodeId: "sample_image",
        prompt: "Switch fit mode",
      }),
    }).then((r) => r.json());

    run("edit", {
      id: example.id,
      base: 1,
      operations: [update("sample_image", { objectFit: "contain" })],
    });
    const discard = await fetch(`${live.url}/api/feedback/${fb1.request.id}/discard`, {
      method: "POST",
    }).then((r) => r.json());
    assert.equal(discard.status, "discarded");
    assert.equal(Buffer.compare(beforeBytes, readFileSync(screenFile)), 0);

    // Multi-variant review validates embedded images inside variant documents
    const fb2 = await fetch(live.url + "/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        screenId: example.id,
        nodeId: "sample_image",
        prompt: "Compare fit options",
        variants: 2,
      }),
    }).then((r) => r.json());

    const baseDoc = run("read", { id: example.id }).document;
    const altDoc = structuredClone(baseDoc);
    altDoc.nodes.sample_image.objectFit = "contain";

    const badDoc = structuredClone(baseDoc);
    badDoc.nodes.sample_image.src = "https://example.com/evil.png";

    const badComplete = await fetch(live.url + "/api/agent/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        requestId: fb2.request.id,
        variants: [{ id: "v1", document: baseDoc }, { id: "v2", document: badDoc }],
      }),
    });
    assert.equal(badComplete.status, 400);

    const okComplete = await fetch(live.url + "/api/agent/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        requestId: fb2.request.id,
        summary: "Cover vs Contain",
        variants: [{ id: "v1", document: baseDoc }, { id: "v2", document: altDoc }],
      }),
    }).then((r) => r.json());
    assert.equal(okComplete.request.status, "review");
    assert.equal(okComplete.request.reviewVariants.length, 2);
  } finally {
    await live.stop();
  }
});

function crc32Bytes(buf, start, end) {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

async function makeNoisyPng(seed, width = 520, height = 520) {
  const { createCanvas } = await import("@napi-rs/canvas");
  const c = createCanvas(width, height);
  const ctx = c.getContext("2d");
  const imgData = ctx.createImageData(width, height);
  let s = seed >>> 0;
  for (let p = 0; p < imgData.data.length; p += 4) {
    s = (s * 1664525 + 1013904223) >>> 0;
    imgData.data[p] = s & 255;
    imgData.data[p + 1] = (s >> 8) & 255;
    imgData.data[p + 2] = (s >> 16) & 255;
    imgData.data[p + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);
  const buffer = c.toBuffer("image/png");
  return {
    buffer,
    dataUrl: `data:image/png;base64,${buffer.toString("base64")}`,
  };
}

test("corrupt or truncated PNG, WebP, GIF, and JPEG images are rejected across edit, embed-image, embedFile, import, and live review", async (t) => {
  const { run, dir } = workspace(t);
  const cwd = resolve(dir, "..");
  const assetsDir = join(cwd, "assets");
  mkdirSync(assetsDir, { recursive: true });

  const png = await makeTestRaster("png", 64, 64);
  const webp = await makeTestRaster("webp", 64, 64);
  const jpeg = await makeTestRaster("jpeg", 64, 64);
  const gifBuf = Buffer.from(
    "R0lGODlhAQABAPAAAP8AAP///yH5BAAAAAAALAAAAAABAAEAAAICRAEAOw==",
    "base64",
  );

  // PNG with corrupted IDAT byte and intact chunk lengths (stale CRC)
  const corruptPngBadCrc = Buffer.from(png.buffer);
  const idatOffset = corruptPngBadCrc.indexOf(Buffer.from("IDAT"));
  assert.ok(idatOffset > 8);
  corruptPngBadCrc[idatOffset + 10] ^= 0xff;

  // PNG with corrupted IDAT byte and recomputed valid CRC (requires zlib check)
  const corruptPngValidCrc = Buffer.from(corruptPngBadCrc);
  const idatLen = corruptPngValidCrc.readUInt32BE(idatOffset - 4);
  corruptPngValidCrc.writeUInt32BE(
    crc32Bytes(corruptPngValidCrc, idatOffset, idatOffset + 4 + idatLen),
    idatOffset + 4 + idatLen,
  );

  // Truncated WebP / GIF / JPEG and corrupt WebP with intact RIFF/VP8 headers
  const truncWebp40 = webp.buffer.subarray(0, Math.floor(webp.buffer.length * 0.4));
  const truncWebp80 = webp.buffer.subarray(0, Math.floor(webp.buffer.length * 0.8));
  const corruptWebp = Buffer.from(webp.buffer);
  corruptWebp.fill(0xaa, 32);
  const truncGif = gifBuf.subarray(0, Math.floor(gifBuf.length * 0.5));
  const truncJpeg40 = jpeg.buffer.subarray(0, Math.floor(jpeg.buffer.length * 0.4));
  const truncJpeg80 = jpeg.buffer.subarray(0, Math.floor(jpeg.buffer.length * 0.8));

  const badCases = [
    ["corrupt-png-crc", "image/png", "png", corruptPngBadCrc],
    ["corrupt-png-zlib", "image/png", "png", corruptPngValidCrc],
    ["trunc-webp-40", "image/webp", "webp", truncWebp40],
    ["trunc-webp-80", "image/webp", "webp", truncWebp80],
    ["corrupt-webp-data", "image/webp", "webp", corruptWebp],
    ["trunc-gif-50", "image/gif", "gif", truncGif],
    ["trunc-jpeg-40", "image/jpeg", "jpg", truncJpeg40],
    ["trunc-jpeg-80", "image/jpeg", "jpg", truncJpeg80],
  ];

  run("edit", {
    id: "host",
    base: 0,
    operations: [
      {
        op: "insert",
        parentId: "root_main",
        node: { type: "frame", id: "screen", name: "Host", width: 200, height: 200 },
      },
    ],
  });

  for (const [label, mime, ext, buf] of badCases) {
    const src = `data:${mime};base64,${buf.toString("base64")}`;
    assert.match(
      run(
        "edit",
        {
          id: "host",
          base: 1,
          operations: [
            {
              op: "insert",
              parentId: "screen",
              node: { type: "image", id: "bad", name: label, src, width: 64, height: 64 },
            },
          ],
        },
        true,
      ),
      /Corrupt or unreadable embedded image/,
      `edit src should reject ${label}`,
    );

    const fileName = `assets/${label}.${ext}`;
    writeFileSync(join(cwd, fileName), buf);
    assert.match(
      run("embed-image", { path: fileName }, true),
      /Corrupt or unreadable embedded image/,
      `embed-image should reject ${label}`,
    );
    assert.match(
      run(
        "edit",
        {
          id: "host",
          base: 1,
          operations: [
            {
              op: "insert",
              parentId: "screen",
              embedFile: fileName,
              node: { type: "image", id: "bad_file", name: label },
            },
          ],
        },
        true,
      ),
      /Corrupt or unreadable embedded image/,
      `embedFile should reject ${label}`,
    );
  }

  // Import must also reject truncated WebP
  const importDoc = structuredClone(run("read", { id: "host" }).document);
  importDoc.nodes.screen.children = ["bad_imp"];
  importDoc.nodes.bad_imp = {
    type: "image",
    id: "bad_imp",
    name: "Bad Import",
    src: `data:image/webp;base64,${truncWebp40.toString("base64")}`,
    width: 64,
    height: 64,
    visible: true,
    opacity: 1,
    locked: false,
    x: 0,
    y: 0,
    fills: [],
    strokes: [],
    effects: [],
    objectFit: "cover",
    cornerRadius: 0,
  };
  assert.match(
    run("import", { id: "imported-bad", base: 1, document: importDoc }, true),
    /Corrupt or unreadable embedded image/,
  );

  // Live variant completion must reject corrupt PNG (valid CRC, corrupt IDAT) with 400
  const live = await startLive(cwd, ["--ack-timeout", "4000"]);
  try {
    const fb = await fetch(live.url + "/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        screenId: "host",
        nodeId: "screen",
        variants: 1,
        prompt: "Test corrupt variant",
      }),
    }).then((r) => r.json());

    const badDoc = structuredClone(run("read", { id: "host" }).document);
    badDoc.nodes.screen.children = ["bad_live"];
    badDoc.nodes.bad_live = {
      type: "image",
      id: "bad_live",
      name: "Bad Live",
      src: `data:image/png;base64,${corruptPngValidCrc.toString("base64")}`,
      width: 64,
      height: 64,
      visible: true,
      opacity: 1,
      locked: false,
      x: 0,
      y: 0,
      fills: [],
      strokes: [],
      effects: [],
      objectFit: "cover",
      cornerRadius: 0,
    };

    const res = await fetch(live.url + "/api/agent/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        requestId: fb.request.id,
        variants: [{ id: "v1", document: badDoc }],
      }),
    });
    assert.equal(res.status, 400);
  } finally {
    await live.stop();
  }
});

test("live server accepts 4 variants at full 4 MB screen image budget and returns clean 413 without socket reset when over limit", async (t) => {
  const { run, dir } = workspace(t);
  const cwd = resolve(dir, "..");

  const ops = [
    {
      op: "insert",
      parentId: "root_main",
      node: {
        type: "frame",
        id: "screen",
        name: "Budget Screen",
        width: 400,
        height: 400,
        fills: [{ type: "solid", color: "#ffffff" }],
      },
    },
  ];
  let totalRawBytes = 0;
  for (let i = 0; i < 4; i++) {
    const noisy = await makeNoisyPng((i + 1) * 9876543, 520, 520);
    assert.ok(
      noisy.buffer.length > 850 * 1024 && noisy.buffer.length <= 1024 * 1024,
      `unexpected noisy PNG size: ${noisy.buffer.length}`,
    );
    totalRawBytes += noisy.buffer.length;
    ops.push({
      op: "insert",
      parentId: "screen",
      node: {
        type: "image",
        id: `img_${i}`,
        name: `Image ${i}`,
        src: noisy.dataUrl,
        x: (i % 2) * 180,
        y: Math.floor(i / 2) * 180,
        width: 160,
        height: 160,
      },
    });
  }
  assert.ok(
    totalRawBytes > 3.3 * 1024 * 1024 && totalRawBytes <= 4 * 1024 * 1024,
    `unexpected total raw bytes: ${totalRawBytes}`,
  );

  run("edit", { id: "budget-screen", base: 0, operations: ops });
  const baseDoc = run("read", { id: "budget-screen" }).document;

  const live = await startLive(cwd, ["--ack-timeout", "5000"]);
  try {
    const fb = await fetch(live.url + "/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        screenId: "budget-screen",
        nodeId: "screen",
        variants: 4,
        prompt: "Review 4 full-budget variants",
      }),
    }).then((r) => r.json());

    const variants = [0, 1, 2, 3].map((idx) => {
      const doc = structuredClone(baseDoc);
      doc.nodes.screen.name = `Budget V${idx + 1}`;
      return { id: `v${idx + 1}`, summary: `Variant ${idx + 1}`, document: doc };
    });

    const payload = JSON.stringify({
      requestId: fb.request.id,
      summary: "4 variants at budget",
      variants,
    });
    assert.ok(payload.length > 18 * 1024 * 1024, `payload too small: ${payload.length}`);

    const okRes = await fetch(live.url + "/api/agent/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: payload,
    });
    assert.equal(okRes.status, 200);
    const okBody = await okRes.json();
    assert.equal(okBody.request.status, "review");
    assert.equal(okBody.request.reviewVariants.length, 4);

    await fetch(`${live.url}/api/feedback/${fb.request.id}/cancel`, {
      method: "POST",
    });

    // Oversized body (> 33 MiB MAX_BODY_BYTES) must return HTTP 413 JSON cleanly without ECONNRESET
    const overBody = JSON.stringify({
      requestId: "oversized",
      pad: "x".repeat(34 * 1024 * 1024),
    });
    const overRes = await fetch(live.url + "/api/agent/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: overBody,
    });
    assert.equal(overRes.status, 413);
    const overJson = await overRes.json();
    assert.equal(overJson.error, "Payload too large");
  } finally {
    await live.stop();
  }
});

test("decode cache enforces 32 MP pixel budget and LRU eviction", async () => {
  const { createCanvas } = await import("@napi-rs/canvas");
  const {
    decodeEmbeddedImage,
    verifyEmbeddedImage,
    clearEmbeddedImageCache,
    getEmbeddedImageCacheStats,
    MAX_CACHE_PIXELS,
  } = await import("../engine/images.mjs");

  const makeSolidPngUrl = (w, h, seed) => {
    const c = createCanvas(w, h);
    const ctx = c.getContext("2d");
    ctx.fillStyle = `rgb(${seed}, 120, 180)`;
    ctx.fillRect(0, 0, w, h);
    return `data:image/png;base64,${c.toBuffer("image/png").toString("base64")}`;
  };

  clearEmbeddedImageCache();
  try {
    // Each 4096x4096 bitmap is 16,777,216 px; at 32 MP max, at most 1 fits at a time
    for (let i = 0; i < 4; i++) {
      const url = makeSolidPngUrl(4096, 4096, i + 10);
      await verifyEmbeddedImage(url);
      const stats = getEmbeddedImageCacheStats();
      assert.ok(stats.pixels <= MAX_CACHE_PIXELS, `pixels exceeded budget: ${stats.pixels}`);
      assert.equal(stats.entries, 1);
      assert.equal(stats.pixels, 4096 * 4096);
    }

    // 3000x3000 = 9,000,000 px: 3 fit (27 MP <= 32 MP); promoting #0 evicts #1 when adding #3
    clearEmbeddedImageCache();
    const mediumUrls = [0, 1, 2, 3].map((i) => makeSolidPngUrl(3000, 3000, i + 50));
    decodeEmbeddedImage(mediumUrls[0]);
    decodeEmbeddedImage(mediumUrls[1]);
    decodeEmbeddedImage(mediumUrls[2]);
    let stats = getEmbeddedImageCacheStats();
    assert.equal(stats.entries, 3);
    assert.equal(stats.pixels, 27_000_000);

    // Promote mediumUrls[0] so mediumUrls[1] becomes least recently used
    decodeEmbeddedImage(mediumUrls[0]);
    decodeEmbeddedImage(mediumUrls[3]);
    stats = getEmbeddedImageCacheStats();
    assert.equal(stats.entries, 3);
    assert.equal(stats.pixels, 27_000_000);

    clearEmbeddedImageCache();
    stats = getEmbeddedImageCacheStats();
    assert.equal(stats.entries, 0);
    assert.equal(stats.pixels, 0);
  } finally {
    clearEmbeddedImageCache();
  }
});
