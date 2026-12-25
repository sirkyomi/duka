// Cross-platform developer benchmark. Fresh CLI processes, warm disk cache, no network.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, readFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";
import { performance } from "node:perf_hooks";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
const images = process.argv.includes("--images");
const engine = resolve(
  process.argv.slice(2).find((arg) => !arg.startsWith("--")) ??
    "src-tauri/seed/duka.mjs",
);
const cwd = mkdtempSync(join(tmpdir(), "duka-scale-"));
const median = (a) => a.sort((x, y) => x - y)[Math.floor(a.length / 2)];
const id = "grid";
const recordMemory =
  process.platform === "linux" &&
  existsSync("/usr/bin/time") &&
  !process.argv.includes("--timing-only");
let peak = 0;
function cli(action, data = {}) {
  const run = spawnSync(
    recordMemory ? "/usr/bin/time" : process.execPath,
    [
      ...(recordMemory ? ["-o", "peak", "-f", "%M", process.execPath] : []),
      engine,
      action,
      "-",
    ],
    {
      cwd,
      input: JSON.stringify(data),
      encoding: "utf8",
      timeout: 120000,
      maxBuffer: 64000000,
    },
  );
  if (run.status !== 0)
    throw Error(run.error?.message || run.stderr.slice(0, 512));
  if (recordMemory)
    peak = Math.max(peak, Number(readFileSync(join(cwd, "peak"), "utf8")));
  return JSON.parse(run.stdout);
}
try {
  cli("init");
  const operations = [
    {
      op: "insert",
      parentId: "root_main",
      node: {
        id: "screen",
        type: "frame",
        name: "Inventory",
        width: 1600,
        height: 2400,
        fills: [{ type: "solid", color: "#ffffff" }],
      },
    },
  ];
  if (images) {
    const { createCanvas } = await import("@napi-rs/canvas");
    const canvas = createCanvas(384, 384),
      ctx = canvas.getContext("2d");
    let seed = 12345;
    for (let i = 0; i < 8; i++) {
      const frame = ctx.createImageData(384, 384);
      for (let j = 0; j < frame.data.length; j++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        frame.data[j] = j % 4 === 3 ? 255 : seed >>> 24;
      }
      ctx.putImageData(frame, 0, 0);
      operations.push({
        op: "insert",
        parentId: "screen",
        node: {
          id: "image" + i,
          type: "image",
          name: "Foto " + i,
          x: 400 * (i % 4),
          y: 400 * Math.floor(i / 4),
          width: 384,
          height: 384,
          src:
            "data:image/png;base64," +
            canvas.toBuffer("image/png").toString("base64"),
        },
      });
    }
  }
  for (let i = 0; i < (images ? 320 : 480); i++)
    operations.push({
      op: "insert",
      parentId: "screen",
      node: {
        id: "label" + i,
        type: "text",
        name: "Label " + i,
        content: "Projekt " + i,
        x: 16 + 200 * (i % 8),
        y: (images ? 808 : 8) + 40 * Math.floor(i / 8),
        width: 180,
        height: 28,
        fontSize: 16,
        fontFamily: "IBM Plex Sans",
        fills: [{ type: "solid", color: "#122333" }],
      },
    });
  cli("edit", { id, base: 0, operations });
  const times = [],
    memory = [];
  let digest;
  for (let i = 0; i < 6; i++) {
    peak = 0;
    const start = performance.now();
    const project = cli("list", { previewId: id, inspect: true, editor: true });
    const preview =
      project.preview ??
      cli("preview", {
        id,
        version: project.screens[id].latest,
        inspect: true,
        editor: true,
      });
    const elapsed = performance.now() - start;
    assert.equal(preview.boxes.length, images ? 329 : 481);
    const bytes = JSON.stringify(preview);
    const hash = createHash("sha256").update(bytes).digest("hex");
    digest ??= hash;
    assert.equal(hash, digest);
    if (i) {
      times.push(Math.round(elapsed));
      memory.push(peak);
    }
    if (i === 5)
      console.log(
        JSON.stringify({
          images: images ? 8 : 0,
          imageBytes: operations.reduce(
            (n, op) =>
              n +
              (op.node.src
                ? Buffer.byteLength(op.node.src.split(",")[1], "base64")
                : 0),
            0,
          ),
          processes: project.preview ? 1 : 2,
          medianMs: median(times),
          medianPeakKiB: recordMemory ? median(memory) : null,
          previewBytes: Buffer.byteLength(bytes),
          digest,
        }),
      );
  }
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
