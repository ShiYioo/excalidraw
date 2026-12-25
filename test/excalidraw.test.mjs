import assert from "node:assert/strict";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import entries from "../entries.mjs";
import {
  createTemplateScene,
  deleteElements,
  layoutScene,
  renderSceneSvg,
  summarizeScene,
  upsertElements,
} from "../lib/scene.mjs";

const PLUGIN_ROOT = path.resolve(import.meta.dirname, "..");
const RESERVED_FLAGS = new Set(["json", "yes", "wait", "no-start", "start", "help", "version", "input"]);

function entryByName(name) {
  const found = entries.find((e) => e.name === name);
  assert.ok(found, `Entry "${name}" should exist`);
  return found;
}

function createTestHost(projectDir) {
  const realRoot = fs.realpathSync(projectDir);
  const resolveSafe = (rel) => {
    const full = path.resolve(realRoot, rel);
    if (full !== realRoot && !full.startsWith(realRoot + path.sep)) {
      throw new Error(`Path escapes project: ${rel}`);
    }
    return full;
  };
  return {
    project: realRoot,
    data: path.join(realRoot, ".test-data"),
    signal: new AbortController().signal,
    progress() {},
    async read(file) {
      return await fsp.readFile(resolveSafe(file));
    },
    async write(file, content) {
      const target = resolveSafe(file);
      await fsp.mkdir(path.dirname(target), { recursive: true });
      await fsp.writeFile(target, content);
      return target;
    },
    async list(folder = ".") {
      const target = resolveSafe(folder);
      const items = await fsp.readdir(target, { withFileTypes: true });
      return items.map((d) => (d.isDirectory() ? `${d.name}/` : d.name)).sort();
    },
  };
}

describe("excalidraw manifest and entry contracts", () => {
  it("has valid bilingual manifest, icon, skill, and no reserved CLI flags", () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(PLUGIN_ROOT, "omg-plugin.json"), "utf8"));
    assert.equal(manifest.name, "excalidraw");
    assert.equal(manifest.version, "0.1.0");
    assert.equal(manifest.homepage, "https://github.com/ShiYioo/excalidraw");
    assert.deepEqual(manifest.categories, ["design", "workflow"]);
    assert.ok(manifest.displayName.en && manifest.displayName["zh-CN"]);
    assert.ok(manifest.description.en && manifest.description["zh-CN"]);
    assert.ok(manifest.about.en && manifest.about["zh-CN"]);
    assert.ok(manifest.pages[0].title.en && manifest.pages[0].title["zh-CN"]);

    const svg = fs.readFileSync(path.join(PLUGIN_ROOT, manifest.icon), "utf8");
    assert.ok(svg.includes('viewBox="0 0 64 64"'));
    assert.ok(svg.includes('rx="14"'));
    assert.ok(!svg.includes("currentColor"));
    assert.ok(!svg.includes("var("));

    const html = fs.readFileSync(path.join(PLUGIN_ROOT, "ui/board.html"), "utf8");
    assert.ok(html.includes("/_ohmygame/plugin-ui.css"));
    assert.ok(html.includes("/_ohmygame/ui/1/index.js"));
    assert.ok(!new RegExp(`<${"select"}[\\s>/]`, "i").test(html), "Must not contain native dropdown elements");

    for (const entry of entries) {
      assert.match(entry.name, /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/);
      assert.ok(entry.summary);
      assert.ok(["read", "write", "paid", "public"].includes(entry.risk));
      assert.equal(entry.scope, "project");
      assert.ok(Array.isArray(entry.examples) && entry.examples.length > 0, `${entry.name} needs examples`);
      for (const prop of Object.keys(entry.input?.properties ?? {})) {
        assert.ok(!RESERVED_FLAGS.has(prop), `Entry ${entry.name} uses reserved flag "${prop}"`);
      }
    }
  });
});

