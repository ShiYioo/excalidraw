// Pure-Node Excalidraw v2 scene engine: standard JSON schema, templates,
// surgical upsert/delete with bound labels & arrows, auto-layout, and
// deterministic standalone SVG rendering. Zero external dependencies.

import crypto from "node:crypto";

export const EXCALIDRAW_SOURCE = "ohmygame-excalidraw";
export const SHAPE_TYPES = new Set(["rectangle", "ellipse", "diamond"]);
export const ALL_TYPES = new Set([
  "rectangle",
  "ellipse",
  "diamond",
  "text",
  "arrow",
  "line",
  "frame",
  "freedraw",
]);

const DEFAULT_FONT_SIZE = 16;
const DEFAULT_LINE_HEIGHT = 1.25;

/** Deterministic seeded PRNG (Mulberry32) for reproducible sketchy SVG strokes. */
function mulberry32(seed) {
  let a = (Number(seed) >>> 0) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashSeed(text) {
  let h = 2166136261;
  const str = String(text ?? "");
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) || 1;
}

export function generateId(prefix = "el") {
  const raw = crypto.randomBytes(6).toString("base64url").replace(/[^A-Za-z0-9]/g, "");
  return `${prefix}_${raw.slice(0, 8)}`;
}

/** Rough text bounding box estimator for Node-side layout and bound labels. */
export function estimateTextMetrics(text, fontSize = DEFAULT_FONT_SIZE, lineHeight = DEFAULT_LINE_HEIGHT) {
  const lines = String(text ?? "").split("\n");
  let maxUnits = 0;
  for (const line of lines) {
    let units = 0;
    for (const ch of line) {
      // CJK / full-width characters are roughly 1.0em; Latin roughly 0.58em.
      units += /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]/.test(ch) ? 1.0 : 0.58;
    }
    if (units > maxUnits) maxUnits = units;
  }
  const width = Math.max(16, Math.ceil(maxUnits * fontSize) + 8);
  const height = Math.max(Math.ceil(fontSize * lineHeight), Math.ceil(lines.length * fontSize * lineHeight));
  return { width, height, lines };
}

export function createEmptyScene({ backgroundColor = "#ffffff", gridSize = 20 } = {}) {
  return {
    type: "excalidraw",
    version: 2,
    source: EXCALIDRAW_SOURCE,
    elements: [],
    appState: {
      gridSize,
      viewBackgroundColor: backgroundColor,
    },
    files: {},
  };
}

/** Normalizes any parsed JSON into a valid Excalidraw v2 scene object. */
export function normalizeScene(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Scene must be a JSON object.");
  }
  const elements = Array.isArray(raw.elements) ? raw.elements.map((el) => normalizeElement(el)) : [];
  const appState =
    raw.appState && typeof raw.appState === "object" && !Array.isArray(raw.appState)
      ? { gridSize: 20, viewBackgroundColor: "#ffffff", ...raw.appState }
      : { gridSize: 20, viewBackgroundColor: "#ffffff" };
  const files = raw.files && typeof raw.files === "object" && !Array.isArray(raw.files) ? raw.files : {};
  return {
    type: "excalidraw",
    version: 2,
    source: typeof raw.source === "string" && raw.source ? raw.source : EXCALIDRAW_SOURCE,
    elements,
    appState,
    files,
  };
}

