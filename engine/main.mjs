import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { basename } from "node:path";
import { isDeepStrictEqual } from "node:util";
import {
  createEmptyDocument,
  DukaDocumentSchema,
  DukaTokensSchema,
  applyOperations,
  exportNodeToCode,
  exportNodeToSvg,
} from "@duka/schema";
import {
  edit,
  validate,
  resolveScreen,
  resolveOperationEmbeds,
  verifyDocumentImages,
} from "./document.mjs";
import { readLocalImageAsDataUrl } from "./images.mjs";
import {
  startLiveServer,
  waitForLiveFeedback,
  askLiveQuestion,
  completeLiveFeedback,
} from "./live.mjs";
import { overview } from "./overview.mjs";
import { render, sheet, overviewView } from "./render.mjs";
import { bytes, read, exists, json, publish, locked } from "./store.mjs";

const [command, file] = process.argv.slice(2);
const hash = (data) =>
  createHash("sha256")
    .update(data.toString().replaceAll("\r\n", "\n"))
    .digest("hex");
function slug(value) {
  if (
    typeof value !== "string" ||
    !/^[a-z0-9][a-z0-9_-]{0,79}$/.test(value) ||
    /^(con|prn|aux|nul|com\d|lpt\d|constructor)$/.test(value)
  )
    throw Error("Invalid screen or component key");
  return value;
}
function version(n) {
  if (!Number.isSafeInteger(n) || n < 1) throw Error("Invalid version");
  return n;
}
const folder = (id, v) => "history/" + slug(id) + "/" + version(v);
const componentPath = (id) => "components/" + slug(id) + ".duka";
function snapshot(id, v) {
  const dir = folder(id, v);
  const data = bytes(dir + "/design.duka");
  return {
    id,
    version: v,
    sha256: hash(data),
    path: ".duka/" + dir,
    document: validate(JSON.parse(data)),
    audit: read(dir + "/audit.json"),
  };
}
function initial() {
  const doc = createEmptyDocument();
  doc.nodes.root_main.children = ["test"];
  doc.nodes.test = {
    type: "frame",
    id: "test",
    name: "Test",
    width: 32,
    height: 32,
  };
  render(validate(doc));
  if (!exists("project.json")) {
    if (exists("design-system.json") || exists("screens") || exists("history"))
      throw Error("Existing project without index");
    publish(
      new Map([
        ["design-system.json", json(doc.tokens)],
        [
          "project.json",
          json({ format: 1, revision: 0, screens: {}, components: {} }),
        ],
      ]),
    );
  }
}

