import test from "node:test";
import assert from "node:assert/strict";
import {
  createOperationStreamParser,
  isAllowedStreamOp,
} from "../src-tauri/host/stream-parser.mjs";

function runChunks(chunks, opts = {}) {
  const intents = [];
  const notes = [];
  const ops = [];
  const parser = createOperationStreamParser({
    onIntent: (v) => intents.push(v),
    onNote: (v) => notes.push(v),
    onOperation: (op, count) => ops.push({ op, count }),
    ...opts,
  });
  for (const chunk of chunks) parser.feed(chunk);
  return { parser, intents, notes, ops };
}

test("streams intent, note, and operations 1 character at a time", () => {
  const payload = JSON.stringify({
    intent: "new",
    note: 'Entwurf mit "Titel" erstellt',
    operations: [
      {
        op: "insert",
        parentId: "root_main",
        node: {
          type: "frame",
          id: "main",
          name: "Hauptseite",
          width: 900,
          height: 600,
          fills: [{ type: "solid", color: "#ffffff" }],
        },
      },
      {
        op: "insert",
        parentId: "main",
        node: {
          type: "text",
          id: "hero",
          name: "Headline {v1} [beta]",
          content: 'Zitat: "Hallo Welt" \\ Pfad',
          width: 320,
          height: 48,
        },
      },
    ],
  });
  const chars = [...payload];
  const { parser, intents, notes, ops } = runChunks(chars);
  assert.deepEqual(intents, ["new"]);
  assert.deepEqual(notes, ['Entwurf mit "Titel" erstellt']);
  assert.equal(ops.length, 2);
  assert.equal(parser.count, 2);
  assert.equal(ops[0].count, 1);
  assert.equal(ops[0].op.node.id, "main");
  assert.equal(ops[1].count, 2);
  assert.equal(ops[1].op.node.name, "Headline {v1} [beta]");
  assert.equal(ops[1].op.node.content, 'Zitat: "Hallo Welt" \\ Pfad');
});

test("handles markdown fences, leading prose, and intent after operations", () => {
  const text =
    'Hier ist der Entwurf:\n```json\n{\n"operations":[{"op":"update","nodeId":"btn","patch":{"content":"Los"}}],\n"intent":"edit",\n"note":"Button aktualisiert"\n}\n```';
  const chunks = [];
  for (let i = 0; i < text.length; i += 7) chunks.push(text.slice(i, i + 7));
  const { intents, notes, ops } = runChunks(chunks);
  assert.deepEqual(intents, ["edit"]);
  assert.deepEqual(notes, ["Button aktualisiert"]);
  assert.equal(ops.length, 1);
  assert.deepEqual(ops[0].op, {
    op: "update",
    nodeId: "btn",
    patch: { content: "Los" },
  });
});

test("handles review-round JSON format without intent", () => {
  const payload = JSON.stringify({
    done: false,
    note: "Abstand korrigiert",
    operations: [
      {
        op: "set_auto_layout",
        nodeId: "card",
        layout: { mode: "vertical", gap: 12 },
      },
      { op: "move", nodeId: "badge", newParentId: "header", index: 0 },
      { op: "delete", nodeId: "old_divider" },
    ],
  });
  const { intents, notes, ops } = runChunks([payload]);
  assert.deepEqual(intents, []);
  assert.deepEqual(notes, ["Abstand korrigiert"]);
  assert.equal(ops.length, 3);
  assert.equal(ops[0].op.op, "set_auto_layout");
  assert.equal(ops[1].op.op, "move");
  assert.equal(ops[2].op.op, "delete");
});

test("ignores nested keys named intent/note/operations inside operation objects", () => {
  const payload = JSON.stringify({
    intent: "edit",
    operations: [
      {
        op: "update",
        nodeId: "n1",
        patch: {
          content: '{"intent":"new","operations":[{"op":"delete","nodeId":"x"}]}',
        },
      },
    ],
  });
  const { intents, ops } = runChunks([...payload]);
  assert.deepEqual(intents, ["edit"]);
  assert.equal(ops.length, 1);
  assert.equal(ops[0].op.nodeId, "n1");
});

test("filters out disallowed operations and embedFile", () => {
  assert.equal(isAllowedStreamOp({ op: "approve", nodeId: "a" }), false);
  assert.equal(isAllowedStreamOp({ op: "set_tokens", tokens: {} }), false);
  assert.equal(
    isAllowedStreamOp({
      op: "insert",
      parentId: "root_main",
      embedFile: "../secret.png",
      node: { id: "img", type: "image" },
    }),
    false,
  );
  const payload = JSON.stringify({
    intent: "edit",
    operations: [
      { op: "approve", id: "x" },
      { op: "set_tokens", tokens: {} },
      {
        op: "insert",
        parentId: "root_main",
        embedFile: "a.png",
        node: { id: "img", type: "image" },
      },
      { op: "update", nodeId: "title", patch: { content: "OK" } },
    ],
  });
  const { ops } = runChunks([payload]);
  assert.equal(ops.length, 1);
  assert.equal(ops[0].op.nodeId, "title");
});
