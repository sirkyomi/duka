import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { basename } from "node:path";
import { isDeepStrictEqual } from "node:util";
import {
  resolveColorToken,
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
import { overview } from "./overview.mjs";
import { render, renderPreviewSvg, sheet, overviewView, previewGeometry, thumbnail } from "./render.mjs";
import { recover } from "./recovery.mjs";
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
  const data = bytes(dir + "/design.duka").toString("utf8");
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

function inspectBoxes(document, boxes, state, editor) {
  const automatic = new Set();
  for (const parent of Object.values(document.nodes)) {
    if (parent.layout && parent.layout.mode !== "none")
      for (const child of parent.children ?? []) automatic.add(child);
  }
  const color = (value) => ({
    value: resolveColorToken(value, document.tokens),
    token: value.startsWith("$") ? value : undefined,
  });
  const blocked = new Set();
  const pending = Object.values(document.nodes)
    .filter((node) => node.locked || Object.hasOwn(state.bindings ?? {}, node.id))
    .map((node) => node.id);
  while (pending.length) {
    const id = pending.pop();
    if (blocked.has(id)) continue;
    blocked.add(id);
    for (const child of document.nodes[id].children ?? []) pending.push(child);
  }
  for (const box of boxes) {
    const node = document.nodes[box.id];
    box.style = {
      editable: !blocked.has(box.id) && Object.hasOwn(state.source.nodes, box.id) &&
        !Object.hasOwn(state.styles ?? {}, box.id),
      opacity: node.opacity,
      rotation: node.rotation,
      radius: node.cornerRadius,
      fills: node.fills.map((fill) => ({
        type: fill.type,
        opacity: fill.opacity,
        colors: fill.type === "solid"
          ? [color(fill.color)]
          : fill.stops.map((stop) => color(stop.color)),
      })),
      strokes: node.strokes.map((stroke) => ({
        ...color(stroke.color),
        width: stroke.width,
        opacity: stroke.opacity,
      })),
      font: node.type === "text" ? {
        family: node.fontFamily,
        size: node.fontSize,
        weight: node.fontWeight,
        lineHeight: node.lineHeight,
        spacing: node.letterSpacing,
      } : undefined,
    };
    if (editor && box.style.editable) {
      if (node.type === "text" && node.content.length <= 8192)
        box.style.content = node.content;
      if (box.depth > 0) {
        const geometry = { rotation: node.rotation };
        if (!automatic.has(node.id)) {
          geometry.x = node.x;
          geometry.y = node.y;
          for (const axis of ["width", "height"])
            if ((node.sizing?.[axis] ?? "fixed") === "fixed")
              geometry[axis] = node[axis];
        }
        box.style.geometry = geometry;
      }
    }
  }
}

function preview({ id, version, document }, input, revision) {
  const geometry = previewGeometry(document, revision?.opaqueImages);
  const dir = folder(id, version);
  if (input.inspect === true)
    inspectBoxes(document, geometry.boxes, read(dir + "/source.json"), input.editor === true);
  const svgPath = dir + "/preview.svg";
  const svgBytes = exists(svgPath)
    ? bytes(svgPath)
    : Buffer.from(renderPreviewSvg(document).svg, "utf8");
  return {
    id,
    version,
    ...geometry,
    png: bytes(dir + "/preview.png").toString("base64"),
    svg: svgBytes.toString("base64"),
  };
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
  if (command === "list" && typeof input.previewId === "string") {
    const key = Object.hasOwn(screens, input.previewId) ? input.previewId : Object.keys(screens)[0];
    if (key === undefined) {
      return {
        ...list(),
        preview: null,
        ...(input.allPreviews === true ? { previews: {} } : {}),
      };
    }
    const row = screens[key];
    const current = snapshot(key, row.latest);
    if (current.sha256 !== row.versions[row.latest - 1]?.sha256)
      throw Error("Revision content changed");
    const activePreview = preview(current, input, row.versions[row.latest - 1]);
    if (input.allPreviews !== true) {
      return { ...list(), preview: activePreview };
    }
    const previews = { [key]: activePreview };
    for (const [otherKey, otherRow] of Object.entries(screens)) {
      if (otherKey === key) continue;
      const snap = snapshot(otherKey, otherRow.latest);
      if (snap.sha256 !== otherRow.versions[otherRow.latest - 1]?.sha256)
        throw Error("Revision content changed");
      previews[otherKey] = preview(
        snap,
        { inspect: false, editor: false },
        otherRow.versions[otherRow.latest - 1],
      );
    }
    return { ...list(), preview: activePreview, previews };
  }
  if (["init", "list"].includes(command)) return list();
  if (command === "thumbnails") {
    if (base !== project.revision) throw Error("Project revision conflict.");
    if (!Array.isArray(input.ids) || input.ids.length > 8) throw Error("Invalid page");
    const result = [];
    for (const key of input.ids) {
      const row = screens[slug(key)];
      if (!row) throw Error("Unknown screen");
      const png = bytes(folder(key, row.latest) + "/preview.png");
      result.push({ id: key, version: row.latest, png: await thumbnail(png) });
    }
    return result;
  }
  if (command === "system") return tokens;
  if (command === "component-read") return read(componentPath(id));
  if (["read", "approved", "history", "compare", "export", "preview"].includes(command)) {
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
    if (command === "preview") return preview(result, input, row.versions[v - 1]);
    if (approved) {
      const receipt = read("approvals/" + id + "/" + v + ".json");
      if (receipt.sha256 !== result.sha256) throw Error("Approval mismatch");
    }
    if (command === "export") {
      const format = input.format ?? "html";
      const widthMode = input.widthMode ?? "fixed";
      if (!["fixed", "adaptive"].includes(widthMode) ||
          (widthMode === "adaptive" && format === "svg"))
        throw Error("Adaptive width requires HTML or JSX");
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
          : exportNodeToCode(result.document, frameId, format, undefined, widthMode);
      return {
        id,
        version: v,
        sha256: result.sha256,
        format,
        ...(widthMode === "adaptive" ? { widthMode } : {}),
        code,
      };
    }
    if (input.geometry) {
      const { width, height, boxes } = previewGeometry(result.document, row.versions[v - 1]?.opaqueImages);
      if (input.inspect === true) inspectBoxes(result.document, boxes, read(folder(id, v) + "/source.json"), input.editor === true);
      result.geometry = { width, height, boxes };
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
    const { png, svg, audit, opaqueImages } = render(resolved, true);
    const previewSvg = renderPreviewSvg(resolved).svg;
    // A new edit starts a new branch. Shared changes are history boundaries.
    if (!["undo", "redo"].includes(command)) {
      const undo = row.timeline?.undo ?? [];
      row.timeline = {
        undo: row.latest && ["edit", "restore"].includes(command)
          ? [...undo.slice(-99), row.latest] : [],
        redo: [],
      };
    }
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
      opaqueImages,
      sha256: hash(content),
      date: new Date().toISOString(),
    });
    files.set(dir + "/design.duka", content);
    files.set(dir + "/preview.png", png);
    files.set(dir + "/preview.svg", previewSvg);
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
    case "undo":
    case "redo": {
      const row = screens[slug(id)];
      const target = row?.timeline?.[command]?.pop();
      if (!Number.isSafeInteger(target) || target < 1 || target >= row.latest)
        throw Error("No matching change");
      const expected = row.versions[target - 1].sha256;
      if (snapshot(id, target).sha256 !== expected) throw Error("Altered history");
      row.timeline[command === "undo" ? "redo" : "undo"].push(row.latest);
      await save(id, read(folder(id, target) + "/source.json"));
      if (row.versions.at(-1).sha256 !== expected)
        throw Error("Historical dependencies changed");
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

try {
  if (command === "capabilities") {
    console.log(json({ protocol: 1, formats: [1], features: ["list-preview", "preview", "inspect", "timeline", "edit", "export", "thumbnails", "rescue"] }));
  } else if (command === "rescue") {
    const result = recover(file ? JSON.parse(readFileSync(file === "-" ? 0 : file, "utf8")) : {});
    process.stdout.write(Buffer.isBuffer(result) ? result : json(result));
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