async function run(input) {
  if (command === "init") initial();
  if (!exists("project.json")) throw Error("Run init first");
  const project = read("project.json");
  if (project.format !== 1 || !Number.isSafeInteger(project.revision))
    throw Error("Unsupported project format");
  const { screens, components } = project;
  let tokens = DukaTokensSchema.parse(read("design-system.json"));
  const { id, base, operations = [], bindings } = input;
  const files = new Map();
  const put = (key, value) => files.set(key, json(value));
  const list = () => ({
    ...project,
    changed: [...files.keys()].filter((k) => k.startsWith("screens/")),
  });
  if (["init", "list"].includes(command)) return list();
  if (command === "system") return tokens;
  if (command === "component-read") return read(componentPath(id));
  if (["read", "approved", "history", "compare", "export"].includes(command)) {
    const row = screens[slug(id)];
    if (!row) throw Error("Unknown screen");
    if (command === "history") return row.versions;
    if (command === "compare") {
      const items = [input.from, input.to].map((v) => ({
        caption: id + " v" + v,
        png: bytes(folder(id, v) + "/preview.png"),
      }));
      const key =
        "previews/comparisons/" +
        id +
        "-v" +
        input.from +
        "-v" +
        input.to +
        ".png";
      publish(new Map([[key, await sheet(items)]]));
      return { preview: ".duka/" + key };
    }
    const approved =
      command === "approved" ||
      (command === "export" && Boolean(input.approved));
    if (approved && !row.approved) throw Error("No approved version");
    const v = approved ? row.approved : (input.version ?? row.latest);
    const result = snapshot(id, v);
    if (result.sha256 !== row.versions[v - 1]?.sha256)
      throw Error("Revision content changed");
    if (approved) {
      const receipt = read("approvals/" + id + "/" + v + ".json");
      if (receipt.sha256 !== result.sha256) throw Error("Approval mismatch");
    }
    if (command === "export") {
      const format = input.format ?? "html";
      if (!["html", "jsx", "svg"].includes(format)) {
        throw Error("Unsupported export format (use html, jsx, or svg)");
      }
      const page = result.document.pages.find(
        (p) => p.id === result.document.meta.activePageId,
      );
      const frameId = result.document.nodes[page?.rootId]?.children?.[0];
      if (!frameId) throw Error("Expected one top-level frame");
      const code =
        format === "svg"
          ? exportNodeToSvg(result.document, frameId, {
              includeXmlDeclaration: true,
            })
          : exportNodeToCode(result.document, frameId, format);
      return {
        id,
        version: v,
        sha256: result.sha256,
        format,
        code,
      };
    }
    if (!approved) Object.assign(result, read(folder(id, v) + "/source.json"));
    return result;
  }
  if (base !== project.revision)
    throw Error("Project revision conflict. Read list and reconcile.");
  const component = (name) =>
    files.has(componentPath(name))
      ? JSON.parse(files.get(componentPath(name)))
      : validate(read(componentPath(name)));
  async function save(key, state) {
    const row = (screens[slug(key)] ??= {
      latest: 0,
      approved: null,
      versions: [],
    });
    const resolved = state.frozen
      ? validate(state.source)
      : resolveScreen(
          state.source,
          state.bindings,
          component,
          tokens,
          state.styles,
        );
    await verifyDocumentImages(resolved);
    const { png, svg, audit } = render(resolved);
    const v = ++row.latest;
    const dir = folder(key, v);
    if (exists(dir)) throw Error("Revision already exists: " + dir);
    const content = json(resolved);
    const page = resolved.pages.find(
      (p) => p.id === resolved.meta.activePageId,
    );
    row.name = resolved.nodes[resolved.nodes[page.rootId].children[0]].name;
    row.bindings = state.bindings;
    row.frozen = !!state.frozen;
    row.versions.push({
      version: v,
      score: audit.score,
      sha256: hash(content),
      date: new Date().toISOString(),
    });
    files.set(dir + "/design.duka", content);
    files.set(dir + "/preview.png", png);
    files.set(dir + "/design.svg", svg);
    put(dir + "/source.json", state);
    put(dir + "/audit.json", audit);
    files.set("screens/" + key + ".duka", content);
    files.set("previews/screens/" + key + ".png", png);
  }
  const current = (key) =>
    read(folder(key, screens[key].latest) + "/source.json");
  switch (command) {
    case "edit": {
      const state = screens[slug(id)] ? current(id) : { bindings: {} };
      if (input.styles !== undefined) state.styles = input.styles;
      if (bindings !== undefined) state.bindings = bindings;
      if (input.relink) state.frozen = false;
      if (state.frozen && (Object.keys(state.bindings).length || state.styles))
        throw Error("Relink before binding");
      const resolvedOps = await resolveOperationEmbeds(state.source, operations);
      state.source = edit(state.source, id, resolvedOps);
      await save(id, state);
      break;
    }
    case "import": {
      if (screens[slug(id)]) throw Error("Choose an unused key");
      // Parse the legacy format now. save() validates the isolated layer tree.
      const doc = DukaDocumentSchema.parse(input.document);
      const page = doc.pages.find(
        (p) => p.id === (input.page ?? doc.meta.activePageId),
      );
      if (!page) throw Error("Unknown page");
      const root = doc.nodes[page.rootId];
      const target =
        input.frame ?? (root.children.length === 1 ? root.children[0] : null);
      if (!root.children.includes(target))
        throw Error("Select one top-level frame");
      const nodes = { [root.id]: { ...root, children: [target] } };
      function copy(key, depth) {
        if (depth > 100 || key in nodes)
          throw Error("Invalid layer tree: " + key);
        nodes[key] = doc.nodes[key];
        for (const child of nodes[key].children ?? []) copy(child, depth + 1);
      }
      copy(target, 1);
      await save(id, {
        source: {
          ...doc,
          meta: { ...doc.meta, activePageId: page.id },
          pages: [page],
          nodes,
        },
        bindings: {},
        frozen: true,
      });
      break;
    }
    case "restore": {
      const old = snapshot(id, input.version);
      if (old.sha256 !== screens[id]?.versions[input.version - 1]?.sha256)
        throw Error("Unknown or altered version");
      await save(id, { source: old.document, bindings: {}, frozen: true });
      break;
    }
    case "component": {
      const existing = components[slug(id)] ? component(id) : null;
      const resolvedOps = await resolveOperationEmbeds(existing, operations);
      const doc = edit(existing, id, resolvedOps);
      doc.tokens = tokens;
      await verifyDocumentImages(doc);
      render(doc);
      put(componentPath(id), doc);
      components[id] = (components[id] ?? 0) + 1;
      for (const [key, row] of Object.entries(screens))
        if (Object.values(row.bindings).includes(id)) await save(key, current(key));
      break;
    }
    case "tokens": {
      const next = applyOperations({ ...createEmptyDocument(), tokens }, [
        { op: "set_tokens", tokens: input.tokens, merge: true },
      ]).document.tokens;
      const previous = tokens;
      tokens = next;
      put("design-system.json", tokens);
      for (const [key, row] of Object.entries(screens)) {
        if (row.frozen) continue;
        const doc = read(folder(key, row.latest) + "/design.duka");
        const state = current(key);
        const candidate = resolveScreen(
          state.source,
          state.bindings,
          component,
          tokens,
          state.styles,
        );
        // A shared edit must not invalidate unrelated approvals.
        const usesChangedColor = (value) => {
          if (value && typeof value === "object")
            return Object.values(value).some(usesChangedColor);
          if (typeof value !== "string" || !value.startsWith("$")) return false;
          const name = value.slice(1).replace(/^colors\./, "");
          return previous.colors[name] !== tokens.colors[name];
        };
        if (
          !isDeepStrictEqual(candidate.nodes, doc.nodes) ||
          usesChangedColor(doc.nodes)
        )
          await save(key, state);
      }
      break;
    }
    case "approve": {
      const v = version(input.version);
      const snap = snapshot(id, v);
      const row = screens[id];
      if (
        snap.sha256 !== row?.versions[v - 1]?.sha256 ||
        input.sha256 !== snap.sha256
      )
        throw Error("Review the exact revision first");
      row.approved = v;
      put("approvals/" + id + "/" + v + ".json", {
        id,
        version: v,
        sha256: snap.sha256,
        approvedAt: new Date().toISOString(),
      });
      break;
    }
    default:
      throw Error("Unknown command");
  }
  const entries = Object.entries(screens);
  if (entries.length) {
    // Use staged revisions for this write and immutable snapshots for the rest,
    // including projects created before the HTML export.
    const views = entries.map(([key, row]) => {
      const path = folder(key, row.latest) + "/design.duka";
      const data = files.get(path) ?? bytes(path);
      if (hash(data) !== row.versions[row.latest - 1]?.sha256)
        throw Error("Revision content changed");
      return { ...overviewView(validate(JSON.parse(data))), version: row.latest };
    });
    const name = project.name || basename(process.cwd()) || "duka";
    files.set("previews/overview.html", overview(name, views));
  }
  project.revision++;
  put("project.json", project);
  publish(files);
  return list();
}

