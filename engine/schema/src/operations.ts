import { z } from "zod";
import {
  AutoLayoutSchema,
  DukaDocumentSchema,
  DukaNodeSchema,
  DukaTokensSchema,
  NodeIdSchema,
  isContainerNode,
  type DukaDocument,
  type DukaNode,
  type NodeId,
} from "./schema.js";
import { generateNodeId } from "./factory.js";

export const InsertOperationSchema = z.object({
  op: z.literal("insert"),
  parentId: NodeIdSchema,
  index: z.number().int().min(0).optional(),
  node: DukaNodeSchema,
});

export const UpdateOperationSchema = z.object({
  op: z.literal("update"),
  nodeId: NodeIdSchema,
  patch: z.record(z.string(), z.unknown()),
});

export const DeleteOperationSchema = z.object({
  op: z.literal("delete"),
  nodeId: NodeIdSchema,
});

export const MoveOperationSchema = z.object({
  op: z.literal("move"),
  nodeId: NodeIdSchema,
  newParentId: NodeIdSchema,
  index: z.number().int().min(0).optional(),
});

export const DuplicateOperationSchema = z.object({
  op: z.literal("duplicate"),
  nodeId: NodeIdSchema,
  newId: NodeIdSchema.optional(),
  offsetX: z.number().default(24),
  offsetY: z.number().default(24),
});

export const SetAutoLayoutOperationSchema = z.object({
  op: z.literal("set_auto_layout"),
  nodeId: NodeIdSchema,
  layout: AutoLayoutSchema,
});

export const SetTokensOperationSchema = z.object({
  op: z.literal("set_tokens"),
  tokens: DukaTokensSchema.partial(),
  merge: z.boolean().default(true),
});

export const DukaOperationSchema = z.discriminatedUnion("op", [
  InsertOperationSchema,
  UpdateOperationSchema,
  DeleteOperationSchema,
  MoveOperationSchema,
  DuplicateOperationSchema,
  SetAutoLayoutOperationSchema,
  SetTokensOperationSchema,
]);

export type DukaOperation = z.infer<typeof DukaOperationSchema>;

export interface ApplyOperationsResult {
  document: DukaDocument;
  appliedCount: number;
  createdIds: NodeId[];
  deletedIds: NodeId[];
}

function findParentId(doc: DukaDocument, targetId: NodeId): NodeId | null {
  for (const node of Object.values(doc.nodes)) {
    if (isContainerNode(node) && node.children.includes(targetId)) {
      return node.id;
    }
  }
  return null;
}

function collectSubtreeIds(doc: DukaDocument, rootId: NodeId): NodeId[] {
  const result: NodeId[] = [];
  const visited = new Set<NodeId>();
  const stack: NodeId[] = [rootId];
  while (stack.length > 0) {
    const currentId = stack.pop()!;
    if (visited.has(currentId)) continue;
    visited.add(currentId);
    const node = doc.nodes[currentId];
    if (!node) continue;
    result.push(currentId);
    if (isContainerNode(node)) {
      for (const childId of node.children) {
        if (!visited.has(childId)) {
          stack.push(childId);
        }
      }
    }
  }
  return result;
}

function cloneSubtree(
  doc: DukaDocument,
  sourceId: NodeId,
  overrideRootId?: NodeId,
): { newRootId: NodeId; clonedNodes: DukaNode[] } {
  const idMap = new Map<NodeId, NodeId>();
  const subtreeIds = collectSubtreeIds(doc, sourceId);

  for (const oldId of subtreeIds) {
    if (oldId === sourceId && overrideRootId) {
      idMap.set(oldId, overrideRootId);
    } else {
      idMap.set(oldId, generateNodeId(doc.nodes[oldId]?.type ?? "node"));
    }
  }

  const clonedNodes: DukaNode[] = subtreeIds.map((oldId) => {
    const original = structuredClone(doc.nodes[oldId]);
    const mappedId = idMap.get(oldId)!;
    original.id = mappedId;
    if (oldId === sourceId) {
      original.name = `${original.name} Copy`;
    }
    if (isContainerNode(original)) {
      original.children = original.children.map((cid) => idMap.get(cid)!);
    }
    return original;
  });

  return { newRootId: idMap.get(sourceId)!, clonedNodes };
}

