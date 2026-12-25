import {
  copyFileSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  lstatSync,
  renameSync,
  unlinkSync,
  rmdirSync,
  rmSync,
  mkdtempSync,
} from "node:fs";
import { dirname, join, resolve, sep } from "node:path";

const root = resolve(".duka");
function path(key) {
  const dest = resolve(root, key);
  if (!dest.startsWith(root + sep)) throw Error("Outside project");
  for (let p = dest; p !== dirname(root); p = dirname(p)) {
    if (lstatSync(p, { throwIfNoEntry: false })?.isSymbolicLink())
      throw Error("Unexpected symlink " + p);
  }
  return dest;
}
export const exists = (key) =>
  !!lstatSync(path(key), { throwIfNoEntry: false });
export const bytes = (key) => readFileSync(path(key));
export const read = (key) => JSON.parse(bytes(key));
export const json = (value) => JSON.stringify(value, null, 2) + "\n";

// A crash can leave a partial transaction. Never replay paths from a project.
function pending() {
  return readdirSync(root).some((name) => name.startsWith(".pending-"));
}

export function publish(files) {
  const temp = mkdtempSync(join(root, ".pending-"));
  const undo = [];
  let preserve = false;
  function ensureDirectory(dir) {
    if (dir === root || lstatSync(dir, { throwIfNoEntry: false })) return;
    ensureDirectory(dirname(dir));
    mkdirSync(dir);
    undo.push(() => rmdirSync(dir));
  }
  try {
    const plan = [];
    for (const [key, data] of files) {
      const dest = path(key);
      const old = exists(key);
      if (old && !lstatSync(dest).isFile()) throw Error("Not a file: " + dest);
      const slot = String(plan.length);
      const staged = join(temp, slot);
      writeFileSync(staged, data);
      if (old) copyFileSync(dest, staged + ".old");
      plan.push({ key, slot, old });
    }
    writeFileSync(join(temp, "plan.json"), json(plan), { mode: 0o600 });
    // The index commits the revision. Keep the previous index visible until then.
    plan.sort(
      (a, b) =>
        Number(a.key === "project.json") - Number(b.key === "project.json"),
    );
    for (const { key, slot, old } of plan) {
      const dest = path(key);
      const staged = join(temp, slot);
      ensureDirectory(dirname(dest));
      renameSync(staged, dest);
      undo.push(
        old ? () => renameSync(staged + ".old", dest) : () => unlinkSync(dest),
      );
    }
  } catch (error) {
    for (const rollback of undo.reverse()) {
      try {
        rollback();
      } catch {
        preserve = true;
      }
    }
    if (preserve)
      throw Error("Incomplete project write. Backups retained in " + temp, {
        cause: error,
      });
    throw error;
  } finally {
    if (!preserve) rmSync(temp, { recursive: true, force: true });
  }
}

export async function locked(action) {
  mkdirSync(root, { recursive: true });
  const lock = path(".lock");
  try {
    writeFileSync(lock, String(process.pid), { flag: "wx" });
  } catch (error) {
    if (error.code === "EEXIST")
      throw Error("Project locked. Another process may be active.");
    throw error;
  }
  try {
    if (pending())
      throw Error("Incomplete project write. Inspect .duka before continuing.");
    return await action();
  } finally {
    unlinkSync(lock);
  }
}
