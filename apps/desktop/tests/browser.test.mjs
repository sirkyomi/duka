import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  checkedEdit,
  dispatch,
  resolveAssetPlaceholders,
  resolveAssetPlaceholdersSync,
} from "../src-tauri/host/workspace.mjs";
import { normalizeNavigationUrl } from "../src-tauri/host/browser.mjs";
import { extractJsonObject, isAllowedStreamOp } from "../src-tauri/host/stream-parser.mjs";

const seed = resolve("src-tauri/seed");
const TINY_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

test("normalizeNavigationUrl handles URLs, bare domains, queries, and blocks unsafe schemes", () => {
  assert.equal(normalizeNavigationUrl("https://stripe.com"), "https://stripe.com/");
  assert.equal(normalizeNavigationUrl("stripe.com"), "https://stripe.com/");
  assert.equal(
    normalizeNavigationUrl("stripe logo svg"),
    "https://html.duckduckgo.com/html/?q=stripe%20logo%20svg",
  );
  assert.equal(
    normalizeNavigationUrl("http://localhost:3000", { allowLocal: true }),
    "http://localhost:3000/",
  );
  assert.throws(() => normalizeNavigationUrl("http://localhost:3000", { allowLocal: false }));
  assert.throws(() => normalizeNavigationUrl("file:///etc/passwd", { allowLocal: true }));
  assert.throws(() => normalizeNavigationUrl("javascript:alert(1)", { allowLocal: true }));
});

test("extractJsonObject handles plain, fenced, and prose-wrapped JSON", () => {
  assert.deepEqual(extractJsonObject('{"intent":"edit","operations":[]}'), {
    intent: "edit",
    operations: [],
  });
  assert.deepEqual(
    extractJsonObject('```json\n{"intent":"browse","actions":[{"type":"search","query":"stripe"}]}\n```'),
    { intent: "browse", actions: [{ type: "search", query: "stripe" }] },
  );
  assert.deepEqual(
    extractJsonObject(
      'Ich habe die Seite geprüft.\nHier ist das Ergebnis:\n{"intent":"new","note":"Fertig","operations":[]}',
    ),
    { intent: "new", note: "Fertig", operations: [] },
  );
  assert.throws(() => extractJsonObject("kein json hier"));
});

test("checkedEdit and isAllowedStreamOp respect allowEmbedFile flag", () => {
  const op = { op: "insert", parentId: "root_main", node: { id: "logo", type: "image" }, embedFile: "./logo.png" };
  assert.equal(isAllowedStreamOp(op), false);
  assert.equal(isAllowedStreamOp(op, { allowEmbedFile: true }), true);
  assert.throws(() => checkedEdit({ operations: [op] }, "screen", 0));
  assert.deepEqual(checkedEdit({ operations: [op] }, "screen", 0, { allowEmbedFile: true }), {
    id: "screen",
    base: 0,
    operations: [op],
  });
});

test("resolveAssetPlaceholders replaces $asset refs, raw IDs, and remote image URLs", async () => {
  const map = new Map([
    [
      "asset_logo_1",
      { id: "asset_logo_1", dataUrl: TINY_PNG, width: 120, height: 40 },
    ],
  ]);

  const synced = resolveAssetPlaceholdersSync(
    {
      op: "insert",
      parentId: "root",
      node: { id: "img1", type: "image", name: "Logo", src: "$asset:asset_logo_1" },
    },
    map,
  );
  assert.equal(synced.node.src, TINY_PNG);
  assert.equal(synced.node.width, 120);
  assert.equal(synced.node.height, 40);

  const ops = await resolveAssetPlaceholders(
    [
      {
        op: "insert",
        parentId: "root",
        node: { id: "img1", type: "image", name: "Logo", src: "$asset:asset_logo_1" },
      },
      {
        op: "update",
        nodeId: "img2",
        patch: { src: "asset_logo_1" },
      },
      {
        op: "update",
        nodeId: "img3",
        patch: { src: "https://cdn.example.com/logo.png" },
      },
    ],
    map,
    {
      fetchUrlAsset: async (url) => {
        assert.equal(url, "https://cdn.example.com/logo.png");
        return { dataUrl: TINY_PNG, width: 64, height: 64 };
      },
    },
  );
  assert.equal(ops[0].node.src, TINY_PNG);
  assert.equal(ops[1].patch.src, TINY_PNG);
  assert.equal(ops[2].patch.src, TINY_PNG);
});

