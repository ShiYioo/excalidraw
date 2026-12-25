// Interactive offline Excalidraw Whiteboard panel for OhMyGame.
// Communicates strictly through window.omg (call, state, subscribe, attach, copy).

const isZh = document.documentElement.lang?.toLowerCase().startsWith("zh");

const T = isZh
  ? {
      boardSelect: "选择白板",
      newBoard: "新建白板",
      sendSel: "发送选区到聊天",
      sendBoard: "发送白板到聊天",
      attachPng: "截图发给 AI",
      exportSvg: "导出 SVG",
      stroke: "描边",
      fill: "填充",
      width: "粗细",
      style: "风格",
      sketchy: "手绘",
      crisp: "清晰",
      autoLayout: "自动排版",
      fit: "适配画布",
      saved: "已保存",
      saving: "保存中…",
      loading: "加载中…",
      emptyTitle: "还没有设计白板",
      emptyDesc: "创建一个 .excalidraw 白板来规划核心循环、关卡布局或 UI 线框图，AI 可与你实时协同编辑。",
      createGameLoop: "新建核心循环",
      createBlank: "新建空白白板",
      modalTitle: "新建设计白板",
      pathLabel: "项目路径",
      cancel: "取消",
      create: "创建",
      selectedCount: (n) => `已选中 ${n} 个元素`,
      elementsCount: (n) => `${n} 个元素`,
      sentSelection: "已将选区发送到聊天框",
      attachedPng: "已将画布截图发送到聊天框",
      exportedSvg: (out) => `已导出 ${out}`,
      layoutDone: "已自动整理节点布局",
      reloadedFromAgent: "AI 更新了白板，已自动同步",
      presets: [
        { id: "game-loop", name: "核心玩法循环", desc: "探索 → 遭遇 → 战斗 → 成长" },
        { id: "level-layout", name: "关卡区域流向", desc: "出生点、枢纽、解谜与 Boss 房" },
        { id: "ui-wireframe", name: "UI 线框图", desc: "16:9 游戏 HUD 与快捷栏" },
        { id: "state-machine", name: "角色状态机", desc: "待机、移动、攻击与受击转换" },
        { id: "blank", name: "空白白板", desc: "从零自由绘制" },
      ],
    }
  : {
      boardSelect: "Select board",
      newBoard: "New board",
      sendSel: "Send selection to chat",
      sendBoard: "Send board to chat",
      attachPng: "Attach PNG",
      exportSvg: "Export SVG",
      stroke: "Stroke",
      fill: "Fill",
      width: "Width",
      style: "Style",
      sketchy: "Sketchy",
      crisp: "Crisp",
      autoLayout: "Auto-layout",
      fit: "Fit",
      saved: "Saved",
      saving: "Saving…",
      loading: "Loading…",
      emptyTitle: "No whiteboards yet",
      emptyDesc: "Create a standard .excalidraw board to sketch game loops, level layouts, or UI wireframes with live AI co-editing.",
      createGameLoop: "New Game Loop",
      createBlank: "Blank Board",
      modalTitle: "Create Whiteboard",
      pathLabel: "Project file path",
      cancel: "Cancel",
      create: "Create",
      selectedCount: (n) => `${n} selected`,
      elementsCount: (n) => `${n} elements`,
      sentSelection: "Sent selection context to chat",
      attachedPng: "Attached PNG snapshot to chat",
      exportedSvg: (out) => `Exported ${out}`,
      layoutDone: "Auto-layout applied",
      reloadedFromAgent: "Synced AI updates to whiteboard",
      presets: [
        { id: "game-loop", name: "Game Loop", desc: "Explore → Combat → Loot → Upgrade" },
        { id: "level-layout", name: "Level Layout", desc: "Spawn, Hub, Puzzle & Boss Arena" },
        { id: "ui-wireframe", name: "UI Wireframe", desc: "16:9 HUD, Minimap & Hotbar" },
        { id: "state-machine", name: "State Machine", desc: "Idle, Move, Jump, Attack, Hurt" },
        { id: "blank", name: "Blank Board", desc: "Start with an empty canvas" },
      ],
    };

const STROKE_COLORS = ["#1e1e1e", "#e03131", "#2f9e44", "#1971c2", "#f08c00", "#6741d9", "#0c8599", "#868e96"];
const FILL_COLORS = ["transparent", "#ffc9c9", "#d3f9d8", "#d0ebff", "#fff3bf", "#e5dbff", "#c5f6fa", "#f1f3f5"];

const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");
const stageEl = document.getElementById("stage");
const boardSelect = document.getElementById("board-select");
const inlineEditor = document.getElementById("inline-editor");
const emptyOverlay = document.getElementById("empty-overlay");
const toastEl = document.getElementById("toast");
const statusDot = document.getElementById("status-dot");
const statusText = document.getElementById("status-text");
const zoomReadout = document.getElementById("zoom-readout");
const btnSendSelection = document.getElementById("btn-send-selection");
const btnAttachPng = document.getElementById("btn-attach-png");
const btnExportSvg = document.getElementById("btn-export-svg");
const btnAutoLayout = document.getElementById("btn-auto-layout");
const btnUndo = document.getElementById("btn-undo");
const btnRedo = document.getElementById("btn-redo");
const btnDuplicate = document.getElementById("btn-duplicate");
const btnDelete = document.getElementById("btn-delete");
const newModal = document.getElementById("new-modal");
const newBoardPath = document.getElementById("new-board-path");
const presetGrid = document.getElementById("preset-grid");

// Apply localized labels
boardSelect.setAttribute("aria-label", T.boardSelect);
document.getElementById("btn-new-board").setAttribute("title", T.newBoard);
btnSendSelection.textContent = T.sendBoard;
btnAttachPng.textContent = T.attachPng;
btnExportSvg.textContent = T.exportSvg;
document.getElementById("lbl-stroke").textContent = T.stroke;
document.getElementById("lbl-fill").textContent = T.fill;
document.getElementById("lbl-width").textContent = T.width;
document.getElementById("lbl-style").textContent = T.style;
document.getElementById("btn-style-sketchy").textContent = T.sketchy;
document.getElementById("btn-style-crisp").textContent = T.crisp;
btnAutoLayout.textContent = T.autoLayout;
document.getElementById("btn-fit").textContent = T.fit;
document.getElementById("empty-title").textContent = T.emptyTitle;
document.getElementById("empty-desc").textContent = T.emptyDesc;
document.getElementById("btn-empty-gameloop").textContent = T.createGameLoop;
document.getElementById("btn-empty-blank").textContent = T.createBlank;
document.getElementById("modal-title").textContent = T.modalTitle;
newBoardPath.setAttribute("label", T.pathLabel);
document.getElementById("btn-modal-cancel").textContent = T.cancel;
document.getElementById("btn-modal-create").textContent = T.create;

// App state
let boards = [];
let activeFile = null;
let scene = emptyScene();
let selectedIds = new Set();
let activeTool = "select";
let spacePanning = false;
let viewport = { x: 40, y: 40, zoom: 1 };
let styleState = { strokeColor: "#1e1e1e", backgroundColor: "#d0ebff", strokeWidth: 2, roughness: 1 };

// Undo/Redo stacks (JSON snapshots of scene.elements)
let undoStack = [];
let redoStack = [];
let saveTimer = null;
let lastSelfSaveAt = 0;
let toastTimer = null;
let editingTextTarget = null;
let selectedPreset = "game-loop";

// Drag interaction state
let pointerState = null;

function emptyScene() {
  return {
    type: "excalidraw",
    version: 2,
    source: "ohmygame-excalidraw",
    elements: [],
    appState: { gridSize: 20, viewBackgroundColor: "#ffffff" },
    files: {},
  };
}

function isDarkMode() {
  return document.documentElement.dataset.appearance !== "light";
}

function adaptStroke(color) {
  if (!color || color === "transparent") return "transparent";
  if (isDarkMode() && (color.toLowerCase() === "#1e1e1e" || color === "#000000" || color === "#000")) {
    return "#ececec";
  }
  return color;
}

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.hidden = true;
  }, 2400);
}

