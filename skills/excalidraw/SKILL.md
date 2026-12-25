---
name: excalidraw
description: Create, inspect, edit, auto-layout, and export standard .excalidraw game-design whiteboards with live canvas selection sync. Use when designing game loops, level layouts, UI wireframes, or state machines collaboratively.
metadata:
  ohmygame-title: Excalidraw Whiteboard
  ohmygame-title-zh-CN: Excalidraw 白板
  ohmygame-description-zh-CN: 创建、读取、协同编辑、自动排版并导出标准 .excalidraw 游戏设计白板，支持画布选区同步。
  ohmygame-categories: design workflow
---

# Excalidraw Whiteboard

Use this plugin to collaborate visually on game design using 100% standard `.excalidraw` JSON files stored directly in the project (typically under `design/`).

## Typical Workflow

1. **Check live user selection first**: When the user says "this box", "the selected region", or "expand these nodes", inspect open panels via `omg panels` to read `file`, `selectedIds`, and `selectedElements` from the Whiteboard panel.
2. **Discover or create a board**:
   - `omg excalidraw list` lists all `.excalidraw` files in the project with element counts.
   - `omg excalidraw create design/core-loop.excalidraw --template game-loop` starts from a structured game-design preset (`blank`, `game-loop`, `level-layout`, `ui-wireframe`, `state-machine`).
3. **Read structured scene data**:
   - `omg excalidraw read design/core-loop.excalidraw` returns clean summaries of frames, nodes (with bound labels and IDs), arrows (`from` -> `to`), standalone text, and bounds—much more compact than raw JSON.
4. **Edit surgically without breaking the rest of the board**:
   - `omg excalidraw upsert-elements` adds or updates shapes (`rectangle`, `ellipse`, `diamond`, `text`, `arrow`, `line`, `frame`) with automatic bound labels (`label`) and edge-to-edge arrow bindings (`from`, `to`).
   - Pass `replace_ids` (for example the user's `selectedIds`) to replace only the selected region while keeping everything else untouched.
   - `omg excalidraw delete-elements` removes elements by ID and cleans up orphaned bound labels and dangling arrow references.
5. **Polish and export**:
   - `omg excalidraw layout <file> --mode flow-horizontal` (or `flow-vertical`, `grid`) arranges nodes cleanly and reconnects arrows edge-to-edge.
   - `omg excalidraw export-svg <file>` renders a deterministic standalone `.svg` file directly inside the project.

## Design Guidelines

- Keep node IDs semantic and readable (e.g. `node_explore`, `node_combat`, `state_idle`) so follow-up edits and arrows (`from: "node_explore", to: "node_combat"`) are unambiguous.
- Use `diamond` for decisions/branches, `rectangle` for systems/states/screens, `ellipse` for start/end or triggers, and `frame` to group rooms, screens, or subsystems.
- Whenever you finish editing a `.excalidraw` file, the user's open Whiteboard panel automatically reloads on `job.finished`.
