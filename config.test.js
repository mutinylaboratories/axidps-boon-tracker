// node --test   (from this folder)
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("./config.js");
const M = require("./model.js");

const known = id => !!M.find(id);

test("defaults: the first boons tracked and the look", () => {
  const c = C.normalize(undefined, known);
  assert.deepEqual(c.boons, [1122, 1187, 719, 743]);
  assert.equal(c.size, 128);
  assert.equal(c.textPos, "over");
  assert.equal(c.columns, 4);
  assert.equal(c.rows, 0);
  assert.equal(c.down, "dim");
});

test("what earlier versions stored for their alerts is never read", () => {
  const c = C.normalize({tenths: true, warn: 5, speak: [1122], "alert-fight": false}, known);
  assert.deepEqual(Object.keys(c).sort(), ["boons", "columns", "down", "font", "opacity", "rows", "size", "stacks", "sweep",
    "textPos", "textScale", "uptime"]);
});

test("the boon list keeps known, distinct ids in order", () => {
  assert.deepEqual(C.boonList([740, 99999, 740, "1122", 1.5], known), [740, 1122]);
  assert.deepEqual(C.boonList("719, 743", known), [719, 743]);
  assert.deepEqual(C.boonList([], known), [], "an empty choice stays empty");
});

test("hub values map onto the drawing's options and are clamped", () => {
  const c = C.normalize({columns: 40, rows: -2, size: 9999, "text-position": "Right of the icon",
    opacity: 0}, known, "Lato");
  assert.equal(c.columns, 12);
  assert.equal(c.rows, 0);
  assert.equal(c.size, 384);
  assert.equal(c.textPos, "right");
  assert.equal(c.opacity, 0.1);
  assert.equal(c.font, "Lato");
});

test("each countdown position reads back as the drawing's", () => {
  assert.deepEqual(C.POSITIONS.map(([text]) => C.normalize({"text-position": text}, known).textPos), ["over", "below", "right"]);
  assert.equal(C.normalize({"text-position": "Sideways"}, known).textPos, "over", "unknown: over the icon");
});

test("a boon that is down: dimmed or hidden; a stored Red is dimmed, and the old toggle still counts", () => {
  assert.deepEqual(C.DOWN.map(([text]) => C.normalize({down: text}, known).down), ["dim", "hide"]);
  assert.equal(C.normalize({down: "Red"}, known).down, "dim", "the red look is gone");
  assert.equal(C.normalize({inactive: false, down: "Red"}, known).down, "dim");
  assert.equal(C.normalize({inactive: false}, known).down, "hide", "the toggle off: hidden");
  assert.equal(C.normalize({inactive: true}, known).down, "dim");
  assert.equal(C.normalize({inactive: false, down: "Dimmed"}, known).down, "dim", "the new choice wins");
});

test("sliders snap to their steps and match the drawing's defaults", () => {
  const by = k => C.SLIDERS.find(s => s.key === k);
  assert.deepEqual(C.SLIDERS.map(s => s.key), ["columns", "rows", "size", "text-scale", "opacity"]);
  assert.equal(C.snap(by("size"), 130), 128);
  assert.equal(C.snap(by("size"), 9999), 384);
  assert.equal(C.snap(by("opacity"), 0.333), 0.35);
  assert.equal(C.snap(by("opacity"), 0), 0.1);
  assert.equal(C.snap(by("text-scale"), 1.1), 1);
  assert.equal(C.sliderValue(by("size"), {size: 130}), 128);
  assert.equal(C.sliderValue(by("size"), {size: "x"}), 128, "not a number: the default");
  assert.equal(by("rows").text(0), "as needed");
  assert.equal(by("opacity").text(0.35), "35%");
  // A slider's default is what the drawing uses when nothing is stored.
  const plain = C.normalize({}, known);
  const field = {columns: "columns", rows: "rows", size: "size", "text-scale": "textScale", opacity: "opacity"};
  for (const s of C.SLIDERS) assert.equal(plain[field[s.key]], s.def, s.key);
});

test("a boon's icon: axidps's own SVG when the SDK has buffIcon, else none", () => {
  const stab = M.find(1122);
  assert.equal(C.iconUrl(stab, {buffIcon: id => `/_sdk/icons/buffs/${id === 1122 ? "stability" : "x"}.svg`}),
    "/_sdk/icons/buffs/stability.svg");
  assert.equal(C.iconUrl(stab, {}), "", "axidps 1.1.4 and earlier");
  assert.equal(C.iconUrl(stab, undefined), "");
  assert.equal(C.iconUrl(stab, {buffIcon: () => ""}), "", "a buff axidps has no icon for");
  assert.equal(C.iconUrl(stab, {buffIcon: () => null}), "");
  assert.equal(C.color(stab), "#e89226");
  assert.equal(C.color(M.find(873)), "#e8df9a");
});

test("dragging a boon moves it and keeps hidden boons in their places", () => {
  const all = [1122, 1187, 719, 743];
  assert.deepEqual(C.reorder(all, all, 0, 2), [1187, 719, 1122, 743]);
  assert.deepEqual(C.reorder(all, all, 3, 0), [743, 1122, 1187, 719]);
  assert.deepEqual(C.reorder(all, all, 1, 1), all);
  // Quickness (1187) is down and not shown: Aegis dragged to the front passes it by.
  assert.deepEqual(C.reorder(all, [1122, 719, 743], 2, 0), [743, 1187, 1122, 719]);
  assert.deepEqual(C.reorder(all, all, 0, 9), all, "out of range: unchanged");
});

test("boons fill the grid left to right, then down", () => {
  const cfg = n => C.normalize({columns: 4, rows: n}, known);
  const g = C.grid(cfg(0), 12);
  assert.deepEqual([g.cols, g.rows], [4, 3]);
  assert.deepEqual(g.cells[5], [1, 1]);
  assert.deepEqual(g.cells[11], [3, 2]);
  // Fewer boons than columns: as wide as they need.
  assert.deepEqual([C.grid(cfg(0), 2).cols, C.grid(cfg(0), 2).rows], [2, 1]);
  // Rows set: only what fits is placed.
  const two = C.grid(cfg(2), 12);
  assert.equal(two.cells.length, 8);
  assert.equal(C.capacity(cfg(2)), 8);
  assert.equal(C.capacity(cfg(0)), Infinity);
  // One column is a column.
  assert.deepEqual(C.grid(C.normalize({columns: 1}, known), 3).cells, [[0, 0], [0, 1], [0, 2]]);
});