function setStatus(text, kind = "ok") {
  statusText.textContent = text;
  statusDot.className = `wb-status-dot${kind === "saving" ? " saving" : kind === "error" ? " error" : ""}`;
}

function makeId(prefix = "el") {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) || 1;
}

function mulberry32(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function activeElements() {
  return (scene.elements ?? []).filter((el) => !el.isDeleted);
}

function elementById(id) {
  return (scene.elements ?? []).find((el) => el.id === id && !el.isDeleted) ?? null;
}

function boundTextOf(container) {
  if (!container) return null;
  const ref = (container.boundElements ?? []).find((b) => b.type === "text");
  if (ref) return elementById(ref.id);
  return activeElements().find((el) => el.type === "text" && el.containerId === container.id) ?? null;
}

function shapeAnchor(shape, tx, ty, gap = 6) {
  const cx = shape.x + shape.width / 2;
  const cy = shape.y + shape.height / 2;
  const dx = tx - cx;
  const dy = ty - cy;
  const hw = shape.width / 2;
  const hh = shape.height / 2;
  if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) return { x: cx + hw + gap, y: cy };
  if (shape.type === "ellipse") {
    const a = Math.atan2(dy, dx);
    return { x: cx + (hw + gap) * Math.cos(a), y: cy + (hh + gap) * Math.sin(a) };
  }
  if (shape.type === "diamond") {
    const denom = Math.abs(dx) / Math.max(1, hw) + Math.abs(dy) / Math.max(1, hh);
    const t = 1 / Math.max(1e-6, denom);
    const len = Math.hypot(dx, dy);
    return { x: cx + dx * t + (dx / len) * gap, y: cy + dy * t + (dy / len) * gap };
  }
  const sx = Math.abs(dx) > 1e-6 ? hw / Math.abs(dx) : Infinity;
  const sy = Math.abs(dy) > 1e-6 ? hh / Math.abs(dy) : Infinity;
  const t = Math.min(sx, sy);
  const len = Math.hypot(dx, dy);
  return { x: cx + dx * t + (dx / len) * gap, y: cy + dy * t + (dy / len) * gap };
}

function reconnectBoundArrows(movedIdSet) {
  const els = activeElements();
  const byId = new Map(els.map((e) => [e.id, e]));
  for (const el of els) {
    if (el.type === "text" && el.containerId && movedIdSet.has(el.containerId)) {
      positionBoundLabel(el, byId.get(el.containerId));
    }
    if (el.type === "arrow" || el.type === "line") {
      const sId = el.startBinding?.elementId;
      const eId = el.endBinding?.elementId;
      if ((sId && movedIdSet.has(sId)) || (eId && movedIdSet.has(eId))) {
        const sEl = sId ? byId.get(sId) : null;
        const eEl = eId ? byId.get(eId) : null;
        const sCenter = sEl
          ? { x: sEl.x + sEl.width / 2, y: sEl.y + sEl.height / 2 }
          : { x: el.x + (el.points?.[0]?.[0] ?? 0), y: el.y + (el.points?.[0]?.[1] ?? 0) };
        const last = el.points?.[el.points.length - 1] ?? [100, 0];
        const eCenter = eEl ? { x: eEl.x + eEl.width / 2, y: eEl.y + eEl.height / 2 } : { x: el.x + last[0], y: el.y + last[1] };
        const sp = sEl ? shapeAnchor(sEl, eCenter.x, eCenter.y, 6) : sCenter;
        const ep = eEl ? shapeAnchor(eEl, sCenter.x, sCenter.y, 6) : eCenter;
        el.x = Math.round(sp.x);
        el.y = Math.round(sp.y);
        el.points = [[0, 0], [Math.round(ep.x - sp.x), Math.round(ep.y - sp.y)]];
        el.width = Math.max(1, Math.abs(el.points[1][0]));
        el.height = Math.max(1, Math.abs(el.points[1][1]));
        const lbl = boundTextOf(el);
        if (lbl) positionBoundLabel(lbl, el);
      }
    }
  }
}

function positionBoundLabel(textEl, container) {
  if (!textEl || !container) return;
  const lines = String(textEl.text ?? "").split("\n");
  const fs = textEl.fontSize || 16;
  const lh = textEl.lineHeight || 1.25;
  ctx.font = `${fs}px ${getComputedStyle(document.documentElement).getPropertyValue("--font-sans") || "sans-serif"}`;
  const maxW = Math.max(24, ...lines.map((l) => ctx.measureText(l).width + 8));
  textEl.width = Math.ceil(maxW);
  textEl.height = Math.ceil(lines.length * fs * lh);
  if (container.type === "arrow" || container.type === "line") {
    const pts = container.points ?? [[0, 0], [0, 0]];
    const p0 = pts[0];
    const p1 = pts[pts.length - 1];
    textEl.x = Math.round(container.x + (p0[0] + p1[0]) / 2 - textEl.width / 2);
    textEl.y = Math.round(container.y + (p0[1] + p1[1]) / 2 - textEl.height / 2 - 12);
  } else {
    textEl.x = Math.round(container.x + (container.width - textEl.width) / 2);
    textEl.y = Math.round(container.y + (container.height - textEl.height) / 2);
  }
}

function screenToWorld(sx, sy) {
  return {
    x: (sx - viewport.x) / viewport.zoom,
    y: (sy - viewport.y) / viewport.zoom,
  };
}

function worldToScreen(wx, wy) {
  return {
    x: wx * viewport.zoom + viewport.x,
    y: wy * viewport.zoom + viewport.y,
  };
}

function elementBounds(el) {
  if ((el.type === "arrow" || el.type === "line" || el.type === "freedraw") && Array.isArray(el.points) && el.points.length) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [px, py] of el.points) {
      const ax = el.x + px;
      const ay = el.y + py;
      if (ax < minX) minX = ax;
      if (ay < minY) minY = ay;
      if (ax > maxX) maxX = ax;
      if (ay > maxY) maxY = ay;
    }
    return { x: minX, y: minY, w: Math.max(8, maxX - minX), h: Math.max(8, maxY - minY) };
  }
  return { x: el.x, y: el.y, w: el.width, h: el.height };
}

function pointToSegmentDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function hitTest(wx, wy, { shapesOnly = false } = {}) {
  const els = activeElements();
  // Search top-down: non-frames first, then frames last.
  const order = [
    ...els.filter((e) => e.type !== "frame" && !(e.type === "text" && e.containerId)).reverse(),
    ...els.filter((e) => e.type === "frame").reverse(),
  ];
  for (const el of order) {
    if (shapesOnly && !["rectangle", "ellipse", "diamond"].includes(el.type)) continue;
    if (el.type === "arrow" || el.type === "line" || el.type === "freedraw") {
      const pts = el.points ?? [];
      for (let i = 0; i < pts.length - 1; i++) {
        const d = pointToSegmentDist(wx, wy, el.x + pts[i][0], el.y + pts[i][1], el.x + pts[i + 1][0], el.y + pts[i + 1][1]);
        if (d <= 8 / viewport.zoom) return el;
      }
      continue;
    }
    if (el.type === "frame") {
      const nearBorder =
        wx >= el.x - 6 &&
        wx <= el.x + el.width + 6 &&
        wy >= el.y - 24 &&
        wy <= el.y + el.height + 6 &&
        !(wx > el.x + 10 && wx < el.x + el.width - 10 && wy > el.y + 10 && wy < el.y + el.height - 10);
      if (nearBorder) return el;
      continue;
    }
    if (wx >= el.x && wx <= el.x + el.width && wy >= el.y && wy <= el.y + el.height) {
      return el;
    }
  }
  return null;
}

function getResizeHandles(el) {
  const b = elementBounds(el);
  return [
    { id: "nw", x: b.x, y: b.y },
    { id: "n", x: b.x + b.w / 2, y: b.y },
    { id: "ne", x: b.x + b.w, y: b.y },
    { id: "e", x: b.x + b.w, y: b.y + b.h / 2 },
    { id: "se", x: b.x + b.w, y: b.y + b.h },
    { id: "s", x: b.x + b.w / 2, y: b.y + b.h },
    { id: "sw", x: b.x, y: b.y + b.h },
    { id: "w", x: b.x, y: b.y + b.h / 2 },
  ];
}

