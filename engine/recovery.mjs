// Read only committed entries. Never acquire a lock or replay a journal.
import { createHash } from "node:crypto";
import { bytes } from "./store.mjs";

export function recover({ id, version, fingerprint } = {}) {
  const raw = bytes("project.json");
  const key = createHash("sha256").update(raw).digest("hex");
  if (fingerprint !== undefined && key !== fingerprint)
    throw Error("Project index changed");
  const project = JSON.parse(raw);
  if (
    project.format !== 1 ||
    !Number.isSafeInteger(project.revision) ||
    !project.screens ||
    Array.isArray(project.screens) ||
    typeof project.screens !== "object"
  )
    throw Error("Unknown project format");
  const screens = Object.entries(project.screens)
    .filter(
      ([name, row]) =>
        /^[a-z0-9][a-z0-9_-]{0,79}$/.test(name) &&
        Number.isSafeInteger(row?.latest) &&
        row.latest > 0 &&
        Array.isArray(row.versions),
    )
    .map(([id, row]) => ({ id, latest: row.latest }));
  if (id === undefined)
    return { revision: project.revision, fingerprint: key, screens };
  const item = screens.find((s) => s.id === id);
  if (!item) throw Error("Unknown screen");
  if (version === undefined) version = item.latest;
  if (!Number.isSafeInteger(version) || version < 1 || version > item.latest)
    throw Error("Unknown version");
  const data = bytes("history/" + id + "/" + version + "/design.duka");
  const digest = createHash("sha256")
    .update(data.toString().replaceAll("\r\n", "\n"))
    .digest("hex");
  if (digest !== project.screens[id].versions[version - 1]?.sha256)
    throw Error("Snapshot differs from project index");
  JSON.parse(data);
  return data;
}