describe("excalidraw scene engine & entries CRUD", () => {
  it("builds all 5 game-design templates as standard Excalidraw v2 JSON", () => {
    for (const tpl of ["blank", "game-loop", "level-layout", "ui-wireframe", "state-machine"]) {
      const scene = createTemplateScene(tpl);
      assert.equal(scene.type, "excalidraw");
      assert.equal(scene.version, 2);
      assert.equal(scene.source, "ohmygame-excalidraw");
      assert.ok(Array.isArray(scene.elements));
      assert.ok(scene.appState && typeof scene.appState === "object");
      assert.ok(scene.files && typeof scene.files === "object");
      if (tpl !== "blank") {
        const sum = summarizeScene(scene);
        assert.ok(sum.nodeCount >= 4, `${tpl} should contain starter nodes`);
      }
    }
  });

  it("supports create, list, read, upsert_elements with replace_ids, delete_elements, layout, and save_raw", async () => {
    const tmp = await fsp.mkdtemp(path.join(os.tmpdir(), "omg-excalidraw-"));
    try {
      const host = createTestHost(tmp);

      // Empty project list & missing file read are graceful
      const emptyList = await entryByName("list").run({}, host);
      assert.equal(emptyList.data.count, 0);

      const missingRead = await entryByName("read").run({ file: "design/missing.excalidraw" }, host);
      assert.equal(missingRead.data.exists, false);

      // Create board from template
      const created = await entryByName("create").run(
        { file: "design/loop.excalidraw", template: "game-loop" },
        host,
      );
      assert.equal(created.data.file, "design/loop.excalidraw");
      assert.equal(created.data.nodeCount, 5);
      assert.equal(created.data.arrowCount, 5);

      // List discovers it
      const listed = await entryByName("list").run({}, host);
      assert.equal(listed.data.count, 1);
      assert.equal(listed.data.boards[0].file, "design/loop.excalidraw");
      assert.equal(listed.data.boards[0].title, "Core Game Loop");

      // Read structured summary
      const readRes = await entryByName("read").run({ file: "design/loop.excalidraw" }, host);
      assert.equal(readRes.data.exists, true);
      assert.ok(readRes.data.nodes.some((n) => n.id === "combat" && n.label === "Resolve Combat"));
      assert.ok(readRes.data.arrows.some((a) => a.from === "explore" && a.to === "encounter"));

      // Surgical upsert + replace_ids (simulate replacing user's selected node)
      const upserted = await entryByName("upsert_elements").run(
        {
          file: "design/loop.excalidraw",
          replace_ids: ["upgrade"],
          elements: [
            { id: "craft", type: "rectangle", x: 180, y: 270, width: 180, height: 80, label: "Craft Weapons", backgroundColor: "#e5dbff" },
            { id: "arr_craft_in", type: "arrow", from: "reward", to: "craft" },
            { id: "arr_craft_out", type: "arrow", from: "craft", to: "explore" },
          ],
        },
        host,
      );
      assert.ok(upserted.data.replacedCount >= 2); // upgrade + its bound label
      assert.ok(upserted.data.nodes.some((n) => n.id === "craft" && n.label === "Craft Weapons"));
      assert.ok(!upserted.data.nodes.some((n) => n.id === "upgrade"));

      // Auto-layout horizontal & vertical & grid
      for (const mode of ["flow-horizontal", "flow-vertical", "grid"]) {
        const laid = await entryByName("layout").run({ file: "design/loop.excalidraw", mode }, host);
        assert.equal(laid.data.movedIds.length, 5);
      }
      const afterLayout = await entryByName("read").run({ file: "design/loop.excalidraw", include_raw: true }, host);
      const craftArrow = afterLayout.data.scene.elements.find((e) => e.id === "arr_craft_in");
      assert.equal(craftArrow.startBinding.elementId, "reward");
      assert.equal(craftArrow.endBinding.elementId, "craft");
      assert.equal(craftArrow.points.length, 2);

      // Delete element and verify bound label + dangling binding cleanup
      const deleted = await entryByName("delete_elements").run(
        { file: "design/loop.excalidraw", ids: ["craft"], prune: true },
        host,
      );
      assert.ok(deleted.data.deletedIds.includes("craft"));
      assert.ok(deleted.data.deletedIds.includes("craft_label"));
      const afterDel = await entryByName("read").run({ file: "design/loop.excalidraw", include_raw: true }, host);
      const danglingArrow = afterDel.data.scene.elements.find((e) => e.id === "arr_craft_in");
      assert.equal(danglingArrow.endBinding, null);

      // Soft delete mode
      const softDel = deleteElements(afterDel.data.scene, ["combat"], { prune: false });
      const softCombat = softDel.scene.elements.find((e) => e.id === "combat");
      assert.equal(softCombat.isDeleted, true);

      // save_raw roundtrip
      const saved = await entryByName("save_raw").run({ file: "design/saved.excalidraw", scene: afterDel.data.scene }, host);
      assert.equal(saved.data.file, "design/saved.excalidraw");

      // Path traversal rejected
      await assert.rejects(
        () => entryByName("read").run({ file: "../outside.excalidraw" }, host),
        /relative path inside the project/i,
      );
    } finally {
      await fsp.rm(tmp, { recursive: true, force: true });
    }
  });

  it("renders deterministic standalone SVG in sketchy/crisp and light/dark/transparent modes", async () => {
    const tmp = await fsp.mkdtemp(path.join(os.tmpdir(), "omg-excalidraw-svg-"));
    try {
      const host = createTestHost(tmp);
      await entryByName("create").run({ file: "design/level.excalidraw", template: "level-layout" }, host);
      // Add freedraw and special XML characters in a label
      await entryByName("upsert_elements").run(
        {
          file: "design/level.excalidraw",
          elements: [
            { id: "note_xml", type: "text", x: 100, y: 440, text: "HP < 20 & Shield > 0" },
            { id: "sketch_1", type: "freedraw", x: 100, y: 480, points: [[0, 0], [20, 12], [45, 5], [70, 18]] },
          ],
        },
        host,
      );

      const exp1 = await entryByName("export_svg").run({ file: "design/level.excalidraw", style: "sketchy", theme: "light" }, host);
      const svg1 = await fsp.readFile(path.join(tmp, exp1.data.out), "utf8");
      const exp2 = await entryByName("export_svg").run({ file: "design/level.excalidraw", style: "sketchy", theme: "light" }, host);
      const svg2 = await fsp.readFile(path.join(tmp, exp2.data.out), "utf8");

      // Deterministic output
      assert.equal(svg1, svg2);
      assert.ok(svg1.startsWith("<svg xmlns=\"http://www.w3.org/2000/svg\""));
      assert.ok(svg1.includes("HP &lt; 20 &amp; Shield &gt; 0"));
      assert.ok(svg1.includes('id="zone_safe"'));
      assert.ok(svg1.includes('id="spawn"'));
      assert.ok(svg1.includes('id="boss_gate"'));
      assert.ok(svg1.includes('id="sketch_1"'));

      // Crisp + dark theme
      const expDark = await entryByName("export_svg").run(
        { file: "design/level.excalidraw", out: "design/level-dark.svg", style: "crisp", theme: "dark" },
        host,
      );
      const svgDark = await fsp.readFile(path.join(tmp, expDark.data.out), "utf8");
      assert.ok(svgDark.includes('fill="#18181b"'));
      assert.ok(svgDark.includes("<ellipse"));
      assert.ok(svgDark.includes("<polygon"));

      // Transparent theme omits background rect
      const rawScene = JSON.parse(await fsp.readFile(path.join(tmp, "design/level.excalidraw"), "utf8"));
      const svgTrans = renderSceneSvg(rawScene, { style: "crisp", theme: "transparent" });
      assert.ok(!svgTrans.includes('fill="#ffffff"'));
      assert.ok(!svgTrans.includes('fill="#18181b"'));
    } finally {
      await fsp.rm(tmp, { recursive: true, force: true });
    }
  });

  it("handles topological flow-horizontal layout ordering", () => {
    const base = createTemplateScene("blank");
    const { scene } = upsertElements(base, [
      { id: "c", type: "rectangle", x: 10, y: 10, width: 120, height: 60, label: "End" },
      { id: "a", type: "rectangle", x: 500, y: 300, width: 120, height: 60, label: "Start" },
      { id: "b", type: "rectangle", x: 250, y: 200, width: 120, height: 60, label: "Middle" },
      { id: "e1", type: "arrow", from: "a", to: "b" },
      { id: "e2", type: "arrow", from: "b", to: "c" },
    ]);
    const { scene: laid } = layoutScene(scene, { mode: "flow-horizontal", originX: 50, gapX: 60 });
    const nodeA = laid.elements.find((e) => e.id === "a");
    const nodeB = laid.elements.find((e) => e.id === "b");
    const nodeC = laid.elements.find((e) => e.id === "c");
    assert.ok(nodeA.x < nodeB.x, "Start should be left of Middle");
    assert.ok(nodeB.x < nodeC.x, "Middle should be left of End");
  });
});