function hitTestResizeHandle(wx, wy) {
  if (selectedIds.size !== 1) return null;
  const el = elementById([...selectedIds][0]);
  if (!el || ["arrow", "line", "freedraw", "text"].includes(el.type)) return null;
  const radius = 8 / viewport.zoom;
  for (const h of getResizeHandles(el)) {
    if (Math.hypot(wx - h.x, wy - h.y) <= radius) return { el, handle: h.id };
  }
  return null;
}

// ---------------------------------------------------------------------------
// History & persistence
// ---------------------------------------------------------------------------

function pushUndo() {
  undoStack.push(JSON.stringify(scene.elements));
  if (undoStack.length > 60) undoStack.shift();
  redoStack = [];
  updateActionButtons();
}

function undo() {
  if (!undoStack.length) return;
  redoStack.push(JSON.stringify(scene.elements));
  scene.elements = JSON.parse(undoStack.pop());
  selectedIds.clear();
  updateActionButtons();
  scheduleSave();
  publishState();
  render();
}

function redo() {
  if (!redoStack.length) return;
  undoStack.push(JSON.stringify(scene.elements));
  scene.elements = JSON.parse(redoStack.pop());
  selectedIds.clear();
  updateActionButtons();
  scheduleSave();
  publishState();
  render();
}

function scheduleSave() {
  if (!activeFile) return;
  setStatus(T.saving, "saving");
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    try {
      lastSelfSaveAt = Date.now();
      await omg.call("excalidraw_save_raw", { file: activeFile, scene });
      const count = activeElements().length;
      setStatus(`${T.saved} · ${T.elementsCount(count)}`, "ok");
    } catch (err) {
      setStatus(err.message || "Save failed", "error");
    }
  }, 450);
}

// ---------------------------------------------------------------------------
// AI Co-Editing: omg.state & omg.attach & omg.subscribe
// ---------------------------------------------------------------------------

function selectedSummaryPayload() {
  const els = activeElements().filter((e) => selectedIds.has(e.id));
  const selectedElements = els.map((e) => {
    const lbl = boundTextOf(e);
    return {
      id: e.id,
      type: e.type,
      ...(lbl?.text ? { label: lbl.text } : e.type === "text" ? { text: e.text } : e.type === "frame" ? { name: e.name } : {}),
      x: Math.round(e.x),
      y: Math.round(e.y),
      width: Math.round(e.width),
      height: Math.round(e.height),
      ...(e.startBinding?.elementId ? { from: e.startBinding.elementId } : {}),
      ...(e.endBinding?.elementId ? { to: e.endBinding.elementId } : {}),
    };
  });
  return {
    file: activeFile,
    selectedIds: selectedElements.map((e) => e.id),
    selectedElements,
    viewport: {
      x: Math.round(viewport.x),
      y: Math.round(viewport.y),
      zoom: Number(viewport.zoom.toFixed(2)),
    },
    elementCount: activeElements().length,
  };
}

function publishState() {
  if (!activeFile) {
    omg.state("Excalidraw whiteboard open (no board selected)", { file: null, selectedIds: [], selectedElements: [], elementCount: 0 });
    return;
  }
  const payload = selectedSummaryPayload();
  const selDesc = payload.selectedElements.length
    ? `Selected ${payload.selectedElements.length} element(s) on ${activeFile}: ` +
      payload.selectedElements.map((e) => `${e.id}[${e.type}${e.label || e.text || e.name ? `: ${e.label || e.text || e.name}` : ""}]`).join(", ")
    : `Viewing whiteboard ${activeFile} (${payload.elementCount} elements, no selection)`;
  omg.state(selDesc.slice(0, 500), payload);
  btnSendSelection.textContent = payload.selectedIds.length ? `${T.sendSel} (${payload.selectedIds.length})` : T.sendBoard;
}

async function sendSelectionToChat() {
  if (!activeFile) return;
  const payload = selectedSummaryPayload();
  const lines = [`Whiteboard: \`${activeFile}\``];
  if (payload.selectedElements.length > 0) {
    lines.push(`Selected element IDs: ${payload.selectedIds.join(", ")}`);
    for (const el of payload.selectedElements) {
      const desc = el.label || el.text || el.name ? ` "${el.label || el.text || el.name}"` : "";
      const conn = el.from || el.to ? ` (${el.from ?? "?"} -> ${el.to ?? "?"})` : "";
      lines.push(`- ${el.id} [${el.type}]${desc}${conn} @ (${el.x}, ${el.y}, ${el.width}x${el.height})`);
    }
  } else {
    lines.push(`Board has ${payload.elementCount} elements (entire board context).`);
  }
  await omg.attach({
    name: activeFile.split("/").pop() || "whiteboard.excalidraw",
    text: lines.join("\n"),
  });
  showToast(T.sentSelection);
}

async function attachPngSnapshot() {
  if (!activeFile) return;
  // Render a clean snapshot without selection handles
  const prevSel = new Set(selectedIds);
  selectedIds.clear();
  render();
  const dataUrl = canvas.toDataURL("image/png");
  selectedIds = prevSel;
  render();
  const baseName = (activeFile.split("/").pop() || "whiteboard").replace(/\.excalidraw$/i, "");
  await omg.attach({
    name: `${baseName}.png`,
    imageUrl: dataUrl,
    text: `Whiteboard snapshot from \`${activeFile}\``,
  });
  showToast(T.attachedPng);
}

// ---------------------------------------------------------------------------
// Canvas Rendering
// ---------------------------------------------------------------------------

