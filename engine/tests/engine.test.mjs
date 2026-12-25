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
import { spawnSync } from "node:child_process";
const sample = JSON.parse(readFileSync("engine/tests/dashboard.json"));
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
  const document = JSON.parse(readFileSync("engine/tests/legacy.duka"));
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
  const document = JSON.parse(readFileSync("engine/tests/legacy.duka"));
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
  assert.match(html, /--bg-page:#f5f5f2/, "overview.html should use the unified Duka Studio palette");
  assert.match(html, /font-family:"IBM Plex Sans"/, "overview.html should embed IBM Plex Sans");
  assert.doesNotMatch(html, /font-family:Geist/, "overview.html should not embed Geist");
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
  assert.match(html, /--shadow-ambient:[^;]*rgba\(20,\s*26,\s*22,\s*0\.08\)/i);
  assert.match(html, /--shadow-panel:[^;]*rgba\(20,\s*26,\s*22,\s*0\.1\)/i);
  assert.match(html, /--hairline-strong:#c4c8bf/i);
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

test("engine/tests/embedded-image.json renders cleanly and exports self-contained HTML, JSX, and SVG", (t) => {
  const { run } = workspace(t);
  const example = JSON.parse(readFileSync("engine/tests/embedded-image.json", "utf8"));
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

});

test("decode cache enforces 32 MP pixel budget and LRU eviction", async () => {
  const { createCanvas } = await import("@napi-rs/canvas");
  const {
    decodeEmbeddedImage,
    verifyEmbeddedImage,
    clearEmbeddedImageCache,
    getEmbeddedImageCacheStats,
    MAX_CACHE_PIXELS,
  } = await import("../images.mjs");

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

test("offline engine rejects retired browser commands", (t) => {
  const { run, dir } = workspace(t);
  for (const command of ["live", "live-open", "live-wait", "live-ask", "live-complete"])
    assert.match(run(command, { base: 0 }, true), /Unknown command/);
  assert.equal(existsSync(join(dir, "live")), false);
});

test("preview returns matching pixels and geometry for a pinned screen", (t) => {
  const { run, dir } = workspace(t);
  run("edit", sample);
  run("edit", { base: 1, id: sample.id, operations: [update("title", { x: 90 })] });
  const first = run("preview", { id: sample.id, version: 1 });
  assert.equal(first.boxes.find((box) => box.id === "title").x, 64);
  assert.ok(first.boxes.every((box) => !box.style));
  const inspected = run("preview", { id: sample.id, version: 1, inspect: true });
  assert.equal(inspected.png, first.png);
  const title = inspected.boxes.find((box) => box.id === "title");
  assert.equal(title.style.font.family, "IBM Plex Sans");
  assert.equal(title.style.font.size, 46);
  assert.equal(title.style.fills[0].colors[0].value, "#1d1d1f");
  assert.equal(title.style.content, undefined);
  const editable = run("preview", { id: sample.id, version: 1, inspect: true, editor: true });
  const fields = editable.boxes.find(box => box.id === "title").style;
  assert.equal(fields.content, "Your projects");
  assert.deepEqual(fields.geometry,{x:64,y:56,width:710,height:70,rotation:0});
  assert.equal(editable.boxes[0].style.geometry, undefined);
  assert.deepEqual(Buffer.from(first.png, "base64"),
    readFileSync(join(dir, "history", sample.id, "1", "preview.png")));
  const previewSvgPath = join(dir, "history", sample.id, "1", "preview.svg");
  assert.ok(first.svg && typeof first.svg === "string");
  const decodedSvg = Buffer.from(first.svg, "base64").toString("utf8");
  assert.match(decodedSvg, /<svg\b[^>]*viewBox="0 0 900 /);
  assert.deepEqual(Buffer.from(first.svg, "base64"), readFileSync(previewSvgPath));
  unlinkSync(previewSvgPath);
  const regenerated = run("preview", { id: sample.id, version: 1 });
  assert.equal(regenerated.svg, first.svg);
  assert.equal(run("preview", { id: sample.id }).version, 2);
});

test("undo and redo persist, branch safely and keep the original version",t=>{
 const {run}=workspace(t),id=sample.id;
 assert.equal(run("capabilities").protocol,1);
 run("edit",sample);
 const title=()=>run("read",{id}).source.nodes.title.content;
 for(const base of [1,2])run("edit",{id,base,operations:[update("title",{content:"v"+base})]});
 run("undo",{id,base:2},true);
 run("undo",{id,base:3});
 assert.equal(title(),"v1");
 run("undo",{id,base:4});
 assert.equal(title(),"Your projects");
 run("redo",{id,base:5});
 assert.equal(title(),"v1");
 run("redo",{id,base:6});
 assert.equal(title(),"v2");
 run("undo",{id,base:7});
 run("edit",{id,base:8,operations:[update("title",{content:"new branch"})]});
 run("redo",{id,base:9},true);
 assert.equal(run("read",{id,version:3}).source.nodes.title.content,"v2");
 assert.equal(title(),"new branch");
});
test("nested selection follows rotation and parent clipping",t=>{
 const {run}=workspace(t), id=sample.id;
 run("edit",{...sample,operations:[...sample.operations,
 {op:"insert",parentId:"screen",node:{type:"frame",id:"clip",name:"Clip",x:100,y:100,width:100,height:100,rotation:90,clipContent:true}},
 {op:"insert",parentId:"clip",node:{type:"rect",id:"child",name:"Child",x:80,y:10,width:60,height:20}}]});
 const b=run("preview",{id}).boxes.find(b=>b.id==="child");
 assert.deepEqual(b.polygon,[[190,180],[190,200],[170,200],[170,180]]);
});

test("editing respects auto layout and a locked ancestor", (t) => {
  const { run } = workspace(t);
  const design = structuredClone(sample);
  design.operations[0].node.layout = { mode: "vertical" };
  run("edit", design);
  const inspect = () => run("preview", { id: design.id, inspect: true, editor: true })
    .boxes.find((box) => box.id === "title").style;
  const auto = inspect();
  assert.equal(auto.editable, true);
  assert.deepEqual(auto.geometry, { rotation: 0 });
  run("edit", { id: design.id, base: 1, operations: [update("screen", { locked: true })] });
  const locked = inspect();
  assert.equal(locked.editable, false);
  assert.equal(locked.geometry, undefined);
  assert.equal(locked.content, undefined);
});

test("list can return the requested latest preview with one consistent revision", (t) => {
  const {run,dir}=workspace(t);
  const options={inspect:true,editor:true};
  assert.equal(run("list",{previewId:""}).preview,null);
  assert.ok(run("capabilities").features.includes("list-preview"));
  run("edit",sample);
  run("edit",{...sample,id:"second",base:1});
  run("edit",{id:"second",base:2,operations:[update("title",{content:"Second screen"})]});
  const plain=run("list");
  assert.ok(!Object.hasOwn(plain,"preview"));
  const {preview,...rest}=run("list",{previewId:"second",...options});
  assert.deepEqual(rest,plain);
  assert.equal(preview.version,2);
  assert.deepEqual(preview,run("preview",{id:"second",...options}));
  assert.equal(run("list",{previewId:"missing"}).preview.id,sample.id);
  const path=join(dir,"history","second","2","design.duka");
  writeFileSync(path,readFileSync(path,"utf8")+" ");
  assert.match(run("list",{previewId:"second"},true),/Revision content changed/);
});

for (const mode of ["rollback", "rollback-failed", "crash"]) {
  test("interrupted publication preserves index and backups: " + mode, (t) => {
    const { run, dir } = workspace(t);
    run("edit", sample);
    const original = readFileSync(join(dir, "project.json"));
    const previous = readFileSync(join(dir, "previews", "overview.html"));
    const hook = join(dir, "..", "interrupt.cjs");
    writeFileSync(
      hook,
      `
      const fs = require("node:fs");
      const {basename} = require("node:path");
      const rename = fs.renameSync;
      fs.renameSync = (src, dst) => {
        if (basename(dst) === "project.json") {
          if ("${mode}" === "crash") process.exit(83);
          throw Error("Simulated commit error");
        }
        if ("${mode}" === "rollback-failed" && src.endsWith(".old") && basename(dst) === "overview.html")
          throw Error("Simulated rollback error");
        return rename(src, dst);
      };
      require("node:module").syncBuiltinESMExports();
    `,
    );
    const child = spawnSync(
      process.execPath,
      ["--require", hook, resolve("dist/duka.mjs"), "edit", "-"],
      {
        cwd: join(dir, ".."),
        encoding: "utf8",
        timeout: 30000,
        input: JSON.stringify({
          id: sample.id,
          base: 1,
          operations: [update("title", { content: "Next version" })],
        }),
      },
    );
    assert.equal(child.status, mode === "crash" ? 83 : 1, child.stderr);
    assert.deepEqual(readFileSync(join(dir, "project.json")), original);
    const pending = readdirSync(dir).filter((name) =>
      name.startsWith(".pending-"),
    );
    if (mode === "rollback") {
      assert.equal(pending.length, 0);
      assert.deepEqual(
        readFileSync(join(dir, "previews", "overview.html")),
        previous,
      );
      assert.equal(run("list").revision, 1);
      assert.ok(!existsSync(join(dir, "history", sample.id, "2")));
      return;
    }
    assert.equal(pending.length, 1);
    const stage = join(dir, pending[0]);
    const plan = JSON.parse(readFileSync(join(stage, "plan.json")));
    const slot = plan.find((row) => row.key === "previews/overview.html").slot;
    assert.deepEqual(readFileSync(join(stage, slot + ".old")), previous);
    if (mode === "crash") {
      assert.match(run("list", {}, true), /Project locked/);
      assert.equal(readFileSync(join(dir, ".lock"), "utf8"), String(child.pid));
      const recover = (...args) =>
        spawnSync(process.execPath, [resolve("engine/rescue.mjs"), ...args], {
          cwd: join(dir, ".."),
          maxBuffer: 16000000,
        });
      assert.equal(JSON.parse(recover().stdout).revision, 1);
      const restored = recover(sample.id);
      assert.equal(restored.status, 0);
      assert.deepEqual(
        restored.stdout,
        readFileSync(join(dir, "history", sample.id, "1", "design.duka")),
      );
      const fresh = workspace(t);
      fresh.run("import", { id: "rescued", base: 0, document: JSON.parse(restored.stdout) });
      assert.deepEqual(
        Buffer.from(fresh.run("preview", { id: "rescued" }).png, "base64"),
        readFileSync(join(dir, "history", sample.id, "1", "preview.png")),
      );
      assert.equal(recover(sample.id, "2").status, 1);
      assert.equal(recover("../unsafe").status, 1);
      const snapshot = join(dir, "history", sample.id, "1", "design.duka");
      writeFileSync(snapshot, "{}");
      const rejected = recover(sample.id);
      assert.equal(rejected.status, 1);
      assert.equal(rejected.stdout.length, 0);
      assert.equal(readFileSync(join(dir, ".lock"), "utf8"), String(child.pid));
      // Only remove this test child's lock after it has exited.
      unlinkSync(join(dir, ".lock"));
    }
    assert.match(run("edit", sample, true), /Incomplete project write/);
    assert.deepEqual(readFileSync(join(stage, slot + ".old")), previous);
  });
}

test("selection paths respect rounded clipping, rotations, polygons, strokes and holes",async t=>{
  const {createCanvas,Path2D}=await import("@napi-rs/canvas");
  const ctx=createCanvas(900,540).getContext("2d");
  const {run}=workspace(t),id=sample.id;
  const ops=[sample.operations[0]];
  function insert(type,id,x,more={},parentId="screen"){
    ops.push({op:"insert",parentId,node:{type,id,x,name:id,y:0,width:100,height:100,fills:[{type:"solid",color:"#123456"}],...more}});
  }
  insert("frame","clip",0,{clipContent:true,cornerRadius:[50,0,0,0],rotation:90});
  insert("rect","inner",0,{},"clip");
  insert("rect","hidden",0,{width:5,height:5},"clip");
  insert("ellipse","oval",100);
  insert("polygon","tri",200,{sides:3});
  insert("path","ring",300,{d:"M0 0H100V100H0Z M25 25H75V75H25Z",fillRule:"evenodd"});
  insert("path","slash",400,{d:"M0 0L100 100",fills:[],strokes:[{color:"#000000",width:6}]});
  insert("rect","rounded",500,{cornerRadius:50});
  insert("line","down",600,{x2:100,y2:100});
  insert("line","up",800,{x2:-100,y2:100});
  run("edit",{id,base:0,operations:ops});
  const boxes=run("list",{previewId:id,inspect:true,editor:true}).preview.boxes;
  function inside(id,x,y){
    const {d,rule}=boxes.find(b=>b.id===id).hit;
    return ctx.isPointInPath(new Path2D(d),x,y,rule);
  }
  assert.ok(!boxes.some(b=>b.id==="hidden"));
  for(const key of ["clip","inner"]){
    assert.equal(inside(key,98,2),false,key);
    assert.equal(inside(key,2,2),true,key);
  }
  assert.equal(inside("oval",101,1),false);
  assert.equal(inside("oval",150,50),true);
  assert.equal(inside("tri",202,3),false);
  assert.equal(inside("tri",250,40),true);
  assert.equal(inside("ring",350,50),false);
  assert.equal(inside("ring",310,50),true);
  assert.equal(inside("slash",450,50),true);
  assert.equal(inside("slash",450,30),false);
  assert.equal(inside("rounded",502,2),false);
  assert.equal(inside("rounded",550,50),true);
  assert.equal(inside("down",650,50),true);
  assert.equal(inside("down",650,30),false);
  assert.equal(inside("up",775,25),true);
  assert.equal(inside("up",775,75),false);
});

test("pixel coverage follows transparent images, contain padding, parent rotation and dash gaps", async t => {
  const {createCanvas} = await import("@napi-rs/canvas");
  const source = createCanvas(100,50);
  source.getContext("2d").fillRect(0,0,50,50);
  const src = "data:image/png;base64,"+source.toBuffer("image/png").toString("base64");
  const {run} = workspace(t), id = sample.id;
  const operations = [sample.operations[0]];
  const add = (type,id,x,props,parentId="screen") => operations.push({
    op:"insert",parentId,node:{type,id,x,y:0,name:id,width:100,height:100,fills:[],...props}
  });
  const strokes = [{width:6,cap:"butt",color:"#222222",dashPattern:[10,10]}];
  add("image","photo",0,{src,objectFit:"contain"});
  add("frame","holder",100,{rotation:90});
  add("image","rotated",0,{src,objectFit:"contain"},"holder");
  add("path","dashed",200,{d:"M0 50H100",strokes});
  add("line","line",300,{x2:100,y2:100,strokes});
  add("image","backed",400,{src,objectFit:"contain",fills:[{type:"solid",color:"#123456"}]});
  run("edit",{id,base:0,operations});
  const {boxes}=run("list",{previewId:id,inspect:true,editor:true}).preview;
  const mask=id=>boxes.find(b=>b.id===id).coverage;
  function covers(id,x,y){
    const m=mask(id), i=(y-m.y)*m.width+x-m.x;
    return !!(Buffer.from(m.bits,"base64")[i>>3] & (1<<(i&7)));
  }
  assert.ok(covers("photo",20,50));
  assert.ok(!covers("photo",80,50));
  assert.ok(!covers("photo",20,10));
  assert.ok(covers("rotated",150,20));
  assert.ok(!covers("rotated",150,80));
  assert.ok(covers("dashed",205,50));
  assert.ok(!covers("dashed",215,50));
  assert.ok(covers("line",303,3));
  assert.ok(!covers("line",310,10));
  assert.equal(mask("backed"),undefined);
});

test("opaque image hint preserves letterboxing and older project selection", async t => {
  const {createCanvas} = await import("@napi-rs/canvas");
  const source = createCanvas(20,10);
  source.getContext("2d").fillRect(0,0,20,10);
  const {run,dir}=workspace(t), id=sample.id;
  const operations=[sample.operations[0], ...["cover","contain"].map((objectFit,i)=>({
    op:"insert",parentId:"screen",node:{type:"image",name:objectFit,id:objectFit,
      objectFit,x:100*i,width:100,height:100,fills:[],src:source.toDataURL()}
  }))];
  run("edit",{id,base:0,operations});
  const project=run("list",{previewId:id});
  assert.equal(project.screens[id].versions[0].opaqueImages,true);
  assert.ok(project.preview.boxes.find(b=>b.id==="contain").coverage);
  assert.equal(project.preview.boxes.find(b=>b.id==="cover").coverage,undefined);
  const file=join(dir,"project.json");
  const index=JSON.parse(readFileSync(file,"utf8"));
  delete index.screens[id].versions[0].opaqueImages;
  writeFileSync(file,JSON.stringify(index));
  assert.deepEqual(run("preview",{id}),project.preview);
});

test("coverage budget keeps every layer selectable after sixteen megapixels", async t => {
  const {createCanvas}=await import("@napi-rs/canvas");
  const source=createCanvas(8,8);
  source.getContext("2d").fillRect(0,0,4,8);
  const src=source.toDataURL(), {run}=workspace(t), id=sample.id;
  const root=structuredClone(sample.operations[0]);
  root.node.width=root.node.height=1024;
  const operations=[root];
  for(let i=0;i<17;i++) operations.push({
    op:"insert",parentId:"screen",node:{type:"image",id:"layer"+i,name:"Layer "+i,
      src,width:1024,height:1024,x:0,y:0,fills:[]}
  });
  run("edit",{id,base:0,operations});
  const preview=run("list",{previewId:id,inspect:true,editor:true}).preview;
  const images=preview.boxes.filter(b=>b.type==="image");
  assert.equal(images.length,17);
  const bytes=images.slice(0,16).reduce((total,box)=>total+Buffer.from(box.coverage.bits,"base64").length,0);
  assert.equal(bytes,2097152);
  assert.equal(images[16].coverage,undefined);
  assert.deepEqual(images[16].polygon,[[0,0],[1024,0],[1024,1024],[0,1024]]);
  assert.ok(images[16].style.editable);
});
