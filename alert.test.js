// node --test   (from this folder)
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const A = require("./alert.js");
const C = require("./config.js");
const M = require("./model.js");

const known = id => !!M.find(id);
const STAB = 1122, AEGIS = 743, SWIFT = 719;
const cfg = s => C.normalize(s, known);
const look = (a, boons, opts = {}) =>
  a.check({boons: boons.map(([id, active]) => ({id, name: M.find(id).name, active})), cfg: cfg(opts.s || {}),
    forgets: opts.forgets || 0, fighting: opts.fighting !== false});

test("defaults: Stability speaks, only in a fight", () => {
  const c = cfg({});
  assert.deepEqual([c.speak, c.alertFight], [[STAB], true]);
  assert.deepEqual(C.DEFAULT_SPEAK, [M.STABILITY]);
  const d = cfg({speak: [SWIFT, 99999, SWIFT], "alert-fight": false});
  assert.deepEqual([d.speak, d.alertFight], [[SWIFT], false]);
  assert.deepEqual(cfg({speak: []}).speak, [], "every speaker off stays off");
});

test("a boon that was up and is now down alerts once", () => {
  const a = A.create();
  assert.equal(look(a, [[STAB, false]]), null, "never up: nothing");
  assert.equal(look(a, [[STAB, true]]), null);
  assert.deepEqual(look(a, [[STAB, false]]), ["Stability"]);
  assert.equal(look(a, [[STAB, false]]), null, "still down: no second alert");
});

test("only boons whose speaker is on; nothing with every speaker off", () => {
  const a = A.create();
  look(a, [[STAB, true], [SWIFT, true]]);
  assert.deepEqual(look(a, [[STAB, false], [SWIFT, false]]), ["Stability"], "Swiftness's speaker is off");
  const both = A.create(), s = {speak: [STAB, SWIFT]};
  look(both, [[STAB, true], [SWIFT, true]], {s});
  assert.deepEqual(look(both, [[STAB, false], [SWIFT, false]], {s}), ["Stability", "Swiftness"]);
  const off = A.create();
  look(off, [[STAB, true]], {s: {speak: []}});
  assert.equal(look(off, [[STAB, false]], {s: {speak: []}}), null);
});

test("out of a fight it stays quiet, unless set to alert anywhere", () => {
  const a = A.create();
  look(a, [[STAB, true]], {fighting: false});
  assert.equal(look(a, [[STAB, false]], {fighting: false}), null);
  const anywhere = A.create();
  look(anywhere, [[STAB, true]], {fighting: false, s: {"alert-fight": false}});
  assert.deepEqual(look(anywhere, [[STAB, false]], {fighting: false, s: {"alert-fight": false}}), ["Stability"]);
});

test("everything dropped at once (death, a map change) is no alert", () => {
  const a = A.create(), s = {speak: [STAB, AEGIS]};
  look(a, [[STAB, true], [AEGIS, true]], {s});
  assert.equal(look(a, [[STAB, false], [AEGIS, false]], {forgets: 1, s}), null);
});