export function normalizeElement(spec, existing = null) {
  const type = spec.type ?? existing?.type ?? "rectangle";
  if (!ALL_TYPES.has(type)) {
    throw new Error(`Unsupported Excalidraw element type: "${type}". Supported: ${[...ALL_TYPES].join(", ")}.`);
  }
  const id = typeof spec.id === "string" && spec.id.trim() ? spec.id.trim() : existing?.id ?? generateId(type.slice(0, 3));
  const seed = Number.isFinite(spec.seed) ? spec.seed : existing?.seed ?? hashSeed(id);
  const now = Date.now();
  const base = {
    id,
    type,
    x: Number.isFinite(spec.x) ? spec.x : existing?.x ?? 0,
    y: Number.isFinite(spec.y) ? spec.y : existing?.y ?? 0,
    width: Number.isFinite(spec.width) ? spec.width : existing?.width ?? (type === "frame" ? 420 : type === "diamond" ? 150 : 180),
    height: Number.isFinite(spec.height) ? spec.height : existing?.height ?? (type === "frame" ? 280 : type === "diamond" ? 110 : 80),
    angle: Number.isFinite(spec.angle) ? spec.angle : existing?.angle ?? 0,
    strokeColor: typeof spec.strokeColor === "string" ? spec.strokeColor : existing?.strokeColor ?? "#1e1e1e",
    backgroundColor: typeof spec.backgroundColor === "string" ? spec.backgroundColor : existing?.backgroundColor ?? "transparent",
    fillStyle: typeof spec.fillStyle === "string" ? spec.fillStyle : existing?.fillStyle ?? "solid",
    strokeWidth: Number.isFinite(spec.strokeWidth) ? spec.strokeWidth : existing?.strokeWidth ?? 2,
    strokeStyle: typeof spec.strokeStyle === "string" ? spec.strokeStyle : existing?.strokeStyle ?? "solid",
    roughness: Number.isFinite(spec.roughness) ? spec.roughness : existing?.roughness ?? 1,
    opacity: Number.isFinite(spec.opacity) ? Math.max(0, Math.min(100, spec.opacity)) : existing?.opacity ?? 100,
    groupIds: Array.isArray(spec.groupIds) ? [...spec.groupIds] : existing?.groupIds ? [...existing.groupIds] : [],
    frameId: spec.frameId !== undefined ? spec.frameId : existing?.frameId ?? null,
    roundness: spec.roundness !== undefined ? spec.roundness : existing?.roundness ?? (type === "rectangle" ? { type: 3 } : null),
    seed,
    version: (existing?.version ?? 0) + 1,
    versionNonce: hashSeed(`${id}:${(existing?.version ?? 0) + 1}:${now}`),
    isDeleted: Boolean(spec.isDeleted ?? existing?.isDeleted ?? false),
    boundElements: Array.isArray(spec.boundElements)
      ? spec.boundElements.map((b) => ({ id: b.id, type: b.type }))
      : existing?.boundElements
        ? existing.boundElements.map((b) => ({ id: b.id, type: b.type }))
        : [],
    updated: now,
    link: spec.link !== undefined ? spec.link : existing?.link ?? null,
    locked: Boolean(spec.locked ?? existing?.locked ?? false),
  };

  if (type === "text") {
    const text = spec.text !== undefined ? String(spec.text) : existing?.text ?? "";
    const fontSize = Number.isFinite(spec.fontSize) ? spec.fontSize : existing?.fontSize ?? DEFAULT_FONT_SIZE;
    const fontFamily = Number.isFinite(spec.fontFamily) ? spec.fontFamily : existing?.fontFamily ?? 1;
    const lineHeight = Number.isFinite(spec.lineHeight) ? spec.lineHeight : existing?.lineHeight ?? DEFAULT_LINE_HEIGHT;
    const metrics = estimateTextMetrics(text, fontSize, lineHeight);
    return {
      ...base,
      width: Number.isFinite(spec.width) ? spec.width : existing?.width ?? metrics.width,
      height: Number.isFinite(spec.height) ? spec.height : existing?.height ?? metrics.height,
      text,
      fontSize,
      fontFamily,
      textAlign: spec.textAlign ?? existing?.textAlign ?? (spec.containerId || existing?.containerId ? "center" : "left"),
      verticalAlign: spec.verticalAlign ?? existing?.verticalAlign ?? (spec.containerId || existing?.containerId ? "middle" : "top"),
      containerId: spec.containerId !== undefined ? spec.containerId : existing?.containerId ?? null,
      originalText: spec.originalText !== undefined ? String(spec.originalText) : text,
      lineHeight,
    };
  }

  if (type === "arrow" || type === "line") {
    const points =
      Array.isArray(spec.points) && spec.points.length >= 2
        ? spec.points.map((p) => [Number(p[0]) || 0, Number(p[1]) || 0])
        : existing?.points
          ? existing.points.map((p) => [...p])
          : [[0, 0], [Number.isFinite(spec.width) ? spec.width : 120, Number.isFinite(spec.height) ? spec.height : 0]];
    const bounds = pointsBounds(points);
    return {
      ...base,
      width: bounds.width,
      height: bounds.height,
      points,
      lastCommittedPoint: null,
      startBinding: spec.startBinding !== undefined ? spec.startBinding : existing?.startBinding ?? null,
      endBinding: spec.endBinding !== undefined ? spec.endBinding : existing?.endBinding ?? null,
      startArrowhead: spec.startArrowhead !== undefined ? spec.startArrowhead : existing?.startArrowhead ?? null,
      endArrowhead:
        spec.endArrowhead !== undefined
          ? spec.endArrowhead
          : existing?.endArrowhead !== undefined
            ? existing.endArrowhead
            : type === "arrow"
              ? "arrow"
              : null,
    };
  }

  if (type === "freedraw") {
    const points =
      Array.isArray(spec.points) && spec.points.length >= 1
        ? spec.points.map((p) => [Number(p[0]) || 0, Number(p[1]) || 0])
        : existing?.points ?? [[0, 0], [10, 0]];
    const bounds = pointsBounds(points);
    return {
      ...base,
      width: bounds.width,
      height: bounds.height,
      points,
      pressures: Array.isArray(spec.pressures) ? [...spec.pressures] : existing?.pressures ?? [],
      simulatePressure: spec.simulatePressure !== undefined ? Boolean(spec.simulatePressure) : existing?.simulatePressure ?? true,
      lastCommittedPoint: null,
    };
  }

  if (type === "frame") {
    return {
      ...base,
      name: spec.name !== undefined ? String(spec.name) : spec.label !== undefined ? String(spec.label) : existing?.name ?? "Frame",
      strokeColor: typeof spec.strokeColor === "string" ? spec.strokeColor : existing?.strokeColor ?? "#868e96",
      backgroundColor: typeof spec.backgroundColor === "string" ? spec.backgroundColor : existing?.backgroundColor ?? "transparent",
      strokeStyle: typeof spec.strokeStyle === "string" ? spec.strokeStyle : existing?.strokeStyle ?? "dashed",
      roughness: Number.isFinite(spec.roughness) ? spec.roughness : existing?.roughness ?? 0,
    };
  }

  return base;
}

function pointsBounds(points) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [px, py] of points) {
    if (px < minX) minX = px;
    if (py < minY) minY = py;
    if (px > maxX) maxX = px;
    if (py > maxY) maxY = py;
  }
  if (!Number.isFinite(minX)) return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };
  return { minX, minY, maxX, maxY, width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY) };
}

/** Computes a boundary intersection point on a shape facing target point (tx, ty). */
export function shapeAnchor(shape, tx, ty, gap = 6) {
  const cx = shape.x + shape.width / 2;
  const cy = shape.y + shape.height / 2;
  const dx = tx - cx;
  const dy = ty - cy;
  const hw = shape.width / 2;
  const hh = shape.height / 2;
  if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) return { x: cx + hw + gap, y: cy };

  if (shape.type === "ellipse") {
    const angle = Math.atan2(dy, dx);
    return {
      x: cx + (hw + gap) * Math.cos(angle),
      y: cy + (hh + gap) * Math.sin(angle),
    };
  }

  if (shape.type === "diamond") {
    const denom = Math.abs(dx) / Math.max(1, hw) + Math.abs(dy) / Math.max(1, hh);
    const t = 1 / Math.max(1e-6, denom);
    const len = Math.hypot(dx, dy);
    return {
      x: cx + dx * t + (dx / len) * gap,
      y: cy + dy * t + (dy / len) * gap,
    };
  }

  // Rectangle / Frame
  const scaleX = Math.abs(dx) > 1e-6 ? hw / Math.abs(dx) : Infinity;
  const scaleY = Math.abs(dy) > 1e-6 ? hh / Math.abs(dy) : Infinity;
  const t = Math.min(scaleX, scaleY);
  const len = Math.hypot(dx, dy);
  return {
    x: cx + dx * t + (dx / len) * gap,
    y: cy + dy * t + (dy / len) * gap,
  };
}

/** Reconnects an arrow's x, y, points, width, height to its bound start/end elements. */
export function reconnectArrow(arrow, byId) {
  const startEl = arrow.startBinding?.elementId ? byId.get(arrow.startBinding.elementId) : null;
  const endEl = arrow.endBinding?.elementId ? byId.get(arrow.endBinding.elementId) : null;
  if (!startEl && !endEl) return;

  const startCenter = startEl
    ? { x: startEl.x + startEl.width / 2, y: startEl.y + startEl.height / 2 }
    : { x: arrow.x + (arrow.points?.[0]?.[0] ?? 0), y: arrow.y + (arrow.points?.[0]?.[1] ?? 0) };
  const lastPt = arrow.points?.[arrow.points.length - 1] ?? [100, 0];
  const endCenter = endEl
    ? { x: endEl.x + endEl.width / 2, y: endEl.y + endEl.height / 2 }
    : { x: arrow.x + lastPt[0], y: arrow.y + lastPt[1] };

  const startPos = startEl ? shapeAnchor(startEl, endCenter.x, endCenter.y, arrow.startBinding?.gap ?? 6) : startCenter;
  const endPos = endEl ? shapeAnchor(endEl, startCenter.x, startCenter.y, arrow.endBinding?.gap ?? 6) : endCenter;

  arrow.x = Math.round(startPos.x);
  arrow.y = Math.round(startPos.y);
  const dx = Math.round(endPos.x - startPos.x);
  const dy = Math.round(endPos.y - startPos.y);
  arrow.points = [
    [0, 0],
    [dx, dy],
  ];
  const bounds = pointsBounds(arrow.points);
  arrow.width = bounds.width;
  arrow.height = bounds.height;
}

