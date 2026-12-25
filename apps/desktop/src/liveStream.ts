import {
  applyOperations,
  createEmptyDocument,
  DukaTokensSchema,
  solvePageLayout,
  type DukaDocument,
  type DukaOperation,
  type DukaTokens,
  type LayoutBox,
  type NodeId,
} from "@duka/schema";

export type StreamOpAction =
  | "insert"
  | "update"
  | "delete"
  | "move"
  | "set_auto_layout";

export type StreamTargetRect = {
  id: string;
  name: string;
  nodeType: string;
  action: StreamOpAction;
  x: number;
  y: number;
  width: number;
  height: number;
};

export type StreamHighlight = StreamTargetRect & {
  key: number;
  createdAt: number;
};

export type AgentCursorState = {
  x: number;
  y: number;
  label: string;
  action: StreamOpAction;
  visible: boolean;
  pulseKey: number;
  flipLeft: boolean;
};

export type CommittedRoundPreview = {
  width: number;
  height: number;
  png: string;
  svg?: string;
  version: number;
  screenId: string;
};

export type FrameLayoutInfo = {
  frameId: string;
  frameBox: LayoutBox;
  width: number;
  height: number;
  name: string;
  layout: Map<NodeId, LayoutBox>;
};

export type LiveStreamState = {
  active: boolean;
  round: number;
  screenId: string;
  screenName: string;
  intent: string;
  opCount: number;
  doc: DukaDocument | null;
  frameId: string | null;
  frameWidth: number;
  frameHeight: number;
  frameOffsetX: number;
  frameOffsetY: number;
  layout: Map<NodeId, LayoutBox> | null;
  committedFallback: CommittedRoundPreview | null;
  cursor: AgentCursorState | null;
  highlights: StreamHighlight[];
  renderTick: number;
};

export function createLiveBaseDoc(
  screenId: string,
  tokens?: Partial<DukaTokens> | null,
  baseDoc?: DukaDocument | null,
): DukaDocument {
  if (baseDoc) {
    return structuredClone(baseDoc);
  }
  const doc = createEmptyDocument(screenId);
  if (tokens) {
    const parsed = DukaTokensSchema.safeParse({
      ...doc.tokens,
      ...tokens,
    });
    if (parsed.success) {
      doc.tokens = parsed.data;
    }
  }
  return doc;
}

export function computeFrameLayout(doc: DukaDocument): FrameLayoutInfo | null {
  try {
    const page = doc.pages.find((p) => p.id === doc.meta.activePageId);
    if (!page) return null;
    const root = doc.nodes[page.rootId];
    if (!root || root.type !== "frame" && !("children" in root)) return null;
    const frameId = root.children?.[0];
    if (!frameId) return null;
    const frameNode = doc.nodes[frameId];
    if (!frameNode || frameNode.type !== "frame" || !frameNode.visible) {
      return null;
    }
    const layout = solvePageLayout(doc, doc.meta.activePageId);
    const frameBox = layout.get(frameId);
    if (
      !frameBox ||
      !(
        frameBox.width >= 1 &&
        frameBox.height >= 1 &&
        frameBox.width <= 4096 &&
        frameBox.height <= 4096
      )
    ) {
      return null;
    }
    return {
      frameId,
      frameBox,
      width: Math.ceil(frameBox.width),
      height: Math.ceil(frameBox.height),
      name: frameNode.name || frameId,
      layout,
    };
  } catch {
    return null;
  }
}

function getRelativeRect(
  doc: DukaDocument,
  layout: Map<NodeId, LayoutBox>,
  frameBox: LayoutBox,
  nodeId: string,
  action: StreamOpAction,
): StreamTargetRect | null {
  const node = doc.nodes[nodeId];
  const box = layout.get(nodeId);
  if (!node || !box) return null;
  return {
    id: nodeId,
    name: node.name || nodeId,
    nodeType: node.type,
    action,
    x: box.x - frameBox.x,
    y: box.y - frameBox.y,
    width: Math.max(0, box.width),
    height: Math.max(0, box.height),
  };
}

function computeCursorAnchor(
  target: StreamTargetRect,
  frame: FrameLayoutInfo,
): { x: number; y: number; flipLeft: boolean } {
  let rawX: number;
  let rawY: number;
  if (target.id === frame.frameId) {
    rawX = Math.min(120, frame.width * 0.15);
    rawY = Math.min(64, frame.height * 0.12);
  } else {
    rawX = target.x + Math.min(target.width * 0.35, 36);
    rawY = target.y + Math.min(target.height * 0.45, 24);
  }
  const x = Math.min(Math.max(6, rawX), Math.max(6, frame.width - 6));
  const y = Math.min(Math.max(6, rawY), Math.max(6, frame.height - 6));
  const flipLeft = x > frame.width - 210;
  return { x, y, flipLeft };
}

export type ApplyStreamOpResult =
  | {
      ok: true;
      doc: DukaDocument;
      frame: FrameLayoutInfo | null;
      target: StreamTargetRect | null;
      cursorAnchor: { x: number; y: number; flipLeft: boolean } | null;
      didResetForNewScreen: boolean;
    }
  | {
      ok: false;
      doc: DukaDocument;
    };

