import {
  applyOperations,
  createEmptyDocument,
  DukaDocumentSchema,
} from "@duka/schema";
import {
  parseEmbeddedImageDataUrl,
  verifyEmbeddedImage,
  MAX_DOC_IMAGE_BYTES,
  readLocalImageAsDataUrl,
} from "./images.mjs";

const MAX_EDIT_OPS = 500;
const MAX_NON_IMAGE_OPS_BYTES = 500000;
const MAX_TOTAL_OPS_BYTES = 6500000;

export function validate(input) {
  const doc = DukaDocumentSchema.parse(input);
  const seen = new Set();
  let totalImageBytes = 0;
  function visit(id, depth) {
    if (depth > 100 || seen.has(id) || id in Object.prototype)
      throw Error("Invalid layer tree: " + id);
    seen.add(id);
    const node = doc.nodes[id];
    if (node.type === "image") {
      const decoded = parseEmbeddedImageDataUrl(node.src);
      totalImageBytes += decoded.bytes;
      if (totalImageBytes > MAX_DOC_IMAGE_BYTES) {
        throw Error("Embedded images exceed 4 MB per screen");
      }
    }
    for (const child of node.children ?? []) visit(child, depth + 1);
  }
  for (const page of doc.pages) visit(page.rootId, 0);
  if (seen.size !== Object.keys(doc.nodes).length || seen.size > 3000)
    throw Error("Orphan layers or >3000 layers");
  return doc;
}

export async function verifyDocumentImages(doc) {
  const srcs = new Set();
  for (const node of Object.values(doc.nodes)) {
    if (node.type === "image" && typeof node.src === "string") {
      srcs.add(node.src);
    }
  }
  for (const src of srcs) {
    await verifyEmbeddedImage(src);
  }
}

export async function resolveOperationEmbeds(
  source,
  ops,
  baseDir = process.cwd(),
) {
  if (!Array.isArray(ops) || ops.length > MAX_EDIT_OPS) {
    throw Error("Provide up to 500 operations");
  }
  const nodeTypes = new Map(
    Object.entries(source?.nodes ?? {}).map(([k, n]) => [k, n.type]),
  );
  let embeddedTotalBytes = 0;
  const resolved = [];
  for (const op of ops) {
    if (op && typeof op === "object" && op.embedFile !== undefined) {
      if (typeof op.embedFile !== "string" || !op.embedFile.trim()) {
        throw Error("Provide a valid local image file path");
      }
      if (op.op === "insert") {
        if (!op.node || typeof op.node !== "object" || op.node.type !== "image") {
          throw Error("embedFile is only supported for image layers");
        }
        if (typeof op.node.src === "string" && op.node.src.length > 0) {
          throw Error("Provide either src or embedFile, not both");
        }
        const embedded = await readLocalImageAsDataUrl(op.embedFile, baseDir);
        embeddedTotalBytes += embedded.bytes;
        if (embeddedTotalBytes > MAX_DOC_IMAGE_BYTES) {
          throw Error("Embedded images exceed 4 MB per screen");
        }
        const nextNode = { ...op.node, src: embedded.src };
        if (nextNode.width === undefined) nextNode.width = embedded.width;
        if (nextNode.height === undefined) nextNode.height = embedded.height;
        if (typeof nextNode.id === "string") {
          nodeTypes.set(nextNode.id, "image");
        }
        const { embedFile: _embedFile, ...rest } = op;
        resolved.push({ ...rest, node: nextNode });
        continue;
      }
      if (op.op === "update") {
        if (
          op.patch !== undefined &&
          (!op.patch || typeof op.patch !== "object" || Array.isArray(op.patch))
        ) {
          throw Error("Invalid update patch");
        }
        if (
          typeof op.nodeId !== "string" ||
          nodeTypes.get(op.nodeId) !== "image"
        ) {
          throw Error("embedFile is only supported for image layers");
        }
        if (
          typeof op.patch?.src === "string" &&
          op.patch.src.length > 0
        ) {
          throw Error("Provide either src or embedFile, not both");
        }
        const embedded = await readLocalImageAsDataUrl(op.embedFile, baseDir);
        embeddedTotalBytes += embedded.bytes;
        if (embeddedTotalBytes > MAX_DOC_IMAGE_BYTES) {
          throw Error("Embedded images exceed 4 MB per screen");
        }
        const { embedFile: _embedFile, ...rest } = op;
        resolved.push({
          ...rest,
          patch: { ...(op.patch ?? {}), src: embedded.src },
        });
        continue;
      }
      throw Error("embedFile is only supported on insert or update operations");
    }

    if (op?.op === "insert" && typeof op.node?.id === "string" && op.node?.type) {
      nodeTypes.set(op.node.id, op.node.type);
    } else if (op?.op === "delete" && typeof op.nodeId === "string") {
      nodeTypes.delete(op.nodeId);
    }
    resolved.push(op);
  }
  return resolved;
}

