import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { mkdtempSync } from "node:fs";

const { platform, arch } = process;
const win = platform === "win32";
const suffix = platform === "linux" ? "-gnu" : win ? "-msvc" : "";
const binary = win ? "node.exe" : "node";
const name = "duka-" + platform + "-" + arch + ".tar.gz";
const dir = mkdtempSync(join(tmpdir(), "duka-pack-"));
function copy(src, dest) {
  const target = join(dir, dest);
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(src, target);
}
try {
  copy(process.execPath, binary);
  const license = ["LICENSE", "LICENSE.txt", "../LICENSE", "../LICENSE.txt"]
    .map((p) => resolve(dirname(process.execPath), p))
    .find(existsSync);
  if (license) copy(license, "NODE-LICENSE");
  else {
    const url =
      "https://raw.githubusercontent.com/nodejs/node/" +
      process.version +
      "/LICENSE";
    const response = await fetch(url);
    if (!response.ok) throw Error("Missing Node license");
    writeFileSync(join(dir, "NODE-LICENSE"), await response.text());
  }
  copy("dist/duka.mjs", "duka.mjs");
  copy("LICENSE", "LICENSE");
  copy("node_modules/zod/LICENSE", "ZOD-LICENSE");
  for (const pkg of ["canvas", "canvas-" + platform + "-" + arch + suffix]) {
    const path = "node_modules/@napi-rs/" + pkg;
    cpSync(path, join(dir, path), { recursive: true });
  }
  const bundledFonts = [
    { family: "ibm-plex-sans", weights: [400, 500, 600, 700] },
    { family: "ibm-plex-mono", weights: [400, 500, 600, 700] },
    { family: "instrument-serif", weights: [400] },
    { family: "plus-jakarta-sans", weights: [400, 500, 600, 700] },
  ];
  for (const { family, weights } of bundledFonts) {
    const base = "node_modules/@fontsource/" + family + "/";
    for (const entry of [
      "LICENSE",
      "package.json",
      ...weights.map(
        (w) => "files/" + family + "-latin-" + w + "-normal.woff",
      ),
    ])
      copy(base + entry, base + entry);
  }
  writeFileSync(
    join(dir, win ? "duka.cmd" : "duka"),
    win
      ? '@echo off\r\n"%~dp0node.exe" "%~dp0duka.mjs" %*\r\n'
      : '#!/bin/sh\nbase=$(dirname "$0")\nexec "$base/node" "$base/duka.mjs" "$@"\n',
    { mode: 0o755 },
  );
  const archive = join("dist", name);
  execFileSync("tar", ["-czf", archive, "-C", dir, "."]);
  writeFileSync(
    archive + ".sha256",
    createHash("sha256").update(readFileSync(archive)).digest("hex") +
      "  " +
      name +
      "\n",
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
