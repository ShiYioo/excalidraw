// OhMyGame Excalidraw plugin catalog entries.
// Standard .excalidraw v2 JSON boards with AI co-editing, layout, and SVG export.

import path from "node:path";
import {
  createTemplateScene,
  deleteElements,
  layoutScene,
  normalizeScene,
  renderSceneSvg,
  summarizeScene,
  upsertElements,
} from "./lib/scene.mjs";

const SKIP_DIRS = new Set([".git", "node_modules", ".ohmygame", ".auto", "dist", "build"]);
const decoder = new TextDecoder();

function inProject(file, label = "file") {
  const clean = String(file ?? "").replace(/\\/g, "/").replace(/^\.\//, "").trim();
  if (!clean || path.posix.isAbsolute(clean) || /^[A-Za-z]:/.test(clean) || clean.split("/").includes("..")) {
    throw new Error(`${label} must be a relative path inside the project (got "${file}").`);
  }
  return clean;
}

function ensureBoardPath(file) {
  const clean = inProject(file, "file");
  return clean.endsWith(".excalidraw") ? clean : `${clean}.excalidraw`;
}

async function readSceneFile(host, file) {
  const bytes = await host.read(file);
  const raw = JSON.parse(decoder.decode(bytes));
  return normalizeScene(raw);
}

async function writeSceneFile(host, file, scene) {
  const normalized = normalizeScene(scene);
  await host.write(file, JSON.stringify(normalized, null, 2) + "\n");
  return normalized;
}

async function walkBoards(host, folder, results = [], depth = 0) {
  if (depth > 8) return results;
  let entries;
  try {
    entries = await host.list(folder);
  } catch {
    return results;
  }
  for (const name of entries) {
    const isDir = name.endsWith("/");
    const cleanName = isDir ? name.slice(0, -1) : name;
    if (cleanName.startsWith(".") || SKIP_DIRS.has(cleanName)) continue;
    const rel = folder === "." ? cleanName : `${folder}/${cleanName}`;
    if (isDir) {
      await walkBoards(host, rel, results, depth + 1);
    } else if (cleanName.endsWith(".excalidraw")) {
      results.push(rel);
    }
  }
  return results;
}

const ELEMENT_SPEC_SCHEMA = {
  type: "object",
  properties: {
    id: { type: "string", description: "Optional stable element ID; auto-generated if omitted" },
    type: {
      type: "string",
      enum: ["rectangle", "ellipse", "diamond", "text", "arrow", "line", "frame", "freedraw"],
      description: "Excalidraw element type",
    },
    x: { type: "number", description: "X coordinate on canvas" },
    y: { type: "number", description: "Y coordinate on canvas" },
    width: { type: "number", description: "Element width" },
    height: { type: "number", description: "Element height" },
    label: { type: "string", description: "Auto-bound centered label text for shapes or arrows" },
    text: { type: "string", description: "Text content for standalone text elements" },
    name: { type: "string", description: "Frame title when type is frame" },
    from: { type: "string", description: "Source node ID for arrow binding" },
    to: { type: "string", description: "Target node ID for arrow binding" },
    strokeColor: { type: "string", description: "Stroke hex color (e.g. #1e1e1e)" },
    backgroundColor: { type: "string", description: "Fill hex color or transparent" },
    fillStyle: { type: "string", enum: ["solid", "hachure", "cross-hatch"] },
    strokeWidth: { type: "number", minimum: 1, maximum: 12 },
    strokeStyle: { type: "string", enum: ["solid", "dashed", "dotted"] },
    roughness: { type: "number", minimum: 0, maximum: 3 },
    opacity: { type: "number", minimum: 0, maximum: 100 },
    fontSize: { type: "number", minimum: 8, maximum: 96 },
    fontFamily: { type: "integer", minimum: 1, maximum: 4 },
    startArrowhead: { type: ["string", "null"], enum: [null, "arrow", "triangle", "dot", "bar"] },
    endArrowhead: { type: ["string", "null"], enum: [null, "arrow", "triangle", "dot", "bar"] },
    frameId: { type: ["string", "null"] },
    groupIds: { type: "array", items: { type: "string" } },
    points: {
      type: "array",
      items: { type: "array", items: { type: "number" }, minItems: 2, maxItems: 2 },
    },
  },
};

export default [
  {
    name: "list",
    summary: "List .excalidraw whiteboards in the project with element counts and titles",
    risk: "read",
    scope: "project",
    input: {
      type: "object",
      properties: {
        folder: { type: "string", description: "Project-relative subfolder to scan (default '.')" },
      },
    },
    examples: [{ input: {}, about: "List all .excalidraw boards in the project" }],
    async run(input, host) {
      const root = input.folder ? inProject(input.folder, "folder") : ".";
      const files = (await walkBoards(host, root)).sort();
      const boards = [];
      for (const file of files) {
        try {
          const scene = await readSceneFile(host, file);
          const summary = summarizeScene(scene);
          const titleEl = summary.texts[0];
          boards.push({
            file,
            title: titleEl?.text?.split("\n")[0] || path.posix.basename(file, ".excalidraw"),
            elementCount: summary.elementCount,
            nodeCount: summary.nodeCount,
            arrowCount: summary.arrowCount,
            frameCount: summary.frameCount,
          });
        } catch (err) {
          boards.push({
            file,
            title: path.posix.basename(file, ".excalidraw"),
            elementCount: 0,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
      const text = boards.length
        ? `Found ${boards.length} whiteboard${boards.length === 1 ? "" : "s"}:\n` +
          boards.map((b) => `- ${b.file} (${b.elementCount} elements${b.title ? `, "${b.title}"` : ""})`).join("\n")
        : "No .excalidraw whiteboards found in this project.";
      return { text, data: { boards, count: boards.length } };
    },
  },

  {
    name: "read",
    summary: "Inspect a .excalidraw whiteboard and return structured nodes, arrows, frames, text, and IDs",
    risk: "read",
    scope: "project",
    positional: ["file"],
    input: {
      type: "object",
      required: ["file"],
      properties: {
        file: { type: "string", minLength: 1, description: "Project-relative path to the .excalidraw file" },
        include_raw: { type: "boolean", default: false, description: "Also include raw Excalidraw scene JSON in data" },
      },
    },
    examples: [{ input: { file: "design/core-loop.excalidraw" }, about: "Inspect a game design whiteboard" }],
    async run(input, host) {
      const file = ensureBoardPath(input.file);
      let scene;
      try {
        scene = await readSceneFile(host, file);
      } catch {
        return {
          text: `No whiteboard found at ${file}.`,
          data: { exists: false, file, elementCount: 0, frames: [], nodes: [], arrows: [], texts: [], groups: {} },
        };
      }
      const summary = summarizeScene(scene);
      const lines = [
        `${file}: ${summary.elementCount} elements (${summary.nodeCount} nodes, ${summary.arrowCount} arrows, ${summary.frameCount} frames)`,
      ];
      if (summary.frames.length) {
        lines.push("Frames: " + summary.frames.map((f) => `${f.id}("${f.name}")`).join(", "));
      }
      if (summary.nodes.length) {
        lines.push(
          "Nodes: " +
            summary.nodes.map((n) => `${n.id}[${n.type}${n.label ? `: ${n.label}` : ""}]`).join(", "),
        );
      }
      if (summary.arrows.length) {
        lines.push(
          "Arrows: " +
            summary.arrows
              .map((a) => `${a.id}(${a.from ?? "?"} -> ${a.to ?? "?"}${a.label ? ` "${a.label}"` : ""})`)
              .join(", "),
        );
      }
      return {
        text: lines.join("\n"),
        data: {
          exists: true,
          file,
          ...summary,
          ...(input.include_raw ? { scene } : {}),
        },
      };
    },
  },

  {
    name: "create",
    summary: "Create a new .excalidraw whiteboard from a game-design template or custom elements",
    risk: "write",
    scope: "project",
    positional: ["file"],
    input: {
      type: "object",
      required: ["file"],
      properties: {
        file: { type: "string", minLength: 1, description: "Target project-relative path (e.g. design/core-loop.excalidraw)" },
        template: {
          type: "string",
          enum: ["blank", "game-loop", "level-layout", "ui-wireframe", "state-machine"],
          default: "blank",
          description: "Starter game-design whiteboard preset",
        },
        title: { type: "string", description: "Optional heading placed at the top of the board" },
        elements: {
          type: "array",
          items: ELEMENT_SPEC_SCHEMA,
          description: "Optional custom elements to seed the board with",
        },
        overwrite: { type: "boolean", default: false, description: "Overwrite if the file already exists" },
      },
    },
    examples: [
      { input: { file: "design/core-loop.excalidraw", template: "game-loop" }, about: "Create a core game loop board" },
    ],
    async run(input, host) {
      const file = ensureBoardPath(input.file);
      if (!input.overwrite) {
        const exists = await host.read(file).then(() => true, () => false);
        if (exists) {
          throw new Error(`${file} already exists. Pass overwrite: true to replace it.`);
        }
      }
      let scene = createTemplateScene(input.template ?? "blank", input.title ?? "");
      if (Array.isArray(input.elements) && input.elements.length > 0) {
        scene = upsertElements(scene, input.elements).scene;
      }
      const saved = await writeSceneFile(host, file, scene);
      const summary = summarizeScene(saved);
      return {
        text: `Created ${file} (${input.template ?? "blank"} template, ${summary.elementCount} elements).`,
        data: { file, template: input.template ?? "blank", ...summary },
      };
    },
  },

  {
    name: "upsert_elements",
    summary: "Add or update shapes, bound labels, frames, and connected arrows on a whiteboard",
    risk: "write",
    scope: "project",
    positional: ["file"],
    input: {
      type: "object",
      required: ["file", "elements"],
      properties: {
        file: { type: "string", minLength: 1, description: "Target .excalidraw file path" },
        elements: {
          type: "array",
          minItems: 1,
          items: ELEMENT_SPEC_SCHEMA,
          description: "Elements to create or update (matching by id when supplied)",
        },
        replace_ids: {
          type: "array",
          items: { type: "string" },
          description: "Optional IDs to remove before upserting (ideal for replacing a user's selected region)",
        },
      },
    },
    examples: [
      {
        input: {
          file: "design/core-loop.excalidraw",
          elements: [
            { id: "boss_node", type: "rectangle", x: 760, y: 120, width: 170, height: 80, label: "Boss Fight", backgroundColor: "#ffc9c9" },
            { id: "arr_boss", type: "arrow", from: "combat", to: "boss_node" },
          ],
        },
        about: "Add a Boss Fight node connected from combat",
      },
    ],
    async run(input, host) {
      const file = ensureBoardPath(input.file);
      let scene;
      try {
        scene = await readSceneFile(host, file);
      } catch {
        scene = createTemplateScene("blank");
      }
      const result = upsertElements(scene, input.elements, { replaceIds: input.replace_ids ?? [] });
      await writeSceneFile(host, file, result.scene);
      const summary = summarizeScene(result.scene);
      return {
        text: `Updated ${file}: ${result.createdIds.length} added, ${result.updatedIds.length} updated${result.replacedCount ? `, ${result.replacedCount} replaced` : ""} (${summary.elementCount} total elements).`,
        data: {
          file,
          createdIds: result.createdIds,
          updatedIds: result.updatedIds,
          replacedCount: result.replacedCount,
          ...summary,
        },
      };
    },
  },

  {
    name: "delete_elements",
    summary: "Delete elements by ID from a whiteboard and clean up orphaned labels and arrow bindings",
    risk: "write",
    scope: "project",
    positional: ["file"],
    input: {
      type: "object",
      required: ["file", "ids"],
      properties: {
        file: { type: "string", minLength: 1, description: "Target .excalidraw file path" },
        ids: { type: "array", minItems: 1, items: { type: "string" }, description: "Element IDs to delete" },
        prune: { type: "boolean", default: true, description: "Remove deleted records completely (false marks isDeleted: true)" },
      },
    },
    examples: [
      { input: { file: "design/core-loop.excalidraw", ids: ["boss_node"] }, about: "Remove an element by ID" },
    ],
    async run(input, host) {
      const file = ensureBoardPath(input.file);
      const scene = await readSceneFile(host, file);
      const { scene: next, deletedIds } = deleteElements(scene, input.ids, { prune: input.prune !== false });
      await writeSceneFile(host, file, next);
      const summary = summarizeScene(next);
      return {
        text: `Deleted ${deletedIds.length} element${deletedIds.length === 1 ? "" : "s"} from ${file} (${summary.elementCount} remaining).`,
        data: { file, deletedIds, remainingCount: summary.elementCount },
      };
    },
  },

  {
    name: "layout",
    summary: "Auto-layout whiteboard nodes (flow-horizontal, flow-vertical, or grid) and reconnect arrows",
    risk: "write",
    scope: "project",
    positional: ["file"],
    input: {
      type: "object",
      required: ["file"],
      properties: {
        file: { type: "string", minLength: 1, description: "Target .excalidraw file path" },
        mode: {
          type: "string",
          enum: ["flow-horizontal", "flow-vertical", "grid"],
          default: "flow-horizontal",
          description: "Layout strategy",
        },
        ids: {
          type: "array",
          items: { type: "string" },
          description: "Optional subset of node IDs to arrange (defaults to all shapes)",
        },
        gap_x: { type: "number", minimum: 12, maximum: 400, default: 80 },
        gap_y: { type: "number", minimum: 12, maximum: 400, default: 60 },
        columns: { type: "integer", minimum: 1, maximum: 12, default: 3 },
        origin_x: { type: "number", default: 80 },
        origin_y: { type: "number", default: 80 },
      },
    },
    examples: [
      { input: { file: "design/core-loop.excalidraw", mode: "flow-horizontal" }, about: "Arrange nodes left-to-right" },
    ],
    async run(input, host) {
      const file = ensureBoardPath(input.file);
      const scene = await readSceneFile(host, file);
      const { scene: next, movedIds } = layoutScene(scene, {
        mode: input.mode ?? "flow-horizontal",
        ids: input.ids ?? null,
        gapX: input.gap_x ?? 80,
        gapY: input.gap_y ?? 60,
        columns: input.columns ?? 3,
        originX: input.origin_x ?? 80,
        originY: input.origin_y ?? 80,
      });
      await writeSceneFile(host, file, next);
      return {
        text: `Laid out ${movedIds.length} nodes in ${file} using ${input.mode ?? "flow-horizontal"} mode.`,
        data: { file, mode: input.mode ?? "flow-horizontal", movedIds },
      };
    },
  },

  {
    name: "export_svg",
    summary: "Render a .excalidraw whiteboard deterministically to a standalone SVG file in the project",
    risk: "write",
    scope: "project",
    positional: ["file"],
    input: {
      type: "object",
      required: ["file"],
      properties: {
        file: { type: "string", minLength: 1, description: "Source .excalidraw file path" },
        out: { type: "string", description: "Output .svg path (defaults to replacing .excalidraw with .svg)" },
        style: { type: "string", enum: ["sketchy", "crisp"], default: "sketchy", description: "Hand-drawn sketchy or clean crisp vector style" },
        theme: { type: "string", enum: ["light", "dark", "transparent"], default: "light", description: "Background theme" },
        padding: { type: "number", minimum: 0, maximum: 200, default: 32 },
      },
    },
    examples: [
      { input: { file: "design/core-loop.excalidraw", style: "sketchy", theme: "light" }, about: "Export whiteboard to sketchy SVG" },
    ],
    async run(input, host) {
      const file = ensureBoardPath(input.file);
      const scene = await readSceneFile(host, file);
      const out = input.out ? inProject(input.out, "out") : file.replace(/\.excalidraw$/i, ".svg");
      const svg = renderSceneSvg(scene, {
        style: input.style ?? "sketchy",
        theme: input.theme ?? "light",
        padding: input.padding ?? 32,
      });
      await host.write(out, svg);
      return {
        text: `Exported ${file} to ${out} (${input.style ?? "sketchy"}, ${input.theme ?? "light"}).`,
        data: { file, out, style: input.style ?? "sketchy", theme: input.theme ?? "light", bytes: Buffer.byteLength(svg) },
      };
    },
  },

  {
    name: "save_raw",
    summary: "Persist raw Excalidraw v2 scene JSON from the Whiteboard panel",
    risk: "write",
    scope: "project",
    agents: false,
    input: {
      type: "object",
      required: ["file", "scene"],
      properties: {
        file: { type: "string", minLength: 1 },
        scene: { type: "object" },
      },
    },
    examples: [
      {
        input: {
          file: "design/board.excalidraw",
          scene: { type: "excalidraw", version: 2, elements: [], appState: {}, files: {} },
        },
        about: "Save an Excalidraw scene from the UI panel",
      },
    ],
    async run(input, host) {
      const file = ensureBoardPath(input.file);
      const saved = await writeSceneFile(host, file, input.scene);
      return {
        text: `Saved ${file} (${saved.elements.filter((el) => !el.isDeleted).length} elements).`,
        data: { file, elementCount: saved.elements.filter((el) => !el.isDeleted).length },
      };
    },
  },
];
