// Exercise extracted packages in a disposable profile. Never alter the input bundles.
import { createCanvas } from "@napi-rs/canvas";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  copyFileSync,
  chmodSync,
  lstatSync,
  readdirSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { layout } from "./package-layout.mjs";

const deb = process.argv[2] === "--deb";
if (deb && process.platform !== "linux")
  throw Error("The dpkg test requires Linux");
if (deb && process.getuid?.() === 0)
  throw Error("Run the disposable dpkg test as an unprivileged user");
const [first, second = first] = process.argv.slice(deb ? 3 : 2);
if (!first)
  throw Error(
    "Pass an extracted application root and optionally an upgrade root",
  );
const home = mkdtempSync(join(tmpdir(), "Duka Café – lifecycle "));
const root = join(home, "root");
const app = deb ? join(root, "usr/lib/Duka") : join(home, "application"),
  folder = join(home, "project"),
  shared = join(home, "shared");
const win = process.platform === "win32";
const env = {
  HOME: home,
  USERPROFILE: home,
  TEMP: home,
  TMP: home,
  TMPDIR: home,
  PATH: "",
};
if (win) env.SystemRoot = process.env.SystemRoot;
const options = {
  cwd: folder,
  env,
  timeout: 60000,
  windowsHide: true,
  maxBuffer: 16000000,
};
const wipe = (path) =>
  rmSync(path, { recursive: true, force: true, maxRetries: 5 });
function dpkg(...args) {
  execFileSync(
    "dpkg",
    [
      "--root=" + root,
      "--log=" + join(home, "dpkg.log"),
      "--force-not-root",
      ...args,
    ],
    {
      timeout: 120000,
    },
  );
}
function copyTree(src, dst) {
  mkdirSync(dst, { recursive: true });
  for (const name of readdirSync(src)) {
    const from = join(src, name),
      to = join(dst, name);
    const item = lstatSync(from);
    if (item.isDirectory()) copyTree(from, to);
    else if (item.isFile()) {
      copyFileSync(from, to);
      if (!win) chmodSync(to, item.mode & 0o777);
    } else throw Error("Unexpected entry in package: " + name);
  }
}
function install(path) {
  if (deb) {
    assert.equal(
      execFileSync("dpkg-deb", ["-f", resolve(path), "Package"], {
        encoding: "utf8",
      }).trim(),
      "duka",
    );
    dpkg("--unpack", resolve(path));
    return readFileSync(join(app, "seed", "revision"), "utf8").trim();
  }
  const { resource } = layout(resolve(path), process.platform, process.arch);
  for (const name of ["seed", "host"])
    copyTree(join(resource, name), join(app, name));
  return readFileSync(join(app, "seed", "revision"), "utf8").trim();
}
function request(action) {
  const out = execFileSync(
    join(app, "seed", win ? "node.exe" : "node"),
    [join(app, "host", "main.mjs")],
    {
      ...options,
      cwd: app,
      input: JSON.stringify({ action, data: {}, folder, shared }) + "\n",
    },
  );
  const msg = JSON.parse(out.toString().trim().split("\n").at(-1));
  assert.ok(msg.result, msg.error);
  return msg.result;
}
function cli(command, data = {}) {
  const starter = join(shared, "bin", win ? "duka.cmd" : "duka");
  const [file, args] = win
    ? [
        join(env.SystemRoot, "System32", "cmd.exe"),
        ["/d", "/c", "duka.cmd", command, "-"],
      ]
    : [starter, [command, "-"]];
  return JSON.parse(
    execFileSync(file, args, {
      ...options,
      env: win ? { ...env, PATH: join(shared, "bin") } : env,
      input: JSON.stringify(data),
    }),
  );
}
function checkRelease(rev) {
  const launcher = readFileSync(
    join(shared, "bin", win ? "duka.cmd" : "duka"),
    "utf8",
  );
  assert.ok(launcher.includes(rev));
  assert.match(
    readFileSync(join(shared, "releases", rev, "skill", "SKILL.md"), "utf8"),
    /name: duka/,
  );
  assert.equal(cli("capabilities").protocol, 1);
}
try {
  mkdirSync(folder);
  if (deb) mkdirSync(join(root, "var/lib/dpkg"), { recursive: true });
  const previous = install(first);
  const { id } = request("create");
  checkRelease(previous);
  const sample = JSON.parse(
    readFileSync(
      new URL("../../../engine/tests/dashboard.json", import.meta.url),
    ),
  );
  const image = createCanvas(32, 32);
  image.getContext("2d").fillRect(0, 0, 16, 32);
  sample.operations.push({
    op: "insert",
    parentId: "screen",
    node: {
      type: "image",
      id: "upgrade_photo",
      name: "Transparent",
      x: 40,
      y: 40,
      width: 32,
      height: 32,
      fills: [],
      src: image.toDataURL(),
    },
  });
  const checkCoverage = (preview) => {
    const mask = preview.boxes.find(
      (box) => box.id === "upgrade_photo",
    )?.coverage;
    assert.ok(mask, "Missing transparent selection after upgrade");
    const bits = Buffer.from(mask.bits, "base64");
    assert.equal(bits.length, 128);
    assert.equal(bits[0], 255);
    assert.equal(bits[3], 0);
  };
  cli("edit", { id, base: 0, operations: sample.operations });
  const original = request("open");
  assert.ok(original.preview.png);
  const index = () => readFileSync(join(folder, ".duka", "project.json"));
  const before = index();
  if (!deb) wipe(app);
  checkRelease(previous);
  assert.equal(cli("preview", { id, version: 1 }).png, original.preview.png);
  const current = install(second);
  const reopened = request("open");
  checkCoverage(reopened.preview);
  assert.equal(reopened.preview.png, original.preview.png);
  assert.deepEqual(index(), before);
  if (deb) {
    dpkg("--remove", "duka");
    assert.ok(!existsSync(join(root, "usr/bin/duka-desktop")));
    assert.ok(!existsSync(join(app, "seed", "duka.mjs")));
  } else wipe(app);
  checkRelease(current);
  checkCoverage(cli("preview", { id, version: 1 }));
  assert.equal(cli("list").revision, 1);
  assert.deepEqual(index(), before);
  assert.equal(cli("preview", { id, version: 1 }).png, original.preview.png);
  console.log(
    (deb
      ? "Isolated dpkg unpack/remove OK: "
      : "Extracted app lifecycle OK: ") +
      (previous === current ? "reinstall" : "upgrade") +
      ", retained project, standalone CLI and skill, identical preview",
  );
} finally {
  wipe(home);
}