function measureNonImageOpsSize(source, ops) {
  const nodeTypes = new Map(
    Object.entries(source?.nodes ?? {}).map(([k, n]) => [k, n.type]),
  );
  const stripped = ops.map((op) => {
    if (op?.op === "insert") {
      if (typeof op.node?.id === "string" && op.node?.type) {
        nodeTypes.set(op.node.id, op.node.type);
      }
      if (op.node?.type === "image" && typeof op.node.src === "string") {
        return { ...op, node: { ...op.node, src: "" } };
      }
    } else if (op?.op === "update") {
      if (
        typeof op.nodeId === "string" &&
        nodeTypes.get(op.nodeId) === "image" &&
        op.patch &&
        typeof op.patch === "object" &&
        !Array.isArray(op.patch) &&
        typeof op.patch.src === "string"
      ) {
        return { ...op, patch: { ...op.patch, src: "" } };
      }
    } else if (op?.op === "delete" && typeof op.nodeId === "string") {
      nodeTypes.delete(op.nodeId);
    }
    return op;
  });
  return JSON.stringify(stripped).length;
}

export function edit(source, id, ops) {
  if (!Array.isArray(ops) || ops.length > MAX_EDIT_OPS) {
    throw Error("Provide up to 500 operations");
  }
  const serialized = JSON.stringify(ops);
  if (serialized.length > MAX_TOTAL_OPS_BYTES) {
    throw Error("Edit payload exceeds maximum allowed size");
  }
  if (
    serialized.length > MAX_NON_IMAGE_OPS_BYTES &&
    measureNonImageOpsSize(source, ops) > MAX_NON_IMAGE_OPS_BYTES
  ) {
    throw Error("Provide up to 500 operations");
  }
  const doc = source ?? createEmptyDocument(id);
  for (const op of ops) {
    if (
      ["duplicate", "set_tokens"].includes(op.op) ||
      doc.pages.some((p) => op.nodeId === p.rootId) ||
      op.node?.children?.length ||
      op.patch?.children !== undefined
    )
      throw Error("Use layer operations or project tokens");
  }
  return validate(applyOperations(doc, ops).document);
}

// Bind empty frames to component documents. Copies are fully resolved in each revision.
export function resolveScreen(
  source,
  bindings,
  components,
  tokens,
  styles = {},
) {
  const doc = structuredClone(source);
  doc.tokens = tokens;
  for (const [slot, component] of Object.entries(bindings)) {
    const target = doc.nodes[slot];
    if (
      target?.type !== "frame" ||
      target.children.length ||
      doc.pages.some((p) => p.rootId === slot)
    )
      throw Error("Expected empty slot: " + slot);
    const nodes = components(component).nodes;
    const [root] = nodes.root_main.children;
    function copy(id) {
      const key = id === root ? slot : slot + "::" + id;
      if (id !== root && doc.nodes[key])
        throw Error("Component id collision: " + key);
      const node = { ...nodes[id], id: key };
      doc.nodes[key] = node;
      if (node.children) node.children = node.children.map(copy);
      return key;
    }
    copy(root);
    Object.assign(doc.nodes[slot], {
      x: target.x,
      y: target.y,
      name: target.name,
    });
  }
  applyStyles(doc, styles);
  return validate(doc);
}

function applyStyles(doc, styles) {
  for (const [id, refs] of Object.entries(styles)) {
    const node = doc.nodes[id];
    if (!node || id in Object.prototype) throw Error("Unknown styled layer");
    for (const [property, key] of Object.entries(refs)) {
      const group = {
        gap: "spacing",
        padding: "spacing",
        radius: "radii",
        text: "typography",
        shadow: "shadows",
      }[property];
      if (!group || !Object.hasOwn(doc.tokens[group], key))
        throw Error("Unknown style " + property + ": " + key);
      const value = doc.tokens[group][key];
      if (property === "text" && node.type === "text")
        Object.assign(node, value);
      else if (property === "gap" && node.layout) node.layout.gap = value;
      else if (property === "padding" && node.layout)
        node.layout.padding = Array(4).fill(value);
      else if (property === "radius" && "cornerRadius" in node)
        node.cornerRadius = value;
      else if (property === "shadow") node.effects = [value];
      else throw Error("Incompatible style on " + id);
    }
  }
}
