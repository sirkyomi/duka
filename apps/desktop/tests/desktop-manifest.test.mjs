import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { tmpdir } from "node:os";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { desktopManifest, verifyDesktop } from "../desktop-manifest.mjs";
const pem = (key) => key.export({ format: "pem", type: "spki" });
for (const [target, ext] of [
  ["linux-x64", "deb"],
  ["darwin-arm64", "dmg"],
  ["win32-x64", "exe"],
]) {
  test("detached archive verification for " + target, async (t) => {
    const dir = mkdtempSync(join(tmpdir(), "Duka Café "));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const file = join(dir, "Duka." + ext);
    writeFileSync(file, "test archive");
    const m = await desktopManifest(file, target);
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    const sig = sign(null, m, privateKey);
    const check = (key = publicKey, text = m, platform = target) =>
      verifyDesktop(file, platform, text, sig, pem(key));
    await check();
    await assert.rejects(
      check(generateKeyPairSync("ed25519").publicKey),
      /signature/,
    );
    await assert.rejects(
      check(publicKey, Buffer.concat([m, Buffer.from(" ")])),
      /signature/,
    );
    await assert.rejects(
      check(
        publicKey,
        m,
        target.split("-")[0] + (target.endsWith("x64") ? "-arm64" : "-x64"),
      ),
      /mismatch/,
    );
    await assert.rejects(desktopManifest(file, "invalid-x64"), /Unsupported/);
    writeFileSync(file, "fake archive");
    await assert.rejects(check(), /mismatch/);
  });
}
