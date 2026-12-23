import { layout, check } from "./package-layout.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
for (const [os, dir, node, suffix] of [
  ["win32", "", "node.exe", "-msvc"],
  ["darwin", "Contents/Resources", "node", ""],
  ["linux", "usr/lib/Duka", "node", "-gnu"],
])
  for (const arch of ["x64", "arm64"])
    test(os + " " + arch + " package resources and native canvas", (t) => {
      const root = mkdtempSync(join(tmpdir(), "Duka Café "));
      t.after(() => rmSync(root, { recursive: true, force: true }));
      const app = join(root, "Duka.app"),
        source = join(root, "src"),
        target = os + "-" + arch + suffix;
      assert.equal(layout(app, os, arch).resource, join(app, dir));
      const canvas =
        "seed/node_modules/@napi-rs/canvas-" +
        target +
        "/skia." +
        target +
        ".node";
      const files = [
        "host/main.mjs",
        "host/selftest.mjs",
        "seed/" + node,
        "seed/duka.mjs",
        "seed/skill/SKILL.md",
        "seed/licenses/NODE-LICENSE",
        "seed/revision",
        canvas,
      ];
      for (const base of [source, join(app, dir)])
        for (const file of files) {
          mkdirSync(dirname(join(base, file)), { recursive: true });
          writeFileSync(join(base, file), file);
        }
      assert.equal(check(app, os, arch, source), files.length);
      assert.throws(
        () => check(app, os, arch === "x64" ? "arm64" : "x64", source),
        /ENOENT/,
      );
      const extra = join(app, dir, "host", "unexpected.mjs");
      writeFileSync(extra, "unexpected");
      assert.throws(() => check(app, os, arch, source), /Unexpected/);
      rmSync(extra);
      writeFileSync(join(app, dir, canvas), "broken");
      assert.throws(() => check(app, os, arch, source), /mismatch/);
    });
