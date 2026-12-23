import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { lstatSync, readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";

export function layout(root, platform, arch) {
  if (
    !["win32", "darwin", "linux"].includes(platform) ||
    !["x64", "arm64"].includes(arch)
  )
    throw Error("Unsupported platform");
  const windows = platform === "win32";
  const resource =
    platform === "darwin"
      ? join(root, "Contents", "Resources")
      : windows
        ? root
        : join(root, "usr", "lib", "Duka");
  const runtime = windows ? "node.exe" : "node";
  const target =
    platform +
    "-" +
    arch +
    { win32: "-msvc", linux: "-gnu", darwin: "" }[platform];
  return { resource, runtime, target };
}
function hash(file) {
  if (!lstatSync(file).isFile()) throw Error("Not a regular file: " + file);
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}
export function check(
  root,
  platform = process.platform,
  arch = process.arch,
  source = resolve("src-tauri"),
) {
  const { resource, runtime, target } = layout(root, platform, arch);
  for (const path of [
    "host/main.mjs",
    "host/selftest.mjs",
    "seed/" + runtime,
    "seed/duka.mjs",
    "seed/skill/SKILL.md",
    "seed/licenses/NODE-LICENSE",
    "seed/revision",
    "seed/node_modules/@napi-rs/canvas-" + target + "/skia." + target + ".node",
  ]) {
    if (!lstatSync(join(resource, path)).isFile())
      throw Error("Missing " + path);
  }
  let count = 0;
  function compare(path) {
    const src = join(source, path),
      dst = join(resource, path);
    if (lstatSync(src).isDirectory()) {
      if (!lstatSync(dst).isDirectory())
        throw Error("Invalid directory: " + path);
      const expected = new Set(readdirSync(src));
      for (const name of readdirSync(dst))
        if (!expected.has(name))
          throw Error("Unexpected packaged resource: " + join(path, name));
      for (const name of expected) compare(join(path, name));
    } else {
      if (hash(src) !== hash(dst)) throw Error("Package mismatch: " + path);
      count++;
    }
  }
  compare("host");
  compare("seed");
  return count;
}
if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  if (!process.argv[2]) throw Error("Pass the extracted package root");
  console.log(check(resolve(process.argv[2])), "packaged files verified");
}
