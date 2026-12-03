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
// One look, where a boon given as down came with the game's buff_end (the usual case); the
// timing of buff_end against the model's own estimate is tested with play() below.
const look = (a, boons, opts = {}) =>
  a.check({boons: boons.map(([id, active]) => ({id, name: M.find(id).name, active})), cfg: cfg(opts.s || {}),
    forgets: opts.forgets || 0, fighting: opts.fighting !== false,
    ended: boons.filter(([, active]) => !active).map(([id]) => id), now: 0});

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

// The boons window as it runs: the feed's events delivered in batches every 500 ms, at 300,
// 800, 1300 ms and so on (axidps's batches don't line up with anything), the alert checked every
// 33 ms. A hit written at 1300 ms, the moment a batch goes, syncs the model's clock as a fight's
// steady hits do. `events` are {t, type, skill, duration?}; returns [[ms, names]] per alert.
function play(events, {until, speak = [QUICK]} = {}) {
  const OFFSET = 1_000_000, ME = 7, PHASE = 300;
  const m = M.create(), a = A.create(), out = [];
  const s = {speak, "alert-fight": false};
  const all = events.concat({t: 1300, type: "strike", skill: 5, value: 1}).map(e => ({...e}));
  let ended = [];
  for (let t = 0; t <= until; t += 1) {
    if ((t - PHASE) % 500 === 0) {
      const due = all.filter(e => e.t <= t && !e.done);
      due.forEach(e => { e.done = true; });
      if (due.length) {
        const r = m.push({events: due.map((e, i) => ({seq: e.t * 10 + i, src: e.type === "buff_end" ? 0 : 9, dst: ME, ...e})),
          agents: {[ME]: {kind: "squad", me: true}}}, OFFSET + t);
        ended = ended.concat(r.ended);
      }
    }
    if (t % 33 === 0) {
      const local = OFFSET + t;
      const boons = speak.map(id => ({id, name: M.find(id).name, active: m.summary(id, local).active}));
      const said = a.check({boons, cfg: cfg(s), forgets: m.status().forgets, fighting: true, ended, now: local});
      ended = [];
      if (said) out.push([t, said]);
    }
  }
  return {alerts: out, model: m, OFFSET};
}
const QUICK = 1187;

test("a boon refreshed just before it runs out is not said to drop", () => {
  // Quickness at 200 ms for 5 s, refreshed at 4900 ms: the refresh reaches the page in the
  // 5300 ms batch, after the model's own estimate ended it at 5200 ms. The game sends no
  // buff_end, because the boon never went. (The old code said "Quickness down" at 5214 ms.)
  const r = play([{t: 200, type: "buff", skill: QUICK, duration: 5000}, {t: 4900, type: "buff", skill: QUICK, duration: 5000}],
    {until: 7000});
  assert.deepEqual(r.alerts, []);
});

test("a refresh that lands in the last half second before the estimate ends is not said either", () => {
  // Applied at 200 for 4900: the model ends it at 5100; the refresh written at 5050 arrives in
  // the 5300 batch, after the model already ended it.
  const r = play([{t: 200, type: "buff", skill: QUICK, duration: 4900}, {t: 5050, type: "buff", skill: QUICK, duration: 5000}],
    {until: 8000});
  assert.deepEqual(r.alerts, []);
});

test("the game's buff_end says it at once, and only once", () => {
  const r = play([{t: 200, type: "buff", skill: QUICK, duration: 5000}, {t: 5200, type: "buff_end", skill: QUICK}],
    {until: 8000});
  assert.equal(r.alerts.length, 1);
  assert.deepEqual(r.alerts[0][1], ["Quickness"]);
  assert.ok(r.alerts[0][0] >= 5300 && r.alerts[0][0] < 5350, `said with the batch that brought the buff_end (${r.alerts[0][0]})`);
});

test("Stability used up early on hits is said when the game says so, before the estimate", () => {
  const r = play([{t: 200, type: "buff", skill: STAB, duration: 8000}, {t: 2300, type: "buff_end", skill: STAB}],
    {until: 9000, speak: [STAB]});
  assert.equal(r.alerts.length, 1);
  assert.ok(r.alerts[0][0] >= 2300 && r.alerts[0][0] < 2350, `said at ${r.alerts[0][0]}`);
});

test("without a buff_end, the model's estimate is said after holding 750 ms for a refresh", () => {
  const r = play([{t: 200, type: "buff", skill: QUICK, duration: 5000}], {until: 8000});
  assert.equal(r.alerts.length, 1);
  assert.ok(r.alerts[0][0] >= 5200 + 750 && r.alerts[0][0] < 5200 + 750 + 50, `said at ${r.alerts[0][0]}`);
});

test("a buff_end and a new stack in the same batch: it came straight back, so nothing is said", () => {
  const r = play([{t: 200, type: "buff", skill: QUICK, duration: 5000}, {t: 5200, type: "buff_end", skill: QUICK},
    {t: 5250, type: "buff", skill: QUICK, duration: 5000}], {until: 7000});
  assert.deepEqual(r.alerts, []);
});

test("everything dropped at once (death, a map change) is no alert", () => {
  const a = A.create(), s = {speak: [STAB, AEGIS]};
  look(a, [[STAB, true], [AEGIS, true]], {s});
  assert.equal(look(a, [[STAB, false], [AEGIS, false]], {forgets: 1, s}), null);
});
