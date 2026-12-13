import {
  mkdirSync,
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

// Prepare everything before replacing files. Keep the index last and undo failed writes.
export function publish(files) {
  const temp = mkdtempSync(join(root, ".pending-"));
  const undo = [];
  function ensureDirectory(dir) {
    if (dir === root || lstatSync(dir, { throwIfNoEntry: false })) return;
    ensureDirectory(dirname(dir));
    mkdirSync(dir);
    undo.push(() => rmdirSync(dir));
  }
  try {
    for (const [key, data] of files) {
      const dest = path(key);
      ensureDirectory(dirname(dest));
      const staged = join(temp, String(undo.length));
      writeFileSync(staged, data);
      if (exists(key)) {
        if (!lstatSync(dest).isFile()) throw Error("Not a file: " + dest);
        renameSync(dest, staged + ".old");
        undo.push(() => renameSync(staged + ".old", dest));
      }
      renameSync(staged, dest);
      undo.push(() => unlinkSync(dest));
    }
  } catch (error) {
    for (const rollback of undo.reverse()) rollback();
    throw error;
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

export async function locked(action) {
  mkdirSync(root, { recursive: true });
  const lock = path(".lock");
  writeFileSync(lock, String(process.pid), { flag: "wx" });
  try {
    return await action();
  } finally {
    unlinkSync(lock);
  }
}