test("autonomous browse loop searches, navigates, extracts logo asset, and embeds it in v1", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "duka-browse-loop-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const folder = join(root, "Project");
  mkdirSync(folder);
  const shared = join(root, "shared");
  const controller = new AbortController();

  const browserCalls = [];
  const mockBrowser = {
    getSnapshot: async () => null,
    setAgentControl: async (payload) => {
      browserCalls.push({ action: "setAgentControl", ...payload });
      return { ok: true };
    },
    search: async ({ query }) => {
      browserCalls.push({ action: "search", query });
      return {
        query,
        url: "https://html.duckduckgo.com/html/?q=stripe",
        results: [{ title: "Stripe", url: "https://stripe.com", snippet: "Payments" }],
        screenshot: TINY_PNG,
      };
    },
    navigate: async ({ url }) => {
      browserCalls.push({ action: "navigate", url });
      return {
        url,
        title: "Stripe",
        textSummary: "Financial infrastructure",
        links: [],
        computedStyles: { palette: ["#635bff", "#0a2540"] },
        screenshot: TINY_PNG,
        assets: [
          {
            id: "asset_logo_1",
            kind: "logo",
            label: "Stripe Logo",
            width: 96,
            height: 40,
            aspectRatio: 2.4,
            sourceUrl: "https://stripe.com#svg-logo-0",
            mimeType: "image/png",
            dataUrl: TINY_PNG,
          },
        ],
        newAssets: [
          {
            id: "asset_logo_1",
            kind: "logo",
            label: "Stripe Logo",
            width: 96,
            height: 40,
          },
        ],
      };
    },
    scroll: async () => null,
    click: async () => null,
    fetchAsset: async () => null,
  };

  let step = 0;
  const fakeAgent = {
    generate: async ({ prompt }) => {
      step++;
      if (step === 1) {
        return {
          intent: "browse",
          note: "Suche nach dem Stripe-Logo",
          actions: [
            { type: "search", query: "stripe official site" },
            { type: "navigate", url: "https://stripe.com" },
          ],
        };
      }
      assert.match(prompt, /asset_logo_1/);
      assert.match(prompt, /Stripe Logo/);
      return {
        intent: "new",
        note: "Header mit echtem Stripe-Logo erstellt.",
        operations: [
          {
            op: "insert",
            parentId: "root_main",
            node: {
              type: "frame",
              id: "stripe_home",
              name: "Stripe Home",
              width: 800,
              height: 400,
              fills: [{ type: "solid", color: "#ffffff" }],
            },
          },
          {
            op: "insert",
            parentId: "stripe_home",
            node: {
              type: "image",
              id: "stripe_logo",
              name: "Stripe Logo",
              x: 32,
              y: 28,
              width: 96,
              height: 40,
              objectFit: "contain",
              src: "$asset:asset_logo_1",
            },
          },
        ],
      };
    },
  };

  const progress = [];
  const project = await dispatch(
    { action: "create", folder, shared, data: {} },
    seed,
    () => {},
    controller.signal,
    fakeAgent,
  );
  const generated = await dispatch(
    {
      action: "generate",
      folder,
      shared,
      browserBridge: mockBrowser,
      data: {
        id: project.id,
        revision: project.revision,
        prompt: "Nimm das richtige Logo von Stripe und bau einen Header",
      },
    },
    seed,
    (msg) => progress.push(msg),
    controller.signal,
    fakeAgent,
  );

  assert.equal(step, 2);
  assert.ok(browserCalls.some((c) => c.action === "search" && c.query === "stripe official site"));
  assert.ok(browserCalls.some((c) => c.action === "navigate" && c.url === "https://stripe.com"));
  assert.ok(browserCalls.some((c) => c.action === "setAgentControl" && c.active === false));
  assert.equal(generated.preview.version, 1);
  assert.ok(progress.some((m) => m.includes('"phase":"browsing"')));
});

test("reads all open canvas browser screens and materializes inline SVG logo assets automatically", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "duka-canvas-browsers-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const folder = join(root, "Project");
  mkdirSync(folder);
  const shared = join(root, "shared");
  const controller = new AbortController();

  const pushedAssets = [];
  const mockCanvasBridge = {
    getAllSnapshots: async () => ({
      screens: [
        {
          id: "browser-user-1",
          url: "https://linear.app/",
          title: "Linear",
          computedStyles: { palette: ["#08090a", "#5e6ad2"] },
          textSummary: "Linear is a purpose-built tool for planning and building products",
          links: [],
          screenshot: TINY_PNG,
          rawAssets: [
            {
              kind: "logo",
              sourceType: "inline-svg",
              label: "Linear Logo",
              width: 120,
              height: 36,
              dataUrl: TINY_PNG,
              sourceUrl: "https://linear.app/#svg-logo-0",
            },
          ],
        },
      ],
    }),
    pushAssets: async (payload) => {
      pushedAssets.push(payload);
      return { ok: true };
    },
    setAgentControl: async () => ({ ok: true }),
    navigate: async () => null,
    search: async () => null,
    scroll: async () => null,
    click: async () => null,
  };

  let observedPrompt = "";
  const fakeAgent = {
    generate: async ({ prompt }) => {
      observedPrompt = prompt;
      return {
        intent: "new",
        note: "Screen mit echtem Linear-Logo erstellt.",
        operations: [
          {
            op: "insert",
            parentId: "root_main",
            node: {
              type: "frame",
              id: "linear_hero",
              name: "Linear Hero",
              width: 800,
              height: 400,
              fills: [{ type: "solid", color: "#08090a" }],
            },
          },
          {
            op: "insert",
            parentId: "linear_hero",
            node: {
              type: "image",
              id: "linear_logo",
              name: "Linear Logo",
              x: 24,
              y: 24,
              width: 120,
              height: 36,
              objectFit: "contain",
              src: "$asset:asset_logo_1",
            },
          },
        ],
      };
    },
  };

  const project = await dispatch(
    { action: "create", folder, shared, data: {} },
    seed,
    () => {},
    controller.signal,
    fakeAgent,
  );
  const generated = await dispatch(
    {
      action: "generate",
      folder,
      shared,
      browserBridge: mockCanvasBridge,
      data: {
        id: project.id,
        revision: project.revision,
        prompt: "Nimm das echte Logo vom offenen Browser-Screen",
      },
    },
    seed,
    () => {},
    controller.signal,
    fakeAgent,
  );

  assert.match(observedPrompt, /browser-user-1/);
  assert.match(observedPrompt, /Linear Logo/);
  assert.equal(pushedAssets.length, 1);
  assert.equal(pushedAssets[0].id, "browser-user-1");
  assert.equal(pushedAssets[0].assets[0].id, "asset_logo_1");
  assert.equal(generated.preview.version, 1);
});