function resizeCanvas() {
  const rect = stageEl.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.max(1, Math.floor(rect.width * dpr));
  canvas.height = Math.max(1, Math.floor(rect.height * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  render();
}

function drawSketchyLine(x1, y1, x2, y2, rand, rough) {
  if (rough <= 0) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    return;
  }
  const len = Math.hypot(x2 - x1, y2 - y1);
  const amp = Math.min(2.4, Math.max(0.5, (len / 130) * rough * 1.3));
  const j = (a) => (rand() - 0.5) * 2 * a;
  ctx.beginPath();
  ctx.moveTo(x1 + j(amp * 0.4), y1 + j(amp * 0.4));
  ctx.quadraticCurveTo((x1 + x2) / 2 + j(amp), (y1 + y2) / 2 + j(amp), x2 + j(amp * 0.4), y2 + j(amp * 0.4));
  ctx.stroke();
}

function drawRoundedRectPath(x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawArrowhead(tipX, tipY, fromX, fromY, headType, strokeWidth) {
  if (!headType) return;
  const angle = Math.atan2(tipY - fromY, tipX - fromX);
  const size = Math.max(10, strokeWidth * 5);
  const spread = Math.PI / 6.5;
  ctx.save();
  ctx.setLineDash([]);
  if (headType === "dot") {
    ctx.beginPath();
    ctx.arc(tipX, tipY, size * 0.35, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const lx = tipX - size * Math.cos(angle - spread);
    const ly = tipY - size * Math.sin(angle - spread);
    const rx = tipX - size * Math.cos(angle + spread);
    const ry = tipY - size * Math.sin(angle + spread);
    ctx.beginPath();
    ctx.moveTo(lx, ly);
    ctx.lineTo(tipX, tipY);
    ctx.lineTo(rx, ry);
    if (headType === "triangle") {
      ctx.closePath();
      ctx.fill();
    }
    ctx.stroke();
  }
  ctx.restore();
}

function drawElement(el) {
  const rand = mulberry32(el.seed || hashSeed(el.id));
  const stroke = adaptStroke(el.strokeColor);
  const fill = el.backgroundColor && el.backgroundColor !== "transparent" ? el.backgroundColor : null;
  const sw = el.strokeWidth || 2;
  const rough = el.roughness ?? 1;

  ctx.save();
  ctx.globalAlpha = (el.opacity ?? 100) / 100;
  ctx.strokeStyle = stroke;
  ctx.fillStyle = fill || stroke;
  ctx.lineWidth = sw;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (el.strokeStyle === "dashed") ctx.setLineDash([Math.max(6, sw * 4), Math.max(4, sw * 3)]);
  else if (el.strokeStyle === "dotted") ctx.setLineDash([Math.max(1.5, sw), Math.max(4, sw * 2.5)]);
  else ctx.setLineDash([]);

  if (el.type === "frame") {
    ctx.fillStyle = fill || (isDarkMode() ? "rgba(255,255,255,0.025)" : "rgba(0,0,0,0.02)");
    drawRoundedRectPath(el.x, el.y, el.width, el.height, 10);
    ctx.fill();
    ctx.setLineDash([6, 4]);
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = `600 13px ${getComputedStyle(document.documentElement).getPropertyValue("--font-sans") || "sans-serif"}`;
    ctx.fillStyle = isDarkMode() ? "#a1a1aa" : "#52525b";
    ctx.textBaseline = "bottom";
    ctx.textAlign = "left";
    ctx.fillText(el.name || "Frame", el.x + 10, el.y - 6);
    ctx.restore();
    return;
  }

  if (el.type === "rectangle") {
    const r = el.roundness ? Math.min(12, el.width * 0.12, el.height * 0.18) : 0;
    if (fill) {
      drawRoundedRectPath(el.x, el.y, el.width, el.height, r);
      ctx.fill();
    }
    if (rough > 0) {
      const pts = [
        [el.x, el.y],
        [el.x + el.width, el.y],
        [el.x + el.width, el.y + el.height],
        [el.x, el.y + el.height],
      ];
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < 4; i++) {
          const [x1, y1] = pts[i];
          const [x2, y2] = pts[(i + 1) % 4];
          drawSketchyLine(x1, y1, x2, y2, rand, rough * (pass === 0 ? 1 : 0.7));
        }
      }
    } else {
      drawRoundedRectPath(el.x, el.y, el.width, el.height, r);
      ctx.stroke();
    }
  } else if (el.type === "diamond") {
    const cx = el.x + el.width / 2;
    const cy = el.y + el.height / 2;
    const pts = [
      [cx, el.y],
      [el.x + el.width, cy],
      [cx, el.y + el.height],
      [el.x, cy],
    ];
    if (fill) {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < 4; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath();
      ctx.fill();
    }
    if (rough > 0) {
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < 4; i++) {
          drawSketchyLine(pts[i][0], pts[i][1], pts[(i + 1) % 4][0], pts[(i + 1) % 4][1], rand, rough * (pass === 0 ? 1 : 0.7));
        }
      }
    } else {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < 4; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath();
      ctx.stroke();
    }
  } else if (el.type === "ellipse") {
    const cx = el.x + el.width / 2;
    const cy = el.y + el.height / 2;
    const rx = Math.max(1, el.width / 2);
    const ry = Math.max(1, el.height / 2);
    if (fill) {
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    if (rough > 0) {
      for (let pass = 0; pass < 2; pass++) {
        ctx.beginPath();
        const steps = 28;
        for (let i = 0; i <= steps; i++) {
          const a = (i / steps) * Math.PI * 2;
          const px = cx + (rx + (rand() - 0.5) * rough * 2.4) * Math.cos(a);
          const py = cy + (ry + (rand() - 0.5) * rough * 2.4) * Math.sin(a);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
    } else {
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (el.type === "arrow" || el.type === "line") {
    const pts = (el.points ?? [[0, 0], [0, 0]]).map(([px, py]) => [el.x + px, el.y + py]);
    for (let i = 0; i < pts.length - 1; i++) {
      drawSketchyLine(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], rand, rough);
    }
    ctx.fillStyle = stroke;
    if (el.startArrowhead && pts.length >= 2) {
      drawArrowhead(pts[0][0], pts[0][1], pts[1][0], pts[1][1], el.startArrowhead, sw);
    }
    if (el.endArrowhead && pts.length >= 2) {
      const last = pts[pts.length - 1];
      const prev = pts[pts.length - 2];
      drawArrowhead(last[0], last[1], prev[0], prev[1], el.endArrowhead, sw);
    }
  } else if (el.type === "freedraw") {
    const pts = (el.points ?? []).map(([px, py]) => [el.x + px, el.y + py]);
    if (pts.length >= 2) {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length - 1; i++) {
        const mx = (pts[i][0] + pts[i + 1][0]) / 2;
        const my = (pts[i][1] + pts[i + 1][1]) / 2;
        ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
      }
      ctx.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
      ctx.stroke();
    }
  } else if (el.type === "text") {
    const fs = el.fontSize || 16;
    const lh = el.lineHeight || 1.25;
    const lines = String(el.text ?? "").split("\n");
    const fontFamily =
      rough > 0
        ? "'Segoe Print', 'Chalkboard SE', -apple-system, BlinkMacSystemFont, sans-serif"
        : getComputedStyle(document.documentElement).getPropertyValue("--font-sans") || "sans-serif";
    ctx.font = `${fs}px ${fontFamily}`;
    ctx.fillStyle = stroke;
    ctx.textAlign = el.textAlign || "left";
    ctx.textBaseline = "top";
    const tx = el.textAlign === "center" ? el.x + el.width / 2 : el.textAlign === "right" ? el.x + el.width : el.x;
    const totalH = lines.length * fs * lh;
    const startY = el.verticalAlign === "middle" ? el.y + (el.height - totalH) / 2 : el.y;
    lines.forEach((line, idx) => {
      ctx.fillText(line, tx, startY + idx * fs * lh);
    });
  }

  ctx.restore();
}

function render() {
  const rect = stageEl.getBoundingClientRect();
  const w = rect.width;
  const h = rect.height;

  const cs = getComputedStyle(document.documentElement);
  const bg = cs.getPropertyValue("--color-stage").trim() || (isDarkMode() ? "#181818" : "#fafafa");
  const dot = cs.getPropertyValue("--color-grid-dot").trim() || (isDarkMode() ? "#333333" : "#dedede");
  const accent = cs.getPropertyValue("--color-accent").trim() || "#2563eb";

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Dot grid
  const step = 20 * viewport.zoom;
  if (step >= 8) {
    ctx.fillStyle = dot;
    const ox = ((viewport.x % step) + step) % step;
    const oy = ((viewport.y % step) + step) % step;
    for (let x = ox; x < w; x += step) {
      for (let y = oy; y < h; y += step) {
        ctx.fillRect(x - 0.75, y - 0.75, 1.5, 1.5);
      }
    }
  }

  ctx.save();
  ctx.translate(viewport.x, viewport.y);
  ctx.scale(viewport.zoom, viewport.zoom);

  const els = activeElements();
  const ordered = [
    ...els.filter((e) => e.type === "frame"),
    ...els.filter((e) => e.type !== "frame" && e.type !== "text"),
    ...els.filter((e) => e.type === "text"),
  ];
  for (const el of ordered) {
    if (editingTextTarget && editingTextTarget.textEl?.id === el.id) continue;
    drawElement(el);
  }

  // Selection outlines & resize handles
  for (const id of selectedIds) {
    const el = elementById(id);
    if (!el) continue;
    const b = elementBounds(el);
    ctx.save();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.5 / viewport.zoom;
    ctx.setLineDash([4 / viewport.zoom, 3 / viewport.zoom]);
    ctx.strokeRect(b.x - 4 / viewport.zoom, b.y - 4 / viewport.zoom, b.w + 8 / viewport.zoom, b.h + 8 / viewport.zoom);
    ctx.setLineDash([]);
    if (selectedIds.size === 1 && !["arrow", "line", "freedraw", "text"].includes(el.type)) {
      const hs = 7 / viewport.zoom;
      for (const hPt of getResizeHandles(el)) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(hPt.x - hs / 2, hPt.y - hs / 2, hs, hs);
        ctx.strokeRect(hPt.x - hs / 2, hPt.y - hs / 2, hs, hs);
      }
    }
    ctx.restore();
  }

  // Marquee box
  if (pointerState?.mode === "marquee") {
    const rx = Math.min(pointerState.startW.x, pointerState.curW.x);
    const ry = Math.min(pointerState.startW.y, pointerState.curW.y);
    const rw = Math.abs(pointerState.curW.x - pointerState.startW.x);
    const rh = Math.abs(pointerState.curW.y - pointerState.startW.y);
    ctx.save();
    ctx.fillStyle = "rgba(37, 99, 235, 0.12)";
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1 / viewport.zoom;
    ctx.fillRect(rx, ry, rw, rh);
    ctx.strokeRect(rx, ry, rw, rh);
    ctx.restore();
  }

  ctx.restore();
  zoomReadout.textContent = `${Math.round(viewport.zoom * 100)}%`;
}

function fitToScreen() {
  const els = activeElements();
  const rect = stageEl.getBoundingClientRect();
  if (!els.length) {
    viewport = { x: 40, y: 40, zoom: 1 };
    render();
    publishState();
    return;
  }
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const el of els) {
    const b = elementBounds(el);
    if (b.x < minX) minX = b.x;
    if (b.y < minY) minY = b.y;
    if (b.x + b.w > maxX) maxX = b.x + b.w;
    if (b.y + b.h > maxY) maxY = b.y + b.h;
  }
  const pad = 48;
  const bw = Math.max(80, maxX - minX);
  const bh = Math.max(80, maxY - minY);
  const zoom = Math.min(1.5, Math.max(0.25, Math.min((rect.width - pad * 2) / bw, (rect.height - pad * 2) / bh)));
  viewport.zoom = zoom;
  viewport.x = (rect.width - bw * zoom) / 2 - minX * zoom;
  viewport.y = (rect.height - bh * zoom) / 2 - minY * zoom;
  render();
  publishState();
}

