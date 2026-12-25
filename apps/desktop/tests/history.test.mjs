import test from "node:test";
import assert from "node:assert/strict";
import {
  historyFor,
  lastScreen,
  rememberScreen,
  clearHistory,
  recentTurns,
} from "../src-tauri/host/history.mjs";
import {
  mkdtempSync,
  mkdirSync,
  rmSync,
  writeFileSync,
  readdirSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
test("separates same-name projects, limits turns and handles corrupt data", (t) => {
  const root = mkdtempSync(join(tmpdir(), "history-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const [a, b] = ["a", "b"].map((n) => {
    const dir = join(root, n, "project", ".duka");
    mkdirSync(dir, { recursive: true });
    return dir;
  });
  rememberScreen(root, a, "settings");
  assert.equal(lastScreen(root, a), "settings");
  assert.equal(lastScreen(root, b), undefined);
  const views = join(root, "views");
  writeFileSync(join(views, readdirSync(views)[0]), "{");
  assert.equal(lastScreen(root, a), undefined);
  const turn = { prompt: "Hallo", note: "Fertig", screen: "x", revision: 1 };
  for (let revision = 1; revision <= 101; revision++)
    historyFor(root, a, { ...turn, revision });
  assert.deepEqual(historyFor(root, b).history, []);
  const { history } = historyFor(root, a);
  assert.equal(history.length, 100);
  assert.equal(history.at(-1).revision, 2);
  const dir = join(root, "history");
  writeFileSync(join(dir, readdirSync(dir)[0]), "{");
  assert.ok(historyFor(root, a, turn).historyError);
  historyFor(root, b, turn);
  clearHistory(root, a);
  assert.deepEqual(historyFor(root, b).history, [turn]);
  assert.deepEqual(historyFor(root, a).history, []);
});

test("only recent same-screen text in chronological order, respecting revision and size", () => {
  const rows = Array.from({ length: 10 }, (_, i) => ({
    prompt: String(10 - i),
    note: "OK",
    screen: i === 2 ? "other" : "home",
    revision: 10 - i,
    images: ["private"],
  }));
  assert.deepEqual(
    recentTurns(rows, "home", 9),
    ["4", "5", "6", "7", "9"].map((request) => ({ request, summary: "OK" })),
  );
  rows[1].prompt = "x".repeat(9000);
  rows[3].prompt = "x".repeat(4000);
  assert.equal(recentTurns(rows, "home", 9).length, 1);
  assert.deepEqual(recentTurns(rows, "unknown", 9), []);
});
