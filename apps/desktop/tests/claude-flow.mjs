import http from "node:http";
import { once } from "node:events";
import assert from "node:assert/strict";
import { models, generate } from "../src-tauri/host/claude.mjs";
import { dispatch } from "../src-tauri/host/workspace.mjs";
import { mkdtempSync, mkdirSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
const sample = JSON.parse(readFileSync("../../engine/tests/dashboard.json"));
const seen = [];
let release;
const waiting = new Promise((r) => (release = r));
const server = http.createServer(async (req, res) => {
  let body = "";
  for await (const chunk of req) body += chunk;
  if (!req.url.startsWith("/v1/messages")) return res.writeHead(404).end();
  const data = JSON.parse(body);
  seen.push(data);
  if (body.includes("wait-test")) {
    release();
    return;
  }
  const result = JSON.stringify(
    body.includes("FOLLOWUP_TEST")
      ? {
          intent: "edit",
          operations: [
            {
              op: "update",
              nodeId: "title",
              patch: { content: "Zweite Version" },
            },
          ],
        }
      : body.includes("FIRST_TEST")
        ? { intent: "new", operations: sample.operations }
        : { intent: "edit", operations: [] },
  );
  const message = {
    type: "message",
    id: "msg_duka",
    role: "assistant",
    model: data.model,
    content: [],
    stop_reason: null,
    stop_sequence: null,
    usage: { input_tokens: 40, output_tokens: 0 },
  };
  res.writeHead(200, { "content-type": "text/event-stream" });
  const emit = (type, fields) =>
    res.write(
      "event: " +
        type +
        "\ndata: " +
        JSON.stringify({ type, ...fields }) +
        "\n\n",
    );
  emit("message_start", { message });
  if (body.includes("forbidden-tool-test")) {
    emit("content_block_start", {
      index: 0,
      content_block: {
        type: "tool_use",
        id: "toolu_test",
        name: "DukaTestForbidden",
        input: {},
      },
    });
    emit("content_block_stop", { index: 0 });
    emit("message_delta", {
      delta: { stop_reason: "tool_use", stop_sequence: null },
      usage: { output_tokens: 8 },
    });
    emit("message_stop", {});
    res.end();
    return;
  }
  emit("content_block_start", {
    index: 0,
    content_block: { type: "text", text: "" },
  });
  emit("content_block_delta", {
    index: 0,
    delta: { type: "text_delta", text: result },
  });
  emit("content_block_stop", { index: 0 });
  emit("message_delta", {
    delta: { stop_reason: "end_turn", stop_sequence: null },
    usage: { output_tokens: 10 },
  });
  emit("message_stop", {});
  res.end();
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
process.env.ANTHROPIC_API_KEY = "duka-local-test";
process.env.DUKA_CLAUDE_TEST_URL = "http://127.0.0.1:" + server.address().port;
try {
  assert.equal(models()[0].id, "sonnet");
  const statuses = [];
  const options = {
    model: "sonnet",
    effort: "medium",
    prompt: "Synthetic design test",
    images: [
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    ],
    validateImage: () => {},
  };
  const answer = await generate(
    options,
    (x) => statuses.push(x),
    AbortSignal.timeout(20000),
  );
  assert.deepEqual(answer, { intent: "edit", operations: [] });
  assert.ok(statuses.length);
  assert.match(seen[0].model, /sonnet/);
  assert.equal(seen[0].tools?.length ?? 0, 0);
  assert.ok(
    seen[0].messages.some((m) => m.content.some((b) => b.type === "image")),
  );
  const controller = new AbortController();
  const aborted = generate(
    { ...options, prompt: "wait-test", model: "opus", effort: "high" },
    () => {},
    controller.signal,
  );
  await Promise.race([waiting, aborted]);
  controller.abort();
  await assert.rejects(aborted, /Abgebrochen/);
  assert.match(seen.at(-1).model, /opus/);
  assert.equal(seen[0].output_config.effort, "medium");
  assert.equal(seen.at(-1).output_config.effort, "high");
  await assert.rejects(
    generate(
      { ...options, prompt: "forbidden-tool-test" },
      () => {},
      AbortSignal.timeout(20000),
    ),
    /blockiert/,
  );
  const root = mkdtempSync(join(tmpdir(), "claude-duka-"));
  try {
    const folder = join(root, "project");
    mkdirSync(folder);
    const ask = (action, data = {}) =>
      dispatch(
        {
          folder,
          shared: join(root, "shared"),
          action,
          data: {
            provider: "Claude Code",
            model: "sonnet",
            effort: "medium",
            ...data,
          },
        },
        resolve("src-tauri/seed"),
        () => {},
        AbortSignal.timeout(30000),
      );
    const { id } = await ask("create");
    const first = await ask("generate", {
      id,
      revision: 0,
      prompt: "FIRST_TEST",
    });
    const second = await ask("generate", {
      id,
      revision: 1,
      prompt: "FOLLOWUP_TEST",
      sharePreview: true,
    });
    assert.notEqual(first.preview.png, second.preview.png);
    assert.equal(second.preview.version, 2);
    assert.equal((await ask("open")).history[1].provider, "Claude Code");
    assert.ok(!JSON.stringify(seen).includes(folder));
    assert.ok(seen.every((r) => !r.tools?.length));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
  console.log(
    "Claude Code OK",
    seen.map((d) => [d.model, d.output_config?.effort]),
  );
} finally {
  server.close();
  server.closeAllConnections();
  console.log("local requests", seen.length);
}