// ---------------------------------------------------------------------------
// Inline Text Editor
// ---------------------------------------------------------------------------

function openInlineEditor(targetEl) {
  if (!targetEl) return;
  let textEl = null;
  let mode = "text";

  if (targetEl.type === "text") {
    textEl = targetEl;
  } else if (targetEl.type === "frame") {
    mode = "frame";
  } else {
    textEl = boundTextOf(targetEl);
    mode = "label";
  }

  editingTextTarget = { targetEl, textEl, mode };
  const initialValue = mode === "frame" ? targetEl.name || "" : textEl?.text || "";
  const screenPos = worldToScreen(
    mode === "frame" ? targetEl.x + 8 : targetEl.x,
    mode === "frame" ? targetEl.y - 28 : targetEl.y + Math.max(0, (targetEl.height - 32) / 2),
  );
  inlineEditor.value = initialValue;
  inlineEditor.style.left = `${Math.max(8, screenPos.x)}px`;
  inlineEditor.style.top = `${Math.max(8, screenPos.y)}px`;
  inlineEditor.style.width = `${Math.max(120, targetEl.width * viewport.zoom)}px`;
  inlineEditor.style.height = `${Math.max(36, Math.min(120, (initialValue.split("\n").length + 0.6) * 24))}px`;
  inlineEditor.hidden = false;
  inlineEditor.focus();
  inlineEditor.select();
  render();
}

function commitInlineEditor() {
  if (!editingTextTarget) return;
  const { targetEl, textEl, mode } = editingTextTarget;
  const nextText = inlineEditor.value.trim();
  inlineEditor.hidden = true;
  editingTextTarget = null;

  pushUndo();
  if (mode === "frame") {
    targetEl.name = nextText || "Frame";
    targetEl.version = (targetEl.version || 0) + 1;
  } else if (mode === "text" && textEl) {
    if (!nextText) {
      scene.elements = scene.elements.filter((e) => e.id !== textEl.id);
      selectedIds.delete(textEl.id);
    } else {
      textEl.text = nextText;
      textEl.originalText = nextText;
      const lines = nextText.split("\n");
      const fs = textEl.fontSize || 16;
      ctx.font = `${fs}px sans-serif`;
      textEl.width = Math.ceil(Math.max(24, ...lines.map((l) => ctx.measureText(l).width + 10)));
      textEl.height = Math.ceil(lines.length * fs * (textEl.lineHeight || 1.25));
      textEl.version = (textEl.version || 0) + 1;
    }
  } else if (mode === "label") {
    if (!nextText && textEl) {
      scene.elements = scene.elements.filter((e) => e.id !== textEl.id);
      targetEl.boundElements = (targetEl.boundElements ?? []).filter((b) => b.id !== textEl.id);
    } else if (nextText) {
      let lbl = textEl;
      if (!lbl) {
        lbl = {
          id: `${targetEl.id}_label`,
          type: "text",
          x: targetEl.x,
          y: targetEl.y,
          width: 80,
          height: 24,
          angle: 0,
          strokeColor: targetEl.strokeColor || "#1e1e1e",
          backgroundColor: "transparent",
          fillStyle: "solid",
          strokeWidth: 1,
          strokeStyle: "solid",
          roughness: 0,
          opacity: 100,
          groupIds: [...(targetEl.groupIds ?? [])],
          frameId: targetEl.frameId ?? null,
          roundness: null,
          seed: hashSeed(`${targetEl.id}_label`),
          version: 1,
          versionNonce: Date.now(),
          isDeleted: false,
          boundElements: [],
          updated: Date.now(),
          link: null,
          locked: false,
          text: nextText,
          originalText: nextText,
          fontSize: 16,
          fontFamily: 1,
          textAlign: "center",
          verticalAlign: "middle",
          containerId: targetEl.id,
          lineHeight: 1.25,
        };
        scene.elements.push(lbl);
        if (!Array.isArray(targetEl.boundElements)) targetEl.boundElements = [];
        targetEl.boundElements.push({ id: lbl.id, type: "text" });
      } else {
        lbl.text = nextText;
        lbl.originalText = nextText;
        lbl.version = (lbl.version || 0) + 1;
      }
      positionBoundLabel(lbl, targetEl);
    }
  }
  scheduleSave();
  publishState();
  render();
}

inlineEditor.addEventListener("blur", commitInlineEditor);
inlineEditor.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    inlineEditor.hidden = true;
    editingTextTarget = null;
    render();
  } else if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    commitInlineEditor();
  }
});

// ---------------------------------------------------------------------------
// Pointer interactions
// ---------------------------------------------------------------------------

function createNewElement(type, wx, wy) {
  const id = makeId(type.slice(0, 3));
  const base = {
    id,
    type,
    x: Math.round(wx),
    y: Math.round(wy),
    width: 1,
    height: 1,
    angle: 0,
    strokeColor: type === "frame" ? "#868e96" : styleState.strokeColor,
    backgroundColor: type === "frame" || type === "text" || type === "arrow" || type === "line" || type === "freedraw" ? "transparent" : styleState.backgroundColor,
    fillStyle: "solid",
    strokeWidth: styleState.strokeWidth,
    strokeStyle: type === "frame" ? "dashed" : "solid",
    roughness: type === "frame" ? 0 : styleState.roughness,
    opacity: 100,
    groupIds: [],
    frameId: null,
    roundness: type === "rectangle" ? { type: 3 } : null,
    seed: hashSeed(id),
    version: 1,
    versionNonce: Date.now(),
    isDeleted: false,
    boundElements: [],
    updated: Date.now(),
    link: null,
    locked: false,
  };
  if (type === "frame") base.name = "Frame";
  if (type === "arrow" || type === "line") {
    base.points = [[0, 0], [1, 1]];
    base.startBinding = null;
    base.endBinding = null;
    base.startArrowhead = null;
    base.endArrowhead = type === "arrow" ? "arrow" : null;
  }
  if (type === "freedraw") {
    base.points = [[0, 0]];
    base.pressures = [0.5];
    base.simulatePressure = true;
  }
  if (type === "text") {
    base.text = "";
    base.originalText = "";
    base.fontSize = 18;
    base.fontFamily = 1;
    base.textAlign = "left";
    base.verticalAlign = "top";
    base.containerId = null;
    base.lineHeight = 1.25;
    base.width = 120;
    base.height = 28;
  }
  return base;
}

