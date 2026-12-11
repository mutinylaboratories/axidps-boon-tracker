// How a boon is shown (draw.js): where its icon goes and how it looks, the outline drawn over it,
// what the canvas draws for a boon that is up, down, about to run out, or without an icon, and
// the icons' page images (with stand-ins for the canvas and the page).
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const D = require("./draw.js");
const M = require("./model.js");
const C = require("./config.js");

const cfgOf = over => ({...C.normalize({}, id => !!M.find(id), "sans-serif"), ...over});
const UP = {active: true, stacks: 3, remaining_ms: 4000, permanent: false, peak_ms: 10000, uptime_ms: 6000};
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg}: ${a} is not ${b}`);

// A canvas that remembers what was filled and stroked, and in what colour.
function canvas() {
  const ops = [];
  const ctx = {
    ops, font: "", fillStyle: "", strokeStyle: "", lineWidth: 1, lineJoin: "", globalAlpha: 1, textBaseline: "",
    beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, rect() {}, clip() {}, save() {}, restore() {}, arc() {},
    setLineDash() {},
    measureText: t => ({width: 8 * String(t).length}),
    fill() { ops.push(["fill", this.fillStyle, this.globalAlpha]); },
    stroke() { ops.push(["stroke", this.strokeStyle]); },
    fillText(t) { ops.push(["text", t]); },
    strokeText() {},
  };
  return ctx;
}

test("the icon sits in its square as tall as the square, centred across", () => {
  const [x, y, w, h] = D.iconBox(10, 20, 100);
  near(w, 100 * 934 / 1019, "width");
  near(x, 10 + (100 - w) / 2, "left");
  assert.deepEqual([y, h], [20, 100]);
});

test("the outline is the icon's own: peak at the top centre, roof meeting the sides 21% down", () => {
  const [bx, by, bw, bh] = D.iconBox(0, 0, 1000);
  const [peak, right, , , left] = D.shield(0, 0, 1000, 0);
  near(peak[0], bx + bw / 2, "peak across");
  near(peak[1], by + bh * 0.008, "peak");
  near(right[1], by + bh * 0.209, "right shoulder");
  near(left[0], bx + bw * 0.009, "left side");
  for (const [px, py] of D.shield(0, 0, 1000, 0.02)) {
    assert.ok(px >= bx && px <= bx + bw && py >= by && py <= by + bh, "an inset outline stays inside the icon");
  }
});

test("the icon's look: as set when up, see-through and darkened when down", () => {
  const cfg = cfgOf({opacity: 0.8});
  assert.deepEqual(D.iconLook(cfg, UP), {opacity: 0.8, filter: ""});
  for (const down of ["dim", "red"]) {
    const look = D.iconLook({...cfg, down}, M.INACTIVE);
    near(look.opacity, 0.8 * 0.35, `dimmed opacity (${down})`);
    assert.equal(look.filter, "brightness(0.59)", down);
  }
});

test("over an icon the canvas draws the countdown and corners, never the boon's colour", () => {
  const ctx = canvas();
  D.drawBoon(ctx, D.layout(ctx, cfgOf({})), cfgOf({stacks: true, uptime: true}), UP, M, null);
  assert.ok(!ctx.ops.some(([op, col]) => op === "fill" && col === "#e89226"));
  assert.deepEqual(ctx.ops.filter(([op]) => op === "text").map(([, t]) => t), ["4", "6", "3"]);
});

test("a boon about to run out is drawn like any other: no red, no outline, only its countdown differs", () => {
  const cfg = cfgOf({sweep: false, warn: 5});
  const drawn = remaining_ms => {
    const ctx = canvas();
    D.drawBoon(ctx, D.layout(ctx, cfg), cfg, {...UP, remaining_ms}, M, null);
    return ctx.ops;
  };
  const late = drawn(300), early = drawn(30_000);
  assert.deepEqual(late.filter(([op]) => op !== "text"), early.filter(([op]) => op !== "text"));
  assert.ok(!late.some(([op]) => op === "stroke"), "no outline");
  assert.deepEqual(late.filter(([op]) => op === "text").map(([, t]) => t)[0], "1");
});

test("a boon without an icon is its shape in its colour, with the same countdown", () => {
  const ctx = canvas();
  const cfg = cfgOf({});
  D.drawBoon(ctx, D.layout(ctx, cfg), cfg, UP, M, C.color(M.find(1122)));
  assert.deepEqual(ctx.ops[0], ["fill", "#e89226", 1]);
  assert.ok(ctx.ops.some(([op, t]) => op === "text" && t === "4"));
});

test("a boon that is down has nothing drawn over it: no tint, no outline, whatever was stored", () => {
  for (const down of ["dim", "red"]) {
    const ctx = canvas();
    const cfg = cfgOf({down});
    D.drawBoon(ctx, D.layout(ctx, cfg), cfg, M.INACTIVE, M, null);
    assert.deepEqual(ctx.ops, [], `${down}: only the dimmed page image shows`);
  }
});

test("the icons' page images: placed, changed only where they differ, the rest hidden", () => {
  const made = [];
  const failed = [];
  const host = {insertBefore(img, before) { assert.equal(before, "the canvas"); }};
  globalThis.document = {createElement() {
    const img = {style: {}, attrs: {}, on: {}, sets: 0,
      setAttribute(k, v) { this.attrs[k] = v; this.sets++; }, getAttribute(k) { return this.attrs[k]; },
      addEventListener(k, fn) { this.on[k] = fn; }};
    made.push(img);
    return img;
  }};
  try {
    const layer = D.iconLayer(host, "the canvas", src => failed.push(src));
    const a = {src: "/a.svg", x: "1px", y: "2px", w: "30px", h: "33px", opacity: 1, filter: ""};
    const b = {...a, src: "/b.svg", x: "40px", opacity: 0.35, filter: "brightness(0.59)"};
    layer.show([a, b]);
    assert.equal(made.length, 2);
    assert.deepEqual([made[0].attrs.src, made[0].style.left, made[0].style.display], ["/a.svg", "1px", "block"]);
    assert.deepEqual([made[1].style.opacity, made[1].style.filter], ["0.35", "brightness(0.59)"]);
    layer.show([a, b]);
    assert.equal(made[0].sets, 1, "nothing that didn't change is set again");
    layer.show([b]);
    assert.deepEqual([made[0].attrs.src, made[1].style.display], ["/b.svg", "none"]);
    layer.show([b, a]);
    assert.equal(made.length, 2, "the images are reused");
    assert.equal(made[1].style.display, "block");
    made[1].on.error();
    assert.deepEqual(failed, ["/a.svg"]);
  } finally {
    delete globalThis.document;
  }
});
