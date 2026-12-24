import { createHash, verify, randomUUID } from "node:crypto";
import {
  existsSync,
  readFileSync,
  readdirSync,
  lstatSync,
  writeFileSync,
  renameSync,
  mkdirSync,
  unlinkSync,
} from "node:fs";
import { isAbsolute, join, relative } from "node:path";

// Release directories must be immutable. Sign the manifest outside the app.
export function inventory(root) {
  const digest = createHash("sha256");
  function visit(dir, prefix) {
    for (const name of readdirSync(dir).sort()) {
      const file = join(dir, name);
      const item = lstatSync(file);
      if (item.isDirectory()) visit(file, prefix + name + "/");
      else if (item.isFile()) {
        const hash = createHash("sha256")
          .update(readFileSync(file))
          .digest("hex");
        digest.update(JSON.stringify([prefix + name, hash]));
      } else throw Error("Keine Verknüpfungen in einem Release.");
    }
  }
  if (!lstatSync(root).isDirectory()) throw Error("Kein Release-Ordner.");
  visit(root, "");
  return digest.digest("hex");
}

export function signedRelease(seed, shared, kind, validate) {
  const key = join(seed, "release-public.pem");
  const dir = join(shared, "updates", kind);
  if (!existsSync(key) || !existsSync(dir)) return {};
  const receipt = join(dir, "accepted.json");
  const read = (name) => JSON.parse(readFileSync(join(dir, name), "utf8"));
  function check(envelope) {
    const { manifest, signature } = envelope;
    if (
      !verify(
        null,
        Buffer.from(manifest),
        readFileSync(key),
        Buffer.from(signature, "base64"),
      )
    )
      throw Error("Signatur fehlt.");
    const m = JSON.parse(manifest);
    if (
      m.kind !== kind ||
      m.protocol !== 1 ||
      !Number.isSafeInteger(m.sequence) ||
      m.sequence < 1 ||
      m.target !==
        (kind === "skill" ? "any" : process.platform + "-" + process.arch) ||
      !/^[a-f0-9]{64}$/.test(m.digest)
    )
      throw Error("Release nicht kompatibel.");
    return m;
  }
  function load(m) {
    const path = join(dir, m.digest);
    if (inventory(path) !== m.digest) throw Error("Release verändert.");
    validate(path);
    return path;
  }
  let last;
  try {
    if (existsSync(receipt)) last = check(read("accepted.json"));
    if (!existsSync(join(dir, "next.json")))
      return { path: last && load(last) };
    const envelope = read("next.json"),
      m = check(envelope);
    if (
      last &&
      (m.sequence < last.sequence ||
        (m.sequence === last.sequence && m.digest !== last.digest))
    )
      throw Error("Älteres Release.");
    const path = load(m);
    if (m.sequence !== last?.sequence)
      atomic(receipt, JSON.stringify(envelope));
    return { path };
  } catch {
    const warning =
      "Update für " + (kind === "engine" ? "Engine" : "Skill") + " verworfen.";
    try {
      return { path: last && load(last), warning };
    } catch {
      return { warning };
    }
  }
}
function atomic(path, content, mode = 0o600) {
  const temp = path + "." + randomUUID();
  writeFileSync(temp, content, { flag: "wx", mode });
  try {
    renameSync(temp, path);
  } catch (e) {
    unlinkSync(temp);
    throw e;
  }
}

export function launcher(shared, engine) {
  const bin = join(shared, "bin");
  mkdirSync(bin, { recursive: true });
  const win = process.platform === "win32";
  const name = join(bin, win ? "duka.cmd" : "duka");
  const marker = win
    ? "@rem Duka managed CLI"
    : "#!/bin/sh\n# Duka managed CLI";
  const quoted = "'" + engine.replaceAll("'", "'\\''") + "'";
  const rel = win ? relative(bin, engine) : "";
  const winRoot =
    win && rel && !isAbsolute(rel) && !/[^\x20-\x7e]/.test(rel)
      ? "%~dp0" + rel.replaceAll("%", "%%")
      : engine.replaceAll("%", "%%");
  const value = win
    ? marker +
      '\r\n@setlocal DisableDelayedExpansion\r\n@set "DUKA_ROOT=' +
      winRoot +
      '"\r\n@"%DUKA_ROOT%\\node.exe" "%DUKA_ROOT%\\duka.mjs" %*\r\n'
    : marker +
      "\nroot=" +
      quoted +
      '\nexec "$root/node" "$root/duka.mjs" "$@"\n';
  if (existsSync(name)) {
    if (!lstatSync(name).isFile()) return;
    const old = readFileSync(name, "utf8");
    if (!old.startsWith(marker) || old === value) return;
  }
  atomic(name, value, 0o700);
}