canvas.addEventListener("pointerdown", (e) => {
  if (!activeFile) return;
  if (editingTextTarget) commitInlineEditor();
  const rect = canvas.getBoundingClientRect();
  const sx = e.clientX - rect.left;
  const sy = e.clientY - rect.top;
  const wPt = screenToWorld(sx, sy);

  canvas.setPointerCapture(e.pointerId);

  // Pan on middle button, hand tool, or Space hold
  if (e.button === 1 || activeTool === "hand" || spacePanning) {
    pointerState = { mode: "pan", startS: { x: sx, y: sy }, origVP: { ...viewport } };
    canvas.style.cursor = "grabbing";
    return;
  }

  if (activeTool === "select") {
    const handleHit = hitTestResizeHandle(wPt.x, wPt.y);
    if (handleHit) {
      pushUndo();
      pointerState = {
        mode: "resize",
        el: handleHit.el,
        handle: handleHit.handle,
        startW: wPt,
        orig: { x: handleHit.el.x, y: handleHit.el.y, w: handleHit.el.width, h: handleHit.el.height },
      };
      return;
    }

    const hit = hitTest(wPt.x, wPt.y);
    if (hit) {
      if (e.shiftKey) {
        if (selectedIds.has(hit.id)) selectedIds.delete(hit.id);
        else selectedIds.add(hit.id);
      } else if (!selectedIds.has(hit.id)) {
        selectedIds = new Set([hit.id]);
      }
      syncPropertyBarFromSelection();
      updateActionButtons();
      publishState();

      const origPositions = new Map();
      for (const id of selectedIds) {
        const el = elementById(id);
        if (el) origPositions.set(id, { x: el.x, y: el.y });
      }
      pointerState = { mode: "move", startW: wPt, origPositions, moved: false };
      render();
      return;
    }

    if (!e.shiftKey) selectedIds.clear();
    updateActionButtons();
    publishState();
    pointerState = { mode: "marquee", startW: wPt, curW: wPt };
    render();
    return;
  }

  if (activeTool === "text") {
    pushUndo();
    const textEl = createNewElement("text", wPt.x, wPt.y);
    scene.elements.push(textEl);
    selectedIds = new Set([textEl.id]);
    setTool("select");
    openInlineEditor(textEl);
    return;
  }

  // Drawing shapes, arrows, lines, frames, freedraw
  pushUndo();
  const el = createNewElement(activeTool, wPt.x, wPt.y);
  if (activeTool === "arrow" || activeTool === "line") {
    const startShape = hitTest(wPt.x, wPt.y, { shapesOnly: true });
    if (startShape) {
      el.startBinding = { elementId: startShape.id, focus: 0, gap: 6 };
    }
  }
  scene.elements.push(el);
  selectedIds = new Set([el.id]);
  pointerState = { mode: "draw", el, startW: wPt };
  render();
});

canvas.addEventListener("pointermove", (e) => {
  if (!pointerState) return;
  const rect = canvas.getBoundingClientRect();
  const sx = e.clientX - rect.left;
  const sy = e.clientY - rect.top;
  const wPt = screenToWorld(sx, sy);

  if (pointerState.mode === "pan") {
    viewport.x = pointerState.origVP.x + (sx - pointerState.startS.x);
    viewport.y = pointerState.origVP.y + (sy - pointerState.startS.y);
    render();
    return;
  }

  if (pointerState.mode === "move") {
    const dx = wPt.x - pointerState.startW.x;
    const dy = wPt.y - pointerState.startW.y;
    if (!pointerState.moved && Math.hypot(dx, dy) > 2) {
      pushUndo();
      pointerState.moved = true;
    }
    if (pointerState.moved) {
      for (const [id, orig] of pointerState.origPositions) {
        const el = elementById(id);
        if (!el) continue;
        el.x = Math.round(orig.x + dx);
        el.y = Math.round(orig.y + dy);
        el.version = (el.version || 0) + 1;
      }
      reconnectBoundArrows(selectedIds);
      render();
    }
    return;
  }

  if (pointerState.mode === "resize") {
    const { el, handle, startW, orig } = pointerState;
    const dx = wPt.x - startW.x;
    const dy = wPt.y - startW.y;
    let nx = orig.x, ny = orig.y, nw = orig.w, nh = orig.h;
    if (handle.includes("e")) nw = Math.max(24, orig.w + dx);
    if (handle.includes("s")) nh = Math.max(24, orig.h + dy);
    if (handle.includes("w")) {
      nw = Math.max(24, orig.w - dx);
      nx = orig.x + (orig.w - nw);
    }
    if (handle.includes("n")) {
      nh = Math.max(24, orig.h - dy);
      ny = orig.y + (orig.h - nh);
    }
    el.x = Math.round(nx);
    el.y = Math.round(ny);
    el.width = Math.round(nw);
    el.height = Math.round(nh);
    el.version = (el.version || 0) + 1;
    reconnectBoundArrows(new Set([el.id]));
    render();
    return;
  }

  if (pointerState.mode === "marquee") {
    pointerState.curW = wPt;
    render();
    return;
  }

  if (pointerState.mode === "draw") {
    const { el, startW } = pointerState;
    if (el.type === "freedraw") {
      const px = Math.round(wPt.x - el.x);
      const py = Math.round(wPt.y - el.y);
      const prev = el.points[el.points.length - 1];
      if (!prev || Math.hypot(px - prev[0], py - prev[1]) > 2) {
        el.points.push([px, py]);
        el.pressures.push(0.5);
      }
    } else if (el.type === "arrow" || el.type === "line") {
      el.points = [[0, 0], [Math.round(wPt.x - startW.x), Math.round(wPt.y - startW.y)]];
      el.width = Math.max(1, Math.abs(el.points[1][0]));
      el.height = Math.max(1, Math.abs(el.points[1][1]));
    } else {
      el.x = Math.round(Math.min(startW.x, wPt.x));
      el.y = Math.round(Math.min(startW.y, wPt.y));
      el.width = Math.max(8, Math.round(Math.abs(wPt.x - startW.x)));
      el.height = Math.max(8, Math.round(Math.abs(wPt.y - startW.y)));
    }
    render();
  }
});

canvas.addEventListener("pointerup", (e) => {
  if (!pointerState) return;
  const st = pointerState;
  pointerState = null;
  canvas.style.cursor = activeTool === "hand" ? "grab" : activeTool === "select" ? "default" : "crosshair";

  if (st.mode === "pan") {
    publishState();
    return;
  }

  if (st.mode === "marquee") {
    const rx = Math.min(st.startW.x, st.curW.x);
    const ry = Math.min(st.startW.y, st.curW.y);
    const rw = Math.abs(st.curW.x - st.startW.x);
    const rh = Math.abs(st.curW.y - st.startW.y);
    if (rw > 4 || rh > 4) {
      for (const el of activeElements()) {
        if (el.type === "text" && el.containerId) continue;
        const b = elementBounds(el);
        if (b.x + b.w >= rx && b.x <= rx + rw && b.y + b.h >= ry && b.y <= ry + rh) {
          selectedIds.add(el.id);
        }
      }
    }
    syncPropertyBarFromSelection();
    updateActionButtons();
    publishState();
    render();
    return;
  }

  if (st.mode === "draw") {
    const el = st.el;
    if (el.type === "arrow" || el.type === "line") {
      const rect = canvas.getBoundingClientRect();
      const endW = screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
      const endShape = hitTest(endW.x, endW.y, { shapesOnly: true });
      if (endShape && endShape.id !== el.startBinding?.elementId) {
        el.endBinding = { elementId: endShape.id, focus: 0, gap: 6 };
      }
      if (el.startBinding?.elementId) {
        const s = elementById(el.startBinding.elementId);
        if (s) {
          if (!Array.isArray(s.boundElements)) s.boundElements = [];
          s.boundElements.push({ id: el.id, type: "arrow" });
        }
      }
      if (el.endBinding?.elementId) {
        const t = elementById(el.endBinding.elementId);
        if (t) {
          if (!Array.isArray(t.boundElements)) t.boundElements = [];
          t.boundElements.push({ id: el.id, type: "arrow" });
        }
      }
      if (el.startBinding || el.endBinding) {
        reconnectBoundArrows(new Set([el.startBinding?.elementId, el.endBinding?.elementId].filter(Boolean)));
      }
    } else if (el.type !== "freedraw" && el.width < 16 && el.height < 16) {
      // Single click creates default-sized shape
      el.width = el.type === "frame" ? 360 : el.type === "diamond" ? 140 : 160;
      el.height = el.type === "frame" ? 240 : el.type === "diamond" ? 100 : 76;
    }
    if (activeTool !== "freedraw") setTool("select");
    updateActionButtons();
    scheduleSave();
    publishState();
    render();
    return;
  }

  if ((st.mode === "move" && st.moved) || st.mode === "resize") {
    scheduleSave();
    publishState();
    render();
  }
});

