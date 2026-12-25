# Excalidraw Whiteboard for OhMyGame

An offline, standard `.excalidraw` interactive game-design whiteboard plugin for [OhMyGame](https://ohmygame.ai) with AI co-editing, live selection sync, auto-layout, and deterministic SVG export.

## Features

- **100% Standard `.excalidraw` Format**: Files saved as standard Excalidraw v2 JSON (`type: "excalidraw"`, `version: 2`, `elements`, `appState`, `files`)—openable in official Excalidraw at any time.
- **Interactive Canvas Whiteboard Panel**:
  - Select & marquee multi-select, move, 8-handle resize, inline double-click text editing
  - Tools: Select (`V`), Hand/Pan (`H` / Space), Rectangle (`R`), Diamond (`D`), Ellipse (`O`), Arrow (`A` with drag-to-bind), Line (`L`), Freehand (`P`), Text (`T`), Frame (`F`)
  - Stroke & fill palettes, stroke widths, Sketchy vs. Crisp style toggle, Undo/Redo (`Cmd/Ctrl+Z`), Duplicate (`Cmd/Ctrl+D`), Delete, Zoom & Fit-to-Screen
  - Game-design board presets: Blank, Game Loop, Level Layout, UI Wireframe, State Machine
- **AI Co-Editing**:
  - Publishes live selection and viewport context via `omg.state(...)` so agents know what you selected via `omg panels`
  - One-click **Send selection to chat** and **Attach PNG snapshot** via `omg.attach(...)`
  - Auto-reloads the canvas whenever an agent edits a board (`omg.subscribe(["job.finished"])`)
- **Zero External Dependencies**: Pure Node.js built-ins and offline HTML5 Canvas—no CDN links, no npm runtime dependencies.

## Commands

| Command | Risk | Description |
| --- | --- | --- |
| `omg excalidraw list` | read | List `.excalidraw` boards in the project |
| `omg excalidraw read <file>` | read | Inspect nodes, arrows, frames, text, and IDs |
| `omg excalidraw create <file>` | write | Create a new board from a template or element list |
| `omg excalidraw upsert-elements <file>` | write | Add/update shapes, bound labels, and connected arrows (supports `replace_ids`) |
| `omg excalidraw delete-elements <file>` | write | Delete elements by ID and clean up dangling bindings |
| `omg excalidraw layout <file>` | write | Auto-layout nodes (`flow-horizontal`, `flow-vertical`, `grid`) and reconnect arrows |
| `omg excalidraw export-svg <file>` | write | Render deterministic standalone SVG (`sketchy` or `crisp`, `light`/`dark`/`transparent`) |

## Installation

```bash
omg plugin add ShiYioo/excalidraw --yes
```

Or check locally:

```bash
omg plugin check ./excalidraw
```

## License

MIT