/** Positions a bound text element cleanly at the center of its container shape or arrow midpoint. */
export function positionBoundText(textEl, container) {
  if (!container) return;
  const metrics = estimateTextMetrics(textEl.text, textEl.fontSize, textEl.lineHeight);
  textEl.width = metrics.width;
  textEl.height = metrics.height;
  if (container.type === "arrow" || container.type === "line") {
    const pts = container.points ?? [[0, 0], [0, 0]];
    const midIdx = Math.floor(pts.length / 2);
    const p0 = pts[Math.max(0, midIdx - 1)];
    const p1 = pts[midIdx] ?? p0;
    const mx = container.x + (p0[0] + p1[0]) / 2;
    const my = container.y + (p0[1] + p1[1]) / 2;
    textEl.x = Math.round(mx - textEl.width / 2);
    textEl.y = Math.round(my - textEl.height / 2 - 12);
  } else {
    textEl.x = Math.round(container.x + (container.width - textEl.width) / 2);
    textEl.y = Math.round(container.y + (container.height - textEl.height) / 2);
  }
}

function addBoundRef(el, ref) {
  if (!el) return;
  if (!Array.isArray(el.boundElements)) el.boundElements = [];
  if (!el.boundElements.some((b) => b.id === ref.id)) {
    el.boundElements.push({ id: ref.id, type: ref.type });
  }
}

function removeBoundRef(el, targetId) {
  if (!el || !Array.isArray(el.boundElements)) return;
  el.boundElements = el.boundElements.filter((b) => b.id !== targetId);
}

/** Deletes elements by ID (and any bound text labels); cleans up dangling references. */
export function deleteElements(scene, ids, { prune = true } = {}) {
  const normalized = normalizeScene(scene);
  const toDelete = new Set((ids ?? []).map(String));
  if (!toDelete.size) return { scene: normalized, deletedIds: [] };

  // Also delete text elements bound inside deleted containers.
  for (const el of normalized.elements) {
    if (el.type === "text" && el.containerId && toDelete.has(el.containerId)) {
      toDelete.add(el.id);
    }
  }

  const deletedIds = [];
  const nextElements = [];
  for (const el of normalized.elements) {
    if (toDelete.has(el.id)) {
      deletedIds.push(el.id);
      if (!prune) {
        nextElements.push({ ...el, isDeleted: true, version: el.version + 1, updated: Date.now() });
      }
      continue;
    }
    const copy = { ...el };
    if (Array.isArray(copy.boundElements)) {
      copy.boundElements = copy.boundElements.filter((b) => !toDelete.has(b.id));
    }
    if (copy.startBinding?.elementId && toDelete.has(copy.startBinding.elementId)) {
      copy.startBinding = null;
    }
    if (copy.endBinding?.elementId && toDelete.has(copy.endBinding.elementId)) {
      copy.endBinding = null;
    }
    nextElements.push(copy);
  }

  return {
    scene: { ...normalized, elements: nextElements },
    deletedIds,
  };
}

/** Adds or updates elements cleanly with auto-bound labels and arrow bindings. */
export function upsertElements(scene, specs, { replaceIds = [] } = {}) {
  let working = normalizeScene(scene);
  let replacedCount = 0;
  if (Array.isArray(replaceIds) && replaceIds.length > 0) {
    const del = deleteElements(working, replaceIds, { prune: true });
    working = del.scene;
    replacedCount = del.deletedIds.length;
  }

  const elements = [...working.elements];
  const byId = new Map(elements.map((el) => [el.id, el]));
  const createdIds = [];
  const updatedIds = [];
  const pendingArrows = [];

  for (const rawSpec of specs ?? []) {
    if (!rawSpec || typeof rawSpec !== "object") continue;
    const spec = { ...rawSpec };
    const existing = spec.id ? byId.get(spec.id) : null;

    // Handle shorthand `from` / `to` for arrows & lines.
    if ((spec.type === "arrow" || spec.type === "line" || existing?.type === "arrow") && (spec.from || spec.to)) {
      if (spec.from) {
        spec.startBinding = { elementId: String(spec.from), focus: 0, gap: 6 };
      }
      if (spec.to) {
        spec.endBinding = { elementId: String(spec.to), focus: 0, gap: 6 };
      }
    }

    const labelText = spec.type !== "text" && spec.type !== "frame" && spec.label !== undefined ? String(spec.label) : undefined;
    const el = normalizeElement(spec, existing);

    if (existing) {
      const idx = elements.findIndex((item) => item.id === existing.id);
      if (idx >= 0) elements[idx] = el;
      updatedIds.push(el.id);
    } else {
      elements.push(el);
      createdIds.push(el.id);
    }
    byId.set(el.id, el);

    if (el.type === "arrow" || el.type === "line") {
      pendingArrows.push(el);
    }

    // Create or update bound label text element.
    if (labelText !== undefined) {
      const existingLabelRef = (el.boundElements ?? []).find((b) => b.type === "text");
      const existingLabel = existingLabelRef ? byId.get(existingLabelRef.id) : elements.find((item) => item.type === "text" && item.containerId === el.id && !item.isDeleted);
      const labelId = existingLabel?.id ?? `${el.id}_label`;
      const textEl = normalizeElement(
        {
          id: labelId,
          type: "text",
          text: labelText,
          originalText: labelText,
          fontSize: spec.fontSize ?? existingLabel?.fontSize ?? DEFAULT_FONT_SIZE,
          fontFamily: spec.fontFamily ?? existingLabel?.fontFamily ?? 1,
          strokeColor: spec.labelColor ?? spec.strokeColor ?? existingLabel?.strokeColor ?? el.strokeColor,
          containerId: el.id,
          textAlign: "center",
          verticalAlign: "middle",
          groupIds: el.groupIds,
          frameId: el.frameId,
        },
        existingLabel,
      );
      positionBoundText(textEl, el);
      addBoundRef(el, { id: textEl.id, type: "text" });
      if (existingLabel) {
        const idx = elements.findIndex((item) => item.id === existingLabel.id);
        if (idx >= 0) elements[idx] = textEl;
      } else {
        elements.push(textEl);
      }
      byId.set(textEl.id, textEl);
    }
  }

  // Resolve arrow bindings and edge-to-edge anchor points after all nodes are present.
  for (const arrow of pendingArrows) {
    if (arrow.startBinding?.elementId) {
      const target = byId.get(arrow.startBinding.elementId);
      if (target) addBoundRef(target, { id: arrow.id, type: "arrow" });
    }
    if (arrow.endBinding?.elementId) {
      const target = byId.get(arrow.endBinding.elementId);
      if (target) addBoundRef(target, { id: arrow.id, type: "arrow" });
    }
    if (arrow.startBinding?.elementId || arrow.endBinding?.elementId) {
      reconnectArrow(arrow, byId);
      const labelRef = (arrow.boundElements ?? []).find((b) => b.type === "text");
      if (labelRef) positionBoundText(byId.get(labelRef.id), arrow);
    }
  }

  // Also reconnect any existing arrows attached to updated nodes and reposition their bound labels.
  if (updatedIds.length > 0) {
    const updatedSet = new Set(updatedIds);
    for (const el of elements) {
      if (el.isDeleted) continue;
      if (el.type === "text" && el.containerId && updatedSet.has(el.containerId)) {
        positionBoundText(el, byId.get(el.containerId));
      }
      if (
        (el.type === "arrow" || el.type === "line") &&
        ((el.startBinding?.elementId && updatedSet.has(el.startBinding.elementId)) ||
          (el.endBinding?.elementId && updatedSet.has(el.endBinding.elementId)))
      ) {
        reconnectArrow(el, byId);
        const labelRef = (el.boundElements ?? []).find((b) => b.type === "text");
        if (labelRef) positionBoundText(byId.get(labelRef.id), el);
      }
    }
  }

  return {
    scene: { ...working, elements },
    createdIds,
    updatedIds,
    replacedCount,
  };
}