export function applyOperations(
  inputDoc: DukaDocument,
  rawOps: DukaOperation[],
): ApplyOperationsResult {
  const ops = z.array(DukaOperationSchema).parse(rawOps);
  const doc: DukaDocument = structuredClone(inputDoc);
  const createdIds: NodeId[] = [];
  const deletedIds: NodeId[] = [];

  for (const op of ops) {
    switch (op.op) {
      case "insert": {
        const parent = doc.nodes[op.parentId];
        if (!parent || !isContainerNode(parent)) {
          throw new Error(
            `Cannot insert into "${op.parentId}": parent does not exist or is not a container`,
          );
        }
        if (doc.nodes[op.node.id]) {
          throw new Error(`Node "${op.node.id}" already exists`);
        }
        doc.nodes[op.node.id] = op.node;
        const insertIndex =
          op.index !== undefined
            ? Math.min(op.index, parent.children.length)
            : parent.children.length;
        parent.children.splice(insertIndex, 0, op.node.id);
        createdIds.push(op.node.id);
        break;
      }

      case "update": {
        const existing = doc.nodes[op.nodeId];
        if (!existing) {
          throw new Error(`Cannot update "${op.nodeId}": node not found`);
        }
        const merged = {
          ...existing,
          ...op.patch,
          id: existing.id,
          type: existing.type,
        };
        doc.nodes[op.nodeId] = DukaNodeSchema.parse(merged);
        break;
      }

      case "delete": {
        const isPageRoot = doc.pages.some((p) => p.rootId === op.nodeId);
        if (isPageRoot) {
          throw new Error(`Cannot delete page root "${op.nodeId}"`);
        }
        if (!doc.nodes[op.nodeId]) {
          throw new Error(`Cannot delete "${op.nodeId}": node not found`);
        }
        const parentId = findParentId(doc, op.nodeId);
        if (parentId) {
          const parent = doc.nodes[parentId];
          if (parent && isContainerNode(parent)) {
            parent.children = parent.children.filter((id) => id !== op.nodeId);
          }
        }
        const toRemove = collectSubtreeIds(doc, op.nodeId);
        for (const id of toRemove) {
          delete doc.nodes[id];
          deletedIds.push(id);
        }
        break;
      }

      case "move": {
        const isPageRoot = doc.pages.some((p) => p.rootId === op.nodeId);
        if (isPageRoot) {
          throw new Error(`Cannot move page root "${op.nodeId}"`);
        }
        if (!doc.nodes[op.nodeId]) {
          throw new Error(`Cannot move "${op.nodeId}": node not found`);
        }
        const newParent = doc.nodes[op.newParentId];
        if (!newParent || !isContainerNode(newParent)) {
          throw new Error(
            `Cannot move into "${op.newParentId}": target is not a container`,
          );
        }
        const subtree = collectSubtreeIds(doc, op.nodeId);
        if (subtree.includes(op.newParentId)) {
          throw new Error(
            `Cannot move "${op.nodeId}" into its own descendant "${op.newParentId}"`,
          );
        }
        const oldParentId = findParentId(doc, op.nodeId);
        if (oldParentId) {
          const oldParent = doc.nodes[oldParentId];
          if (oldParent && isContainerNode(oldParent)) {
            oldParent.children = oldParent.children.filter(
              (id) => id !== op.nodeId,
            );
          }
        }
        const targetIndex =
          op.index !== undefined
            ? Math.min(op.index, newParent.children.length)
            : newParent.children.length;
        newParent.children.splice(targetIndex, 0, op.nodeId);
        break;
      }

      case "duplicate": {
        const source = doc.nodes[op.nodeId];
        if (!source) {
          throw new Error(`Cannot duplicate "${op.nodeId}": node not found`);
        }
        const parentId = findParentId(doc, op.nodeId);
        if (!parentId) {
          throw new Error(`Cannot duplicate root node "${op.nodeId}"`);
        }
        if (op.newId && doc.nodes[op.newId]) {
          throw new Error(`Target duplicate id "${op.newId}" already exists`);
        }
        const { newRootId, clonedNodes } = cloneSubtree(
          doc,
          op.nodeId,
          op.newId,
        );
        for (const cloned of clonedNodes) {
          if (cloned.id === newRootId) {
            cloned.x += op.offsetX;
            cloned.y += op.offsetY;
          }
          doc.nodes[cloned.id] = cloned;
          createdIds.push(cloned.id);
        }
        const parent = doc.nodes[parentId];
        if (parent && isContainerNode(parent)) {
          const sourceIdx = parent.children.indexOf(op.nodeId);
          parent.children.splice(sourceIdx + 1, 0, newRootId);
        }
        break;
      }

      case "set_auto_layout": {
        const node = doc.nodes[op.nodeId];
        if (!node || node.type !== "frame") {
          throw new Error(
            `Cannot set auto-layout on "${op.nodeId}": node must be a frame`,
          );
        }
        node.layout = op.layout;
        break;
      }

      case "set_tokens": {
        if (op.merge) {
          doc.tokens = {
            colors: { ...doc.tokens.colors, ...(op.tokens.colors ?? {}) },
            typography: {
              ...doc.tokens.typography,
              ...(op.tokens.typography ?? {}),
            },
            radii: { ...doc.tokens.radii, ...(op.tokens.radii ?? {}) },
            spacing: { ...doc.tokens.spacing, ...(op.tokens.spacing ?? {}) },
            shadows: { ...doc.tokens.shadows, ...(op.tokens.shadows ?? {}) },
          };
        } else {
          doc.tokens = {
            colors: op.tokens.colors ?? {},
            typography: op.tokens.typography ?? {},
            radii: op.tokens.radii ?? {},
            spacing: op.tokens.spacing ?? {},
            shadows: op.tokens.shadows ?? {},
          };
        }
        break;
      }
    }
  }

  doc.meta.updatedAt = new Date().toISOString();
  const validated = DukaDocumentSchema.parse(doc);

  return {
    document: validated,
    appliedCount: ops.length,
    createdIds,
    deletedIds,
  };
}