function parseLiveOptions(args) {
  if (!args.length) return {};
  if (!args[0].startsWith("--")) {
    return JSON.parse(readFileSync(args[0] === "-" ? 0 : args[0], "utf8"));
  }
  const options = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--port" && args[i + 1] !== undefined) {
      options.port = Number(args[++i]);
    } else if (arg === "--host" && args[i + 1] !== undefined) {
      options.host = args[++i];
    } else if (arg === "--ack-timeout" && args[i + 1] !== undefined) {
      options.ackTimeoutMs = Number(args[++i]);
    } else {
      throw Error("Unknown live option: " + arg);
    }
  }
  return options;
}

function parseLiveWaitOptions(args) {
  const options = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--timeout" && args[i + 1] !== undefined) {
      options.timeoutSeconds = Number(args[++i]);
    } else if (arg === "--url" && args[i + 1] !== undefined) {
      options.url = args[++i];
    } else if (arg === "--poll-ms" && args[i + 1] !== undefined) {
      options.pollMs = Number(args[++i]);
    } else if (arg === "--no-ack") {
      options.ack = false;
    } else if (arg === "--stream") {
      options.stream = true;
    } else {
      throw Error("Unknown live-wait option: " + arg);
    }
  }
  return options;
}

function parseLiveAskOptions(args) {
  if (!args.length) return {};
  if (!args[0].startsWith("--")) {
    return JSON.parse(readFileSync(args[0] === "-" ? 0 : args[0], "utf8"));
  }
  const options = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--id" && args[i + 1] !== undefined) {
      options.requestId = args[++i];
    } else if (arg === "--question" && args[i + 1] !== undefined) {
      options.question = args[++i];
    } else if (arg === "--message" && args[i + 1] !== undefined) {
      options.message = args[++i];
    } else if (arg === "--url" && args[i + 1] !== undefined) {
      options.url = args[++i];
    } else {
      throw Error("Unknown live-ask option: " + arg);
    }
  }
  return options;
}