/** Auto-layouts nodes (`flow-horizontal`, `flow-vertical`, `grid`) and reconnects arrows cleanly. */
export function layoutScene(
  scene,
  { mode = "flow-horizontal", ids = null, gapX = 80, gapY = 60, columns = 3, originX = 80, originY = 80 } = {},
) {
  const working = normalizeScene(scene);
  const active = working.elements.filter((el) => !el.isDeleted);
  const byId = new Map(active.map((el) => [el.id, el]));

  const idFilter = Array.isArray(ids) && ids.length > 0 ? new Set(ids) : null;
  const targets = active.filter((el) => {
    if (idFilter) return idFilter.has(el.id) && el.type !== "arrow" && el.type !== "line" && !(el.type === "text" && el.containerId);
    return SHAPE_TYPES.has(el.type);
  });

  if (targets.length === 0) {
    return { scene: working, movedIds: [] };
  }

  const targetIds = new Set(targets.map((el) => el.id));
  const arrows = active.filter((el) => el.type === "arrow" || el.type === "line");

  // Build directed graph for topological layer assignment in flow layouts.
  const outgoing = new Map(targets.map((el) => [el.id, []]));
  const inDegree = new Map(targets.map((el) => [el.id, 0]));
  for (const arrow of arrows) {
    const fromId = arrow.startBinding?.elementId;
    const toId = arrow.endBinding?.elementId;
    if (fromId && toId && fromId !== toId && targetIds.has(fromId) && targetIds.has(toId)) {
      outgoing.get(fromId).push(toId);
      inDegree.set(toId, (inDegree.get(toId) ?? 0) + 1);
    }
  }

  const ordered = [];
  if (mode === "grid") {
    ordered.push(...targets);
  } else {
    // Topological layers with cycle fallback.
    const remaining = new Map(inDegree);
    const visited = new Set();
    const layers = [];
    while (visited.size < targets.length) {
      let roots = targets.filter((el) => !visited.has(el.id) && (remaining.get(el.id) ?? 0) === 0);
      if (roots.length === 0) {
        // Break cycle cleanly by picking first unvisited node with smallest remaining in-degree.
        const unvisited = targets.filter((el) => !visited.has(el.id));
        unvisited.sort((a, b) => (remaining.get(a.id) ?? 0) - (remaining.get(b.id) ?? 0));
        roots = [unvisited[0]];
      }
      layers.push(roots);
      for (const node of roots) {
        visited.add(node.id);
        for (const nextId of outgoing.get(node.id) ?? []) {
          remaining.set(nextId, Math.max(0, (remaining.get(nextId) ?? 0) - 1));
        }
      }
    }

    if (mode === "flow-horizontal") {
      let curX = originX;
      for (const layer of layers) {
        const layerWidth = Math.max(...layer.map((n) => n.width));
        let curY = originY;
        for (const node of layer) {
          node.x = Math.round(curX + (layerWidth - node.width) / 2);
          node.y = Math.round(curY);
          node.version += 1;
          curY += node.height + gapY;
        }
        curX += layerWidth + gapX;
      }
    } else {
      // flow-vertical
      let curY = originY;
      for (const layer of layers) {
        const layerHeight = Math.max(...layer.map((n) => n.height));
        let curX = originX;
        for (const node of layer) {
          node.x = Math.round(curX);
          node.y = Math.round(curY + (layerHeight - node.height) / 2);
          node.version += 1;
          curX += node.width + gapX;
        }
        curY += layerHeight + gapY;
      }
    }
  }

  if (mode === "grid") {
    const cols = Math.max(1, Math.floor(columns));
    const colWidths = Array.from({ length: cols }, () => 0);
    const rowCount = Math.ceil(ordered.length / cols);
    const rowHeights = Array.from({ length: rowCount }, () => 0);
    ordered.forEach((node, idx) => {
      const c = idx % cols;
      const r = Math.floor(idx / cols);
      if (node.width > colWidths[c]) colWidths[c] = node.width;
      if (node.height > rowHeights[r]) rowHeights[r] = node.height;
    });
    ordered.forEach((node, idx) => {
      const c = idx % cols;
      const r = Math.floor(idx / cols);
      let x = originX;
      for (let i = 0; i < c; i++) x += colWidths[i] + gapX;
      let y = originY;
      for (let i = 0; i < r; i++) y += rowHeights[i] + gapY;
      node.x = Math.round(x + (colWidths[c] - node.width) / 2);
      node.y = Math.round(y + (rowHeights[r] - node.height) / 2);
      node.version += 1;
    });
  }

  // Reposition bound text labels and reconnect all bound arrows.
  for (const el of active) {
    if (el.type === "text" && el.containerId && targetIds.has(el.containerId)) {
      positionBoundText(el, byId.get(el.containerId));
    }
  }
  for (const arrow of arrows) {
    if (
      (arrow.startBinding?.elementId && targetIds.has(arrow.startBinding.elementId)) ||
      (arrow.endBinding?.elementId && targetIds.has(arrow.endBinding.elementId))
    ) {
      reconnectArrow(arrow, byId);
      arrow.version += 1;
      const labelRef = (arrow.boundElements ?? []).find((b) => b.type === "text");
      if (labelRef) positionBoundText(byId.get(labelRef.id), arrow);
    }
  }

  return {
    scene: working,
    movedIds: targets.map((el) => el.id),
  };
}

