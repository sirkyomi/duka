import { createHash, randomUUID } from "node:crypto";
import {
  realpathSync,
  statSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  renameSync,
  unlinkSync,
} from "node:fs";
import { join } from "node:path";

function location(shared, meta, area = "history") {
  const key = createHash("sha256")
    .update(
      JSON.stringify([realpathSync.native(meta), statSync(meta).birthtimeMs]),
    )
    .digest("hex");
  return join(shared, area, key + ".json");
}

export function clearHistory(shared, meta) {
  try {
    unlinkSync(location(shared, meta));
  } catch (e) {
    if (e.code !== "ENOENT")
      throw Error("Der lokale Verlauf konnte nicht gelöscht werden.");
  }
}

export function historyFor(shared, meta, turn) {
  try {
    const file = location(shared, meta);
    let history = [];
    try {
      history = JSON.parse(readFileSync(file, "utf8"));
      if (
        !Array.isArray(history) ||
        !history.every(
          (row) =>
            ["prompt", "note", "screen"].every(
              (k) => typeof row?.[k] === "string",
            ) && Number.isInteger(row.revision),
        )
      )
        throw Error("Invalid history");
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
    }
    if (turn) {
      history = [turn, ...history].slice(0, 100);
      mkdirSync(join(shared, "history"), { recursive: true, mode: 0o700 });
      const tmp = file + "." + randomUUID();
      writeFileSync(tmp, JSON.stringify(history), { mode: 0o600, flag: "wx" });
      try {
        renameSync(tmp, file);
      } catch (e) {
        unlinkSync(tmp);
        throw e;
      }
    }
    return { history };
  } catch {
    return {
      history: [],
      historyError: turn
        ? "Entwurf gespeichert. Der lokale Verlauf konnte nicht aktualisiert werden."
        : "Der lokale Verlauf konnte nicht gelesen werden.",
    };
  }
}

// History is newest first. Send only complete turns, in conversation order.
export function recentTurns(history, screen, revision) {
  const turns = [];
  let remaining = 12000;
  for (const row of history) {
    if (row.screen !== screen || row.revision > revision || row.revision < 1)
      continue;
    const size = row.prompt.length + row.note.length;
    if (size > remaining) break;
    remaining -= size;
    turns.unshift({ request: row.prompt, summary: row.note });
    if (turns.length === 5) break;
  }
  return turns;
}

// Keep navigation independent of conversation consent and project files.
export function lastScreen(shared, meta) {
  try {
    const screen = JSON.parse(
      readFileSync(location(shared, meta, "views"), "utf8"),
    );
    return typeof screen === "string" ? screen : undefined;
  } catch {
    return undefined;
  }
}
export function rememberScreen(shared, meta, id) {
  try {
    if (lastScreen(shared, meta) === id) return;
    const dest = location(shared, meta, "views");
    mkdirSync(join(shared, "views"), { recursive: true, mode: 0o700 });
    const tmp = dest + "." + randomUUID();
    writeFileSync(tmp, JSON.stringify(id), { flag: "wx", mode: 0o600 });
    try {
      renameSync(tmp, dest);
    } catch (e) {
      unlinkSync(tmp);
      throw e;
    }
  } catch {
    return "Zuletzt geöffneter Screen konnte nicht gespeichert werden.";
  }
}
