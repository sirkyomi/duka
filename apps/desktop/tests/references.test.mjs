import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { prepareImages } from "../src-tauri/host/codex.mjs";
import { dispatch } from "../src-tauri/host/workspace.mjs";

test("reference input rejects paths, unknown MIME types and oversized requests", () => {
  for (const bad of [
    null,
    ["/etc/file"],
    ["data:image/svg+xml;base64,YQ=="],
    ["data:image/png;base64," + "a".repeat(1400001)],
    Array(5).fill(""),
  ]) {
    assert.throws(() => prepareImages(bad, "", () => {}), /Bild/);
  }
});
test("references stay separate from prompts and the engine rejects corrupt bytes", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "duka references "));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const folder = join(root, "project");
  mkdirSync(folder);
  const seed = resolve("src-tauri/seed"),
    shared = join(root, "shared");
  const send = (action, data, generate) =>
    dispatch(
      { folder, shared, action, data },
      seed,
      () => {},
      new AbortController().signal,
      { generate },
    );
  const { id } = await send("create", {});
  const raw = readFileSync("src-tauri/icons/32x32.png");
  const src = "data:image/png;base64," + raw.toString("base64");
  const data = { id, prompt: "[Referenzbild 1]", revision: 0, images: [src] };
  const tmp = join(root, "temporary");
  mkdirSync(tmp);
  await send("generate", data, async ({ images, validateImage, prompt }) => {
    assert.ok(!prompt.includes(src));
    assert.deepEqual(prepareImages(images, tmp, validateImage), [
      "reference-1.png",
    ]);
    assert.deepEqual(readFileSync(join(tmp, "reference-1.png")), raw);
    const invalid = join(root, "invalid");
    mkdirSync(invalid);
    assert.throws(
      () =>
        prepareImages(["data:image/png;base64,YQ=="], invalid, validateImage),
      /image|PNG|format|invalid/i,
    );
    return JSON.parse(readFileSync("../../engine/tests/dashboard.json"));
  });
});