/** Computes bounding box of all active elements in a scene. */
export function sceneBounds(scene) {
  const active = (scene.elements ?? []).filter((el) => !el.isDeleted);
  if (active.length === 0) return { minX: 0, minY: 0, maxX: 640, maxY: 400, width: 640, height: 400 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const el of active) {
    if ((el.type === "arrow" || el.type === "line" || el.type === "freedraw") && Array.isArray(el.points) && el.points.length) {
      for (const [px, py] of el.points) {
        const ax = el.x + px;
        const ay = el.y + py;
        if (ax < minX) minX = ax;
        if (ay < minY) minY = ay;
        if (ax > maxX) maxX = ax;
        if (ay > maxY) maxY = ay;
      }
    } else {
      if (el.x < minX) minX = el.x;
      if (el.y < minY) minY = el.y;
      if (el.x + el.width > maxX) maxX = el.x + el.width;
      if (el.y + el.height > maxY) maxY = el.y + el.height;
    }
  }
  return {
    minX: Math.floor(minX),
    minY: Math.floor(minY),
    maxX: Math.ceil(maxX),
    maxY: Math.ceil(maxY),
    width: Math.max(1, Math.ceil(maxX - minX)),
    height: Math.max(1, Math.ceil(maxY - minY)),
  };
}

/** Builds a concise, agent-friendly structured summary of a scene. */
export function summarizeScene(scene) {
  const active = (scene.elements ?? []).filter((el) => !el.isDeleted);
  const byId = new Map(active.map((el) => [el.id, el]));
  const boundTextOf = (container) => {
    const ref = (container.boundElements ?? []).find((b) => b.type === "text");
    const textEl = ref ? byId.get(ref.id) : active.find((el) => el.type === "text" && el.containerId === container.id);
    return textEl?.text ?? "";
  };

  const frames = [];
  const nodes = [];
  const arrows = [];
  const texts = [];
  const groups = {};

  for (const el of active) {
    for (const gid of el.groupIds ?? []) {
      if (!groups[gid]) groups[gid] = [];
      groups[gid].push(el.id);
    }
    if (el.type === "frame") {
      frames.push({ id: el.id, name: el.name ?? "Frame", x: Math.round(el.x), y: Math.round(el.y), width: Math.round(el.width), height: Math.round(el.height) });
    } else if (SHAPE_TYPES.has(el.type)) {
      nodes.push({
        id: el.id,
        type: el.type,
        label: boundTextOf(el),
        x: Math.round(el.x),
        y: Math.round(el.y),
        width: Math.round(el.width),
        height: Math.round(el.height),
        strokeColor: el.strokeColor,
        backgroundColor: el.backgroundColor,
        ...(el.frameId ? { frameId: el.frameId } : {}),
        ...(el.groupIds?.length ? { groupIds: el.groupIds } : {}),
      });
    } else if (el.type === "arrow" || el.type === "line") {
      arrows.push({
        id: el.id,
        type: el.type,
        label: boundTextOf(el),
        from: el.startBinding?.elementId ?? null,
        to: el.endBinding?.elementId ?? null,
        startArrowhead: el.startArrowhead ?? null,
        endArrowhead: el.endArrowhead ?? null,
      });
    } else if (el.type === "text" && !el.containerId) {
      texts.push({
        id: el.id,
        text: el.text,
        x: Math.round(el.x),
        y: Math.round(el.y),
        fontSize: el.fontSize,
      });
    }
  }

  return {
    elementCount: active.length,
    frameCount: frames.length,
    nodeCount: nodes.length,
    arrowCount: arrows.length,
    textCount: texts.length,
    groupCount: Object.keys(groups).length,
    frames,
    nodes,
    arrows,
    texts,
    groups,
    bounds: sceneBounds(scene),
  };
}

