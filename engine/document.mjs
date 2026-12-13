import {
  applyOperations,
  createEmptyDocument,
  DukaDocumentSchema,
} from "@duka/schema";

export function validate(input) {
  const doc = DukaDocumentSchema.parse(input);
  const seen = new Set();
  function visit(id, depth) {
    if (depth > 100 || seen.has(id) || id in Object.prototype)
      throw Error("Invalid layer tree: " + id);
    seen.add(id);
    const node = doc.nodes[id];
    if (node.type === "image") throw Error("Image layers are not supported");
    for (const child of node.children ?? []) visit(child, depth + 1);
  }
  for (const page of doc.pages) visit(page.rootId, 0);
  if (seen.size !== Object.keys(doc.nodes).length || seen.size > 3000)
    throw Error("Orphan layers or >3000 layers");
  return doc;
}

export function edit(source, id, ops) {
  if (
    !Array.isArray(ops) ||
    ops.length > 500 ||
    JSON.stringify(ops).length > 500000
  )
    throw Error("Provide up to 500 operations");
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
