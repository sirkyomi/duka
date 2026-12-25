// Build on the target OS/architecture. Nothing is downloaded at app startup.
import {
  cpSync,
  readdirSync,
  writeFileSync,
  readFileSync,
  mkdtempSync,
  renameSync,
  rmSync,
} from "node:fs";
import { join, dirname } from "node:path";
import { createHash, createPublicKey } from "node:crypto";
const root = "../../",
  dir = mkdtempSync("src-tauri/seed-");
try {
  const copy = (from, to) => cpSync(from, join(dir, to), { recursive: true });
  copy(process.execPath, process.platform === "win32" ? "node.exe" : "node");
  copy(root + "dist/duka.mjs", "duka.mjs");
  copy(root + "skills/duka", "skill");
  copy(root + "engine/licenses", "licenses");
  copy(root + "node_modules/zod/LICENSE", "licenses/ZOD-LICENSE");
  copy(root + "LICENSE", "licenses/DUKA-LICENSE");
  writeFileSync(
    join(dir, "licenses/NODE-LICENSE"),
    readFileSync(
      process.env.NODE_LICENSE || join(dirname(process.execPath), "../LICENSE"),
    ),
  );
  for (const family of readdirSync(root + "node_modules/@fontsource")) {
    const base = "node_modules/@fontsource/" + family + "/";
    for (const name of [
      "package.json",
      "LICENSE",
      ...readdirSync(root + base + "files")
        .filter(
          (n) => n.startsWith(family + "-latin-") && n.endsWith("-normal.woff"),
        )
        .map((n) => "files/" + n),
    ])
      copy(root + base + name, base + name);
  }
  const modules = "node_modules/@napi-rs/";
  for (const name of readdirSync(root + modules)) {
    if (
      name === "canvas" ||
      name.startsWith("canvas-" + process.platform + "-" + process.arch)
    )
      copy(root + modules + name, modules + name);
  }
  if (process.env.DUKA_RELEASE_PUBLIC_KEY) {
    const pem = readFileSync(process.env.DUKA_RELEASE_PUBLIC_KEY, "utf8");
    if (!pem.startsWith("-----BEGIN PUBLIC KEY-----"))
      throw Error("Expected public key");
    const key = createPublicKey(pem);
    if (key.asymmetricKeyType !== "ed25519") throw Error("Expected Ed25519");
    writeFileSync(
      join(dir, "release-public.pem"),
      key.export({ format: "pem", type: "spki" }),
    );
  }
  const digest = createHash("sha256");
  for (const name of readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .sort((a, b) => a.name.localeCompare(b.name))) {
    digest.update(readFileSync(join(name.parentPath, name.name)));
  }
  writeFileSync(join(dir, "revision"), digest.digest("hex"));
  rmSync("src-tauri/seed", { recursive: true, force: true, maxRetries: 5 });
  renameSync(dir, "src-tauri/seed");
} catch (err) {
  rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  throw err;
}