/** Built-in game-design whiteboard templates. */
export function createTemplateScene(template = "blank", title = "") {
  const scene = createEmptyScene();
  const heading = (text, x = 80, y = 24) => ({
    id: "board_title",
    type: "text",
    x,
    y,
    text,
    fontSize: 24,
    strokeColor: "#1e1e1e",
  });

  if (template === "blank") {
    if (title) return upsertElements(scene, [heading(title, 80, 40)]).scene;
    return scene;
  }

  if (template === "game-loop") {
    return upsertElements(scene, [
      heading(title || "Core Game Loop", 80, 28),
      { id: "explore", type: "rectangle", x: 80, y: 120, width: 170, height: 80, label: "Explore World", strokeColor: "#1971c2", backgroundColor: "#d0ebff" },
      { id: "encounter", type: "diamond", x: 320, y: 105, width: 160, height: 110, label: "Enemy / Event?", strokeColor: "#e8590c", backgroundColor: "#ffe8cc" },
      { id: "combat", type: "rectangle", x: 550, y: 120, width: 170, height: 80, label: "Resolve Combat", strokeColor: "#c92a2a", backgroundColor: "#ffc9c9" },
      { id: "reward", type: "rectangle", x: 550, y: 270, width: 170, height: 80, label: "Collect Loot & XP", strokeColor: "#2b8a3e", backgroundColor: "#d3f9d8" },
      { id: "upgrade", type: "rectangle", x: 200, y: 270, width: 200, height: 80, label: "Upgrade Gear & Skills", strokeColor: "#6741d9", backgroundColor: "#e5dbff" },
      { id: "arr_1", type: "arrow", from: "explore", to: "encounter", strokeColor: "#1e1e1e" },
      { id: "arr_2", type: "arrow", from: "encounter", to: "combat", label: "Yes", strokeColor: "#c92a2a" },
      { id: "arr_3", type: "arrow", from: "combat", to: "reward", strokeColor: "#2b8a3e" },
      { id: "arr_4", type: "arrow", from: "reward", to: "upgrade", strokeColor: "#6741d9" },
      { id: "arr_5", type: "arrow", from: "upgrade", to: "explore", label: "Next Run", strokeColor: "#1971c2" },
    ]).scene;
  }

  if (template === "level-layout") {
    return upsertElements(scene, [
      heading(title || "Level Layout & Flow", 60, 20),
      { id: "zone_safe", type: "frame", x: 50, y: 70, width: 230, height: 220, name: "Safe Zone" },
      { id: "zone_combat", type: "frame", x: 320, y: 70, width: 470, height: 340, name: "Main Dungeon" },
      { id: "spawn", type: "ellipse", x: 95, y: 140, width: 140, height: 80, label: "Player Spawn", strokeColor: "#2b8a3e", backgroundColor: "#d3f9d8", frameId: "zone_safe" },
      { id: "hub", type: "rectangle", x: 350, y: 140, width: 160, height: 80, label: "Central Hub", strokeColor: "#1971c2", backgroundColor: "#d0ebff", frameId: "zone_combat" },
      { id: "puzzle_room", type: "rectangle", x: 580, y: 100, width: 170, height: 74, label: "Key Puzzle Room", strokeColor: "#f08c00", backgroundColor: "#fff3bf", frameId: "zone_combat" },
      { id: "secret_vault", type: "rectangle", x: 580, y: 210, width: 170, height: 74, label: "Secret Treasure", strokeColor: "#6741d9", backgroundColor: "#e5dbff", frameId: "zone_combat" },
      { id: "boss_gate", type: "diamond", x: 365, y: 280, width: 130, height: 100, label: "Has Key?", strokeColor: "#e8590c", backgroundColor: "#ffe8cc", frameId: "zone_combat" },
      { id: "boss_arena", type: "rectangle", x: 840, y: 285, width: 180, height: 90, label: "Boss Arena", strokeColor: "#c92a2a", backgroundColor: "#ffc9c9" },
      { id: "l_1", type: "arrow", from: "spawn", to: "hub" },
      { id: "l_2", type: "arrow", from: "hub", to: "puzzle_room" },
      { id: "l_3", type: "arrow", from: "hub", to: "secret_vault", strokeStyle: "dashed", label: "Hidden" },
      { id: "l_4", type: "arrow", from: "hub", to: "boss_gate" },
      { id: "l_5", type: "arrow", from: "boss_gate", to: "boss_arena", label: "Unlock" },
    ]).scene;
  }

  if (template === "ui-wireframe") {
    return upsertElements(scene, [
      heading(title || "Game HUD & Screen Wireframe", 60, 20),
      { id: "screen_hud", type: "frame", x: 60, y: 70, width: 560, height: 340, name: "16:9 Gameplay HUD" },
      { id: "hp_bar", type: "rectangle", x: 84, y: 96, width: 180, height: 40, label: "HP / Stamina Bar", strokeColor: "#c92a2a", backgroundColor: "#ffe3e3", frameId: "screen_hud" },
      { id: "minimap", type: "rectangle", x: 470, y: 96, width: 126, height: 100, label: "Minimap", strokeColor: "#1971c2", backgroundColor: "#e7f5ff", frameId: "screen_hud" },
      { id: "viewport", type: "rectangle", x: 210, y: 165, width: 220, height: 110, label: "Game Viewport", strokeColor: "#868e96", backgroundColor: "#f8f9fa", strokeStyle: "dashed", frameId: "screen_hud" },
      { id: "hotbar", type: "rectangle", x: 160, y: 334, width: 340, height: 54, label: "Skill & Item Hotbar [1-6]", strokeColor: "#6741d9", backgroundColor: "#f3f0ff", frameId: "screen_hud" },
      { id: "pause_btn", type: "rectangle", x: 520, y: 340, width: 76, height: 42, label: "Pause", strokeColor: "#495057", backgroundColor: "#f1f3f5", frameId: "screen_hud" },
    ]).scene;
  }

  if (template === "state-machine") {
    return upsertElements(scene, [
      heading(title || "Character State Machine", 60, 20),
      { id: "st_idle", type: "ellipse", x: 80, y: 160, width: 140, height: 76, label: "Idle", strokeColor: "#495057", backgroundColor: "#f1f3f5" },
      { id: "st_move", type: "rectangle", x: 300, y: 90, width: 150, height: 76, label: "Move / Sprint", strokeColor: "#1971c2", backgroundColor: "#d0ebff" },
      { id: "st_jump", type: "rectangle", x: 300, y: 230, width: 150, height: 76, label: "Jump / Air", strokeColor: "#0c8599", backgroundColor: "#c5f6fa" },
      { id: "st_attack", type: "rectangle", x: 540, y: 90, width: 160, height: 76, label: "Attack Combo", strokeColor: "#e8590c", backgroundColor: "#ffe8cc" },
      { id: "st_hurt", type: "rectangle", x: 540, y: 230, width: 160, height: 76, label: "Hitstun / Hurt", strokeColor: "#c92a2a", backgroundColor: "#ffc9c9" },
      { id: "tr_1", type: "arrow", from: "st_idle", to: "st_move", label: "Move Input" },
      { id: "tr_2", type: "arrow", from: "st_idle", to: "st_jump", label: "Jump" },
      { id: "tr_3", type: "arrow", from: "st_move", to: "st_attack", label: "Attack" },
      { id: "tr_4", type: "arrow", from: "st_attack", to: "st_hurt", label: "Hit" },
      { id: "tr_5", type: "arrow", from: "st_jump", to: "st_hurt", label: "Hit" },
    ]).scene;
  }

  throw new Error(`Unknown template "${template}". Use blank, game-loop, level-layout, ui-wireframe, or state-machine.`);
}

// ---------------------------------------------------------------------------
// Deterministic pure-Node SVG renderer (sketchy hand-drawn or crisp vector)
// ---------------------------------------------------------------------------

function escapeXml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function adaptColor(color, theme) {
  if (!color || color === "transparent") return "none";
  if (theme === "dark") {
    const lower = color.toLowerCase();
    if (lower === "#1e1e1e" || lower === "#000000" || lower === "#000" || lower === "#161616") {
      return "#ececec";
    }
  }
  return color;
}

function dashArrayFor(strokeStyle, strokeWidth) {
  if (strokeStyle === "dashed") return `${Math.max(6, strokeWidth * 4)} ${Math.max(4, strokeWidth * 3)}`;
  if (strokeStyle === "dotted") return `${Math.max(1.5, strokeWidth)} ${Math.max(4, strokeWidth * 2.5)}`;
  return "";
}

function jitter(rand, amount) {
  return (rand() - 0.5) * 2 * amount;
}