function parseLiveCompleteOptions(args) {
  if (!args.length) return {};
  if (!args[0].startsWith("--")) {
    return JSON.parse(readFileSync(args[0] === "-" ? 0 : args[0], "utf8"));
  }
  const options = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--id" && args[i + 1] !== undefined) {
      options.requestId = args[++i];
    } else if (arg === "--summary" && args[i + 1] !== undefined) {
      options.summary = args[++i];
    } else if (arg === "--url" && args[i + 1] !== undefined) {
      options.url = args[++i];
    } else {
      throw Error("Unknown live-complete option: " + arg);
    }
  }
  return options;
}

try {
  if (command === "live") {
    const options = parseLiveOptions(process.argv.slice(3));
    const live = await startLiveServer(options);
    console.log(
      JSON.stringify({
        url: live.url,
        host: live.host,
        port: live.port,
        liveDir: live.liveDir,
      }),
    );
    const shutdown = () => {
      live.close().finally(() => process.exit(0));
    };
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
  } else if (command === "live-wait") {
    const options = parseLiveWaitOptions(process.argv.slice(3));
    const controller = new AbortController();
    const stop = () => controller.abort();
    process.on("SIGINT", stop);
    process.on("SIGTERM", stop);
    try {
      await waitForLiveFeedback({
        ...options,
        signal: controller.signal,
        onEvent: (evt) => console.log(JSON.stringify(evt)),
      });
    } finally {
      process.off("SIGINT", stop);
      process.off("SIGTERM", stop);
    }
  } else if (command === "live-ask") {
    const options = parseLiveAskOptions(process.argv.slice(3));
    const result = await askLiveQuestion(options);
    console.log(JSON.stringify(result));
  } else if (command === "live-complete") {
    const options = parseLiveCompleteOptions(process.argv.slice(3));
    const result = await completeLiveFeedback(options);
    console.log(JSON.stringify(result));
  } else if (command === "embed-image") {
    const input = file
      ? JSON.parse(readFileSync(file === "-" ? 0 : file, "utf8"))
      : {};
    if (typeof input.path !== "string" || !input.path.trim()) {
      throw Error("Provide a local image file path");
    }
    console.log(json(await readLocalImageAsDataUrl(input.path)));
  } else {
    const input = file
      ? JSON.parse(readFileSync(file === "-" ? 0 : file, "utf8"))
      : {};
    console.log(json(await locked(() => run(input))));
  }
} catch (error) {
  console.error(JSON.stringify({ error: error.message }));
  process.exitCode = 1;
}