export function applyLiveStreamOp(
  doc: DukaDocument,
  op: DukaOperation,
  tokens?: Partial<DukaTokens> | null,
): ApplyStreamOpResult {
  let workingDoc = doc;
  let didResetForNewScreen = false;

  const activePage = workingDoc.pages.find(
    (p) => p.id === workingDoc.meta.activePageId,
  );
  const activeRootId = activePage?.rootId;

  // Auto-mode new-screen detection: if `insert` arrives for the active root
  // while it already has a frame, start a fresh document with current tokens.
  if (
    op.op === "insert" &&
    activeRootId &&
    op.parentId === activeRootId &&
    (workingDoc.nodes[activeRootId] as { children?: string[] } | undefined)
      ?.children?.length
  ) {
    workingDoc = createLiveBaseDoc(
      op.node.id,
      tokens ?? workingDoc.tokens,
      null,
    );
    didResetForNewScreen = true;
  }

  let preDeleteTarget: StreamTargetRect | null = null;
  if (op.op === "delete") {
    const prevFrame = computeFrameLayout(workingDoc);
    if (prevFrame) {
      preDeleteTarget = getRelativeRect(
        workingDoc,
        prevFrame.layout,
        prevFrame.frameBox,
        op.nodeId,
        "delete",
      );
    }
  }

  let nextDoc: DukaDocument;
  try {
    nextDoc = applyOperations(workingDoc, [op]).document;
  } catch {
    return { ok: false, doc: workingDoc };
  }

  const frame = computeFrameLayout(nextDoc);
  let target: StreamTargetRect | null = null;

  if (op.op === "delete") {
    target = preDeleteTarget;
  } else if (frame) {
    const action = op.op as StreamOpAction;
    const nodeId = op.op === "insert" ? op.node.id : (op as { nodeId: string }).nodeId;
    target = getRelativeRect(nextDoc, frame.layout, frame.frameBox, nodeId, action);
  }

  const cursorAnchor =
    frame && target ? computeCursorAnchor(target, frame) : null;

  return {
    ok: true,
    doc: nextDoc,
    frame,
    target,
    cursorAnchor,
    didResetForNewScreen,
  };
}

export type ApplyStreamOpsBatchResult = {
  appliedCount: number;
  doc: DukaDocument;
  frame: FrameLayoutInfo | null;
  targets: StreamTargetRect[];
  cursorAnchor: { x: number; y: number; flipLeft: boolean } | null;
  didResetForNewScreen: boolean;
};

export function applyLiveStreamOpsBatch(
  doc: DukaDocument,
  ops: DukaOperation[],
  tokens?: Partial<DukaTokens> | null,
): ApplyStreamOpsBatchResult {
  let workingDoc = doc;
  let didResetForNewScreen = false;
  let appliedCount = 0;

  const affected: Array<{
    nodeId: string;
    action: StreamOpAction;
    preDeleteTarget: StreamTargetRect | null;
  }> = [];

  for (const op of ops) {
    const activePage = workingDoc.pages.find(
      (p) => p.id === workingDoc.meta.activePageId,
    );
    const activeRootId = activePage?.rootId;

    if (
      op.op === "insert" &&
      activeRootId &&
      op.parentId === activeRootId &&
      (workingDoc.nodes[activeRootId] as { children?: string[] } | undefined)
        ?.children?.length
    ) {
      workingDoc = createLiveBaseDoc(
        op.node.id,
        tokens ?? workingDoc.tokens,
        null,
      );
      didResetForNewScreen = true;
      affected.length = 0;
    }

    let preDeleteTarget: StreamTargetRect | null = null;
    if (op.op === "delete") {
      const prevFrame = computeFrameLayout(workingDoc);
      if (prevFrame) {
        preDeleteTarget = getRelativeRect(
          workingDoc,
          prevFrame.layout,
          prevFrame.frameBox,
          op.nodeId,
          "delete",
        );
      }
    }

    try {
      workingDoc = applyOperations(workingDoc, [op]).document;
      appliedCount += 1;
      const action = op.op as StreamOpAction;
      const nodeId =
        op.op === "insert" ? op.node.id : (op as { nodeId: string }).nodeId;
      affected.push({ nodeId, action, preDeleteTarget });
    } catch {
      // Skip malformed single op without dropping the rest of the batch.
    }
  }

  const frame = appliedCount > 0 ? computeFrameLayout(workingDoc) : null;
  const targets: StreamTargetRect[] = [];
  if (appliedCount > 0) {
    const recent = affected.slice(-3);
    for (const item of recent) {
      if (item.action === "delete") {
        if (item.preDeleteTarget) targets.push(item.preDeleteTarget);
      } else if (frame) {
        const rect = getRelativeRect(
          workingDoc,
          frame.layout,
          frame.frameBox,
          item.nodeId,
          item.action,
        );
        if (rect) targets.push(rect);
      }
    }
  }

  const lastTarget = targets.length > 0 ? targets[targets.length - 1] : null;
  const cursorAnchor =
    frame && lastTarget ? computeCursorAnchor(lastTarget, frame) : null;

  return {
    appliedCount,
    doc: workingDoc,
    frame,
    targets,
    cursorAnchor,
    didResetForNewScreen,
  };
}

export function computeBatchDrainSize(
  queueLength: number,
  flushing: boolean,
): number {
  if (flushing) return queueLength;
  if (queueLength <= 24) return queueLength;
  return Math.min(30, Math.max(12, Math.ceil(queueLength / 6)));
}

export function computePlaybackDelay(
  _queueLength: number,
  _elapsedSinceLastMs: number,
  _flushing: boolean,
): number {
  return 0;
}