function sketchyLinePath(x1, y1, x2, y2, rand, rough) {
  if (rough <= 0) return `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  const len = Math.hypot(x2 - x1, y2 - y1);
  const amp = Math.min(2.6, Math.max(0.6, (len / 120) * rough * 1.4));
  const mx = (x1 + x2) / 2 + jitter(rand, amp);
  const my = (y1 + y2) / 2 + jitter(rand, amp);
  return `M ${(x1 + jitter(rand, amp * 0.4)).toFixed(1)} ${(y1 + jitter(rand, amp * 0.4)).toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${(x2 + jitter(rand, amp * 0.4)).toFixed(1)} ${(y2 + jitter(rand, amp * 0.4)).toFixed(1)}`;
}

function sketchyPolygonPath(pts, rand, rough) {
  let d = "";
  const passes = rough > 0 ? 2 : 1;
  for (let pass = 0; pass < passes; pass++) {
    for (let i = 0; i < pts.length; i++) {
      const [x1, y1] = pts[i];
      const [x2, y2] = pts[(i + 1) % pts.length];
      d += sketchyLinePath(x1, y1, x2, y2, rand, rough * (pass === 0 ? 1 : 0.7)) + " ";
    }
  }
  return d.trim();
}

function sketchyEllipsePath(cx, cy, rx, ry, rand, rough) {
  const steps = 28;
  const passes = rough > 0 ? 2 : 1;
  let d = "";
  for (let pass = 0; pass < passes; pass++) {
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const rAmp = rough > 0 ? rough * 1.4 : 0;
      const px = cx + (rx + jitter(rand, rAmp)) * Math.cos(a);
      const py = cy + (ry + jitter(rand, rAmp)) * Math.sin(a);
      pts.push([px, py]);
    }
    d += `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)} `;
    for (let i = 1; i < pts.length; i++) {
      d += `L ${pts[i][0].toFixed(1)} ${pts[i][1].toFixed(1)} `;
    }
  }
  return d.trim();
}

function renderArrowheadSvg(tipX, tipY, fromX, fromY, headType, stroke, strokeWidth) {
  if (!headType) return "";
  const angle = Math.atan2(tipY - fromY, tipX - fromX);
  const size = Math.max(10, strokeWidth * 5);
  const spread = Math.PI / 6.5;

  if (headType === "dot") {
    return `<circle cx="${tipX.toFixed(1)}" cy="${tipY.toFixed(1)}" r="${(size * 0.36).toFixed(1)}" fill="${stroke}" />`;
  }
  if (headType === "bar") {
    const p1x = tipX + Math.cos(angle + Math.PI / 2) * (size * 0.55);
    const p1y = tipY + Math.sin(angle + Math.PI / 2) * (size * 0.55);
    const p2x = tipX - Math.cos(angle + Math.PI / 2) * (size * 0.55);
    const p2y = tipY - Math.sin(angle + Math.PI / 2) * (size * 0.55);
    return `<line x1="${p1x.toFixed(1)}" y1="${p1y.toFixed(1)}" x2="${p2x.toFixed(1)}" y2="${p2y.toFixed(1)}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linecap="round" />`;
  }

  const lx = tipX - size * Math.cos(angle - spread);
  const ly = tipY - size * Math.sin(angle - spread);
  const rx = tipX - size * Math.cos(angle + spread);
  const ry = tipY - size * Math.sin(angle + spread);

  if (headType === "triangle") {
    return `<polygon points="${tipX.toFixed(1)},${tipY.toFixed(1)} ${lx.toFixed(1)},${ly.toFixed(1)} ${rx.toFixed(1)},${ry.toFixed(1)}" fill="${stroke}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round" />`;
  }
  return `<path d="M ${lx.toFixed(1)} ${ly.toFixed(1)} L ${tipX.toFixed(1)} ${tipY.toFixed(1)} L ${rx.toFixed(1)} ${ry.toFixed(1)}" fill="none" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" />`;
}