canvas.addEventListener("dblclick", (e) => {
  if (!activeFile) return;
  const rect = canvas.getBoundingClientRect();
  const wPt = screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
  const hit = hitTest(wPt.x, wPt.y);
  if (hit) {
    selectedIds = new Set([hit.id]);
    openInlineEditor(hit);
  }
});

canvas.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) > 0) {
      const factor = e.deltaY < 0 ? 1.08 : 0.92;
      const nextZoom = Math.min(4, Math.max(0.2, viewport.zoom * factor));
      viewport.x = sx - ((sx - viewport.x) / viewport.zoom) * nextZoom;
      viewport.y = sy - ((sy - viewport.y) / viewport.zoom) * nextZoom;
      viewport.zoom = nextZoom;
    } else {
      viewport.x -= e.deltaX;
      viewport.y -= e.deltaY;
    }
    render();
  },
  { passive: false },
);

// ---------------------------------------------------------------------------
// Toolbar, Property Bar & Keyboard Shortcuts
// ---------------------------------------------------------------------------

function setTool(tool) {
  activeTool = tool;
  for (const btn of document.querySelectorAll("#tool-group .wb-tool-btn")) {
    btn.classList.toggle("active", btn.dataset.tool === tool);
  }
  canvas.style.cursor = tool === "hand" ? "grab" : tool === "select" ? "default" : "crosshair";
}

for (const btn of document.querySelectorAll("#tool-group .wb-tool-btn")) {
  btn.addEventListener("click", () => setTool(btn.dataset.tool));
}

function buildSwatches() {
  const strokeWrap = document.getElementById("stroke-swatches");
  const fillWrap = document.getElementById("fill-swatches");
  for (const color of STROKE_COLORS) {
    const b = document.createElement("button");
    b.className = `wb-swatch${color === styleState.strokeColor ? " active" : ""}`;
    b.style.background = color;
    b.dataset.color = color;
    b.title = color;
    b.addEventListener("click", () => applyStyle({ strokeColor: color }));
    strokeWrap.appendChild(b);
  }
  for (const color of FILL_COLORS) {
    const b = document.createElement("button");
    b.className = `wb-swatch${color === "transparent" ? " transparent" : ""}${color === styleState.backgroundColor ? " active" : ""}`;
    if (color !== "transparent") b.style.background = color;
    b.dataset.color = color;
    b.title = color;
    b.addEventListener("click", () => applyStyle({ backgroundColor: color }));
    fillWrap.appendChild(b);
  }
}

function syncPropertyBarFromSelection() {
  if (selectedIds.size === 1) {
    const el = elementById([...selectedIds][0]);
    if (el) {
      styleState.strokeColor = el.strokeColor || styleState.strokeColor;
      styleState.backgroundColor = el.backgroundColor || styleState.backgroundColor;
      styleState.strokeWidth = el.strokeWidth || styleState.strokeWidth;
      styleState.roughness = el.roughness ?? styleState.roughness;
    }
  }
  for (const b of document.querySelectorAll("#stroke-swatches .wb-swatch")) {
    b.classList.toggle("active", b.dataset.color === styleState.strokeColor);
  }
  for (const b of document.querySelectorAll("#fill-swatches .wb-swatch")) {
    b.classList.toggle("active", b.dataset.color === styleState.backgroundColor);
  }
  for (const b of document.querySelectorAll("#width-seg button")) {
    b.classList.toggle("active", Number(b.dataset.width) === styleState.strokeWidth);
  }
  for (const b of document.querySelectorAll("#rough-seg button")) {
    b.classList.toggle("active", Number(b.dataset.rough) === (styleState.roughness > 0 ? 1 : 0));
  }
}

function applyStyle(patch) {
  Object.assign(styleState, patch);
  syncPropertyBarFromSelection();
  if (selectedIds.size > 0) {
    pushUndo();
    for (const id of selectedIds) {
      const el = elementById(id);
      if (!el) continue;
      Object.assign(el, patch);
      el.version = (el.version || 0) + 1;
      if (patch.strokeColor) {
        const lbl = boundTextOf(el);
        if (lbl) lbl.strokeColor = patch.strokeColor;
      }
    }
    scheduleSave();
    render();
  }
}

for (const b of document.querySelectorAll("#width-seg button")) {
  b.addEventListener("click", () => applyStyle({ strokeWidth: Number(b.dataset.width) }));
}
for (const b of document.querySelectorAll("#rough-seg button")) {
  b.addEventListener("click", () => applyStyle({ roughness: Number(b.dataset.rough) }));
}

function deleteSelected() {
  if (!selectedIds.size) return;
  pushUndo();
  const toRemove = new Set(selectedIds);
  for (const el of activeElements()) {
    if (el.type === "text" && el.containerId && toRemove.has(el.containerId)) {
      toRemove.add(el.id);
    }
  }
  scene.elements = scene.elements.filter((el) => !toRemove.has(el.id));
  for (const el of scene.elements) {
    if (Array.isArray(el.boundElements)) el.boundElements = el.boundElements.filter((b) => !toRemove.has(b.id));
    if (el.startBinding?.elementId && toRemove.has(el.startBinding.elementId)) el.startBinding = null;
    if (el.endBinding?.elementId && toRemove.has(el.endBinding.elementId)) el.endBinding = null;
  }
  selectedIds.clear();
  updateActionButtons();
  scheduleSave();
  publishState();
  render();
}

function duplicateSelected() {
  if (!selectedIds.size) return;
  pushUndo();
  const nextSel = new Set();
  for (const id of selectedIds) {
    const el = elementById(id);
    if (!el || (el.type === "text" && el.containerId)) continue;
    const copy = JSON.parse(JSON.stringify(el));
    copy.id = makeId(copy.type.slice(0, 3));
    copy.x += 28;
    copy.y += 28;
    copy.boundElements = [];
    copy.startBinding = null;
    copy.endBinding = null;
    copy.seed = hashSeed(copy.id);
    scene.elements.push(copy);
    nextSel.add(copy.id);
    const lbl = boundTextOf(el);
    if (lbl) {
      const lblCopy = JSON.parse(JSON.stringify(lbl));
      lblCopy.id = `${copy.id}_label`;
      lblCopy.containerId = copy.id;
      lblCopy.x += 28;
      lblCopy.y += 28;
      copy.boundElements.push({ id: lblCopy.id, type: "text" });
      scene.elements.push(lblCopy);
    }
  }
  selectedIds = nextSel;
  updateActionButtons();
  scheduleSave();
  publishState();
  render();
}

function updateActionButtons() {
  btnUndo.disabled = undoStack.length === 0;
  btnRedo.disabled = redoStack.length === 0;
  btnDuplicate.disabled = selectedIds.size === 0;
  btnDelete.disabled = selectedIds.size === 0;
}

btnUndo.addEventListener("click", undo);
btnRedo.addEventListener("click", redo);
btnDuplicate.addEventListener("click", duplicateSelected);
btnDelete.addEventListener("click", deleteSelected);
btnSendSelection.addEventListener("click", sendSelectionToChat);
btnAttachPng.addEventListener("click", attachPngSnapshot);