export function renderSceneSvg(scene, { style = "sketchy", theme = "light", padding = 32 } = {}) {
  const normalized = normalizeScene(scene);
  const active = normalized.elements.filter((el) => !el.isDeleted);
  const bounds = sceneBounds(normalized);
  const pad = Math.max(0, Number(padding) || 0);
  const viewX = bounds.minX - pad;
  const viewY = bounds.minY - pad;
  const viewW = Math.max(120, bounds.width + pad * 2);
  const viewH = Math.max(80, bounds.height + pad * 2);

  const bgColor =
    theme === "transparent"
      ? "none"
      : theme === "dark"
        ? "#18181b"
        : normalized.appState?.viewBackgroundColor || "#ffffff";

  const fontStack =
    style === "sketchy"
      ? "'Virgil', 'Segoe Print', 'Comic Sans MS', 'Chalkboard SE', -apple-system, BlinkMacSystemFont, sans-serif"
      : "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', sans-serif";

  const chunks = [];
  chunks.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewX} ${viewY} ${viewW} ${viewH}" width="${viewW}" height="${viewH}">`,
  );
  chunks.push(`  <defs><style>.ex-text { font-family: ${fontStack}; }</style></defs>`);
  if (bgColor !== "none") {
    chunks.push(`  <rect x="${viewX}" y="${viewY}" width="${viewW}" height="${viewH}" fill="${escapeXml(bgColor)}" />`);
  }

  // Draw frames first, then shapes/lines/arrows, then text on top.
  const ordered = [
    ...active.filter((el) => el.type === "frame"),
    ...active.filter((el) => el.type !== "frame" && el.type !== "text"),
    ...active.filter((el) => el.type === "text"),
  ];

  for (const el of ordered) {
    const rand = mulberry32(el.seed || hashSeed(el.id));
    const stroke = adaptColor(el.strokeColor, theme);
    const fill = adaptColor(el.backgroundColor, theme);
    const sw = el.strokeWidth || 2;
    const opacity = (el.opacity ?? 100) / 100;
    const opAttr = opacity < 1 ? ` opacity="${opacity.toFixed(2)}"` : "";
    const dash = dashArrayFor(el.strokeStyle, sw);
    const dashAttr = dash ? ` stroke-dasharray="${dash}"` : "";
    const rough = style === "crisp" ? 0 : el.roughness ?? 1;

    if (el.type === "frame") {
      const frameBg = theme === "dark" ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.02)";
      const labelColor = theme === "dark" ? "#a1a1aa" : "#52525b";
      chunks.push(
        `  <g id="${escapeXml(el.id)}"${opAttr}>`,
        `    <rect x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" rx="10" fill="${fill === "none" ? frameBg : escapeXml(fill)}" stroke="${escapeXml(stroke)}" stroke-width="1.5" stroke-dasharray="6 4" />`,
        `    <text x="${el.x + 12}" y="${el.y - 8}" fill="${labelColor}" font-size="13" font-weight="600" class="ex-text">${escapeXml(el.name || "Frame")}</text>`,
        `  </g>`,
      );
      continue;
    }

    if (el.type === "rectangle") {
      const rx = el.roundness ? Math.min(12, el.width * 0.12, el.height * 0.18) : 0;
      const gParts = [`  <g id="${escapeXml(el.id)}"${opAttr}>`];
      if (fill !== "none") {
        gParts.push(`    <rect x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" rx="${rx.toFixed(1)}" fill="${escapeXml(fill)}" />`);
      }
      if (rough > 0) {
        const pts = [
          [el.x, el.y],
          [el.x + el.width, el.y],
          [el.x + el.width, el.y + el.height],
          [el.x, el.y + el.height],
        ];
        gParts.push(
          `    <path d="${sketchyPolygonPath(pts, rand, rough)}" fill="none" stroke="${escapeXml(stroke)}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"${dashAttr} />`,
        );
      } else {
        gParts.push(
          `    <rect x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" rx="${rx.toFixed(1)}" fill="none" stroke="${escapeXml(stroke)}" stroke-width="${sw}"${dashAttr} />`,
        );
      }
      gParts.push(`  </g>`);
      chunks.push(...gParts);
      continue;
    }

    if (el.type === "diamond") {
      const cx = el.x + el.width / 2;
      const cy = el.y + el.height / 2;
      const pts = [
        [cx, el.y],
        [el.x + el.width, cy],
        [cx, el.y + el.height],
        [el.x, cy],
      ];
      const polyPoints = pts.map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`).join(" ");
      const gParts = [`  <g id="${escapeXml(el.id)}"${opAttr}>`];
      if (fill !== "none") {
        gParts.push(`    <polygon points="${polyPoints}" fill="${escapeXml(fill)}" />`);
      }
      if (rough > 0) {
        gParts.push(
          `    <path d="${sketchyPolygonPath(pts, rand, rough)}" fill="none" stroke="${escapeXml(stroke)}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"${dashAttr} />`,
        );
      } else {
        gParts.push(`    <polygon points="${polyPoints}" fill="none" stroke="${escapeXml(stroke)}" stroke-width="${sw}" stroke-linejoin="round"${dashAttr} />`);
      }
      gParts.push(`  </g>`);
      chunks.push(...gParts);
      continue;
    }

    if (el.type === "ellipse") {
      const cx = el.x + el.width / 2;
      const cy = el.y + el.height / 2;
      const rx = Math.max(1, el.width / 2);
      const ry = Math.max(1, el.height / 2);
      const gParts = [`  <g id="${escapeXml(el.id)}"${opAttr}>`];
      if (fill !== "none") {
        gParts.push(`    <ellipse cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" fill="${escapeXml(fill)}" />`);
      }
      if (rough > 0) {
        gParts.push(
          `    <path d="${sketchyEllipsePath(cx, cy, rx, ry, rand, rough)}" fill="none" stroke="${escapeXml(stroke)}" stroke-width="${sw}" stroke-linecap="round"${dashAttr} />`,
        );
      } else {
        gParts.push(`    <ellipse cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" fill="none" stroke="${escapeXml(stroke)}" stroke-width="${sw}"${dashAttr} />`);
      }
      gParts.push(`  </g>`);
      chunks.push(...gParts);
      continue;
    }

    if (el.type === "arrow" || el.type === "line") {
      const pts = (el.points ?? [[0, 0], [0, 0]]).map(([px, py]) => [el.x + px, el.y + py]);
      if (pts.length < 2) continue;
      let d = "";
      for (let i = 0; i < pts.length - 1; i++) {
        d += sketchyLinePath(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], rand, rough) + " ";
      }
      const gParts = [`  <g id="${escapeXml(el.id)}"${opAttr}>`];
      gParts.push(
        `    <path d="${d.trim()}" fill="none" stroke="${escapeXml(stroke)}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"${dashAttr} />`,
      );
      if (el.startArrowhead) {
        gParts.push(`    ${renderArrowheadSvg(pts[0][0], pts[0][1], pts[1][0], pts[1][1], el.startArrowhead, escapeXml(stroke), sw)}`);
      }
      if (el.endArrowhead) {
        const last = pts[pts.length - 1];
        const prev = pts[pts.length - 2];
        gParts.push(`    ${renderArrowheadSvg(last[0], last[1], prev[0], prev[1], el.endArrowhead, escapeXml(stroke), sw)}`);
      }
      gParts.push(`  </g>`);
      chunks.push(...gParts);
      continue;
    }

    if (el.type === "freedraw") {
      const pts = (el.points ?? []).map(([px, py]) => [el.x + px, el.y + py]);
      if (pts.length < 2) continue;
      let d = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
      for (let i = 1; i < pts.length - 1; i++) {
        const mx = (pts[i][0] + pts[i + 1][0]) / 2;
        const my = (pts[i][1] + pts[i + 1][1]) / 2;
        d += ` Q ${pts[i][0].toFixed(1)} ${pts[i][1].toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`;
      }
      const last = pts[pts.length - 1];
      d += ` L ${last[0].toFixed(1)} ${last[1].toFixed(1)}`;
      chunks.push(
        `  <path id="${escapeXml(el.id)}" d="${d}" fill="none" stroke="${escapeXml(stroke)}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"${opAttr} />`,
      );
      continue;
    }

    if (el.type === "text") {
      const fontSize = el.fontSize || DEFAULT_FONT_SIZE;
      const lineHeight = el.lineHeight || DEFAULT_LINE_HEIGHT;
      const lines = String(el.text ?? "").split("\n");
      const anchor = el.textAlign === "center" ? "middle" : el.textAlign === "right" ? "end" : "start";
      const tx = el.textAlign === "center" ? el.x + el.width / 2 : el.textAlign === "right" ? el.x + el.width : el.x;
      const lineStep = fontSize * lineHeight;
      const totalH = lines.length * lineStep;
      const startY =
        el.verticalAlign === "middle"
          ? el.y + (el.height - totalH) / 2 + fontSize * 0.85
          : el.y + fontSize * 0.85;

      const textColor = adaptColor(el.strokeColor, theme);
      const tspans = lines
        .map((line, i) => `<tspan x="${tx.toFixed(1)}" y="${(startY + i * lineStep).toFixed(1)}">${escapeXml(line || " ")}</tspan>`)
        .join("");
      chunks.push(
        `  <text id="${escapeXml(el.id)}" fill="${escapeXml(textColor)}" font-size="${fontSize}" text-anchor="${anchor}" class="ex-text"${opAttr}>${tspans}</text>`,
      );
    }
  }

  chunks.push("</svg>");
  return chunks.join("\n") + "\n";
}