btnExportSvg.addEventListener("click", async () => {
  if (!activeFile) return;
  try {
    const res = await omg.call("excalidraw_export_svg", {
      file: activeFile,
      style: styleState.roughness > 0 ? "sketchy" : "crisp",
      theme: isDarkMode() ? "dark" : "light",
    });
    showToast(T.exportedSvg(res.data?.out || "SVG"));
  } catch (err) {
    showToast(err.message);
  }
});

btnAutoLayout.addEventListener("click", async () => {
  if (!activeFile) return;
  try {
    await omg.call("excalidraw_save_raw", { file: activeFile, scene });
    await omg.call("excalidraw_layout", {
      file: activeFile,
      mode: "flow-horizontal",
      ...(selectedIds.size > 1 ? { ids: [...selectedIds] } : {}),
    });
    await loadBoard(activeFile, { keepViewport: false });
    showToast(T.layoutDone);
  } catch (err) {
    showToast(err.message);
  }
});

document.getElementById("btn-zoom-in").addEventListener("click", () => {
  viewport.zoom = Math.min(4, viewport.zoom * 1.15);
  render();
});
document.getElementById("btn-zoom-out").addEventListener("click", () => {
  viewport.zoom = Math.max(0.2, viewport.zoom * 0.87);
  render();
});
zoomReadout.addEventListener("click", () => {
  viewport.zoom = 1;
  render();
});
document.getElementById("btn-fit").addEventListener("click", fitToScreen);

window.addEventListener("keydown", (e) => {
  if (editingTextTarget || !newModal.hidden) return;
  if (e.target && ["INPUT", "TEXTAREA"].includes(e.target.tagName)) return;
  const mod = e.metaKey || e.ctrlKey;
  if (e.code === "Space") {
    spacePanning = true;
    canvas.style.cursor = "grab";
    return;
  }
  if (mod && e.key.toLowerCase() === "z") {
    e.preventDefault();
    if (e.shiftKey) redo();
    else undo();
    return;
  }
  if (mod && e.key.toLowerCase() === "y") {
    e.preventDefault();
    redo();
    return;
  }
  if (mod && e.key.toLowerCase() === "d") {
    e.preventDefault();
    duplicateSelected();
    return;
  }
  if (e.key === "Backspace" || e.key === "Delete") {
    deleteSelected();
    return;
  }
  const shortcuts = { v: "select", h: "hand", r: "rectangle", d: "diamond", o: "ellipse", a: "arrow", l: "line", p: "freedraw", t: "text", f: "frame" };
  const mapped = shortcuts[e.key.toLowerCase()];
  if (mapped && !mod) setTool(mapped);
});

window.addEventListener("keyup", (e) => {
  if (e.code === "Space") {
    spacePanning = false;
    canvas.style.cursor = activeTool === "hand" ? "grab" : activeTool === "select" ? "default" : "crosshair";
  }
});

// ---------------------------------------------------------------------------
// New Board Modal & Board Loading
// ---------------------------------------------------------------------------

function buildPresetGrid() {
  presetGrid.innerHTML = "";
  for (const preset of T.presets) {
    const b = document.createElement("button");
    b.className = `wb-preset-btn${preset.id === selectedPreset ? " active" : ""}`;
    b.innerHTML = `<strong>${preset.name}</strong><span>${preset.desc}</span>`;
    b.addEventListener("click", () => {
      selectedPreset = preset.id;
      newBoardPath.value = `design/${preset.id === "blank" ? "board" : preset.id}.excalidraw`;
      for (const node of presetGrid.querySelectorAll(".wb-preset-btn")) node.classList.remove("active");
      b.classList.add("active");
    });
    presetGrid.appendChild(b);
  }
}

function openNewModal(defaultPreset = "game-loop") {
  selectedPreset = defaultPreset;
  newBoardPath.value = `design/${defaultPreset === "blank" ? "board" : defaultPreset}.excalidraw`;
  buildPresetGrid();
  newModal.hidden = false;
}

document.getElementById("btn-new-board").addEventListener("click", () => openNewModal("game-loop"));
document.getElementById("btn-modal-cancel").addEventListener("click", () => {
  newModal.hidden = true;
});
document.getElementById("btn-modal-create").addEventListener("click", async () => {
  const file = (newBoardPath.value || "design/board.excalidraw").trim();
  try {
    const res = await omg.call("excalidraw_create", { file, template: selectedPreset, overwrite: false });
    newModal.hidden = true;
    await refreshBoardList(res.data?.file || file);
  } catch (err) {
    showToast(err.message);
  }
});

document.getElementById("btn-empty-gameloop").addEventListener("click", async () => {
  try {
    const res = await omg.call("excalidraw_create", { file: "design/core-loop.excalidraw", template: "game-loop", overwrite: true });
    await refreshBoardList(res.data?.file || "design/core-loop.excalidraw");
  } catch (err) {
    showToast(err.message);
  }
});

document.getElementById("btn-empty-blank").addEventListener("click", async () => {
  try {
    const res = await omg.call("excalidraw_create", { file: "design/board.excalidraw", template: "blank", overwrite: true });
    await refreshBoardList(res.data?.file || "design/board.excalidraw");
  } catch (err) {
    showToast(err.message);
  }
});

async function refreshBoardList(selectFile = null) {
  setStatus(T.loading, "saving");
  try {
    const res = await omg.call("excalidraw_list", {});
    boards = res.data?.boards ?? [];
    boardSelect.innerHTML = "";
    if (boards.length === 0) {
      const opt = new Option(T.emptyTitle, "");
      boardSelect.appendChild(opt);
      boardSelect.value = "";
      activeFile = null;
      scene = emptyScene();
      emptyOverlay.hidden = false;
      setStatus(T.elementsCount(0), "ok");
      publishState();
      render();
      return;
    }
    emptyOverlay.hidden = true;
    const target = selectFile && boards.some((b) => b.file === selectFile)
      ? selectFile
      : activeFile && boards.some((b) => b.file === activeFile)
        ? activeFile
        : boards[0].file;
    for (const b of boards) {
      boardSelect.appendChild(new Option(`${b.file} (${b.elementCount})`, b.file, b.file === target, b.file === target));
    }
    boardSelect.value = target;
    await loadBoard(target);
  } catch (err) {
    setStatus(err.message || "Error", "error");
  }
}

async function loadBoard(file, { keepViewport = false } = {}) {
  if (!file) return;
  activeFile = file;
  try {
    const res = await omg.call("excalidraw_read", { file, include_raw: true });
    if (res.data?.exists && res.data.scene) {
      scene = res.data.scene;
    } else {
      scene = emptyScene();
    }
    undoStack = [];
    redoStack = [];
    selectedIds.clear();
    updateActionButtons();
    setStatus(`${T.saved} · ${T.elementsCount(activeElements().length)}`, "ok");
    if (!keepViewport) fitToScreen();
    else render();
    publishState();
  } catch (err) {
    setStatus(err.message || "Failed to load", "error");
  }
}

boardSelect.addEventListener("change", () => {
  if (boardSelect.value && boardSelect.value !== activeFile) {
    loadBoard(boardSelect.value);
  }
});

// Live sync whenever the agent runs any excalidraw_* entry
omg.subscribe(["job.finished"], (event) => {
  if (event.type !== "job.finished" || event.data?.status !== "succeeded") return;
  const entry = event.data.entry || "";
  if (!entry.startsWith("excalidraw_")) return;
  // Ignore immediate echo of our own save_raw
  if (entry === "excalidraw_save_raw" && Date.now() - lastSelfSaveAt < 2500) return;
  const affected = (event.data.files || []).find((f) => f.endsWith(".excalidraw"));
  refreshBoardList(affected || activeFile).then(() => {
    if (entry !== "excalidraw_save_raw") showToast(T.reloadedFromAgent);
  });
});

// Boot
buildSwatches();
syncPropertyBarFromSelection();
updateActionButtons();
new ResizeObserver(resizeCanvas).observe(stageEl);
resizeCanvas();
refreshBoardList();
