// node --test   (from this folder)
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("./model.js");

const ME = 7, OTHER = 9;
const STAB = 1122, QUICK = 1187, AEGIS = 743;
const agents = (me = ME) => ({[me]: {kind: "squad", me: true}, [OTHER]: {kind: "squad", me: false}});
const buff = (t, skill, duration, dst = ME) => ({seq: t, t, type: "buff", src: OTHER, dst, skill, duration});

// A model whose clock is synced so that feed time `t` is local time `t + 1_000_000`: each batch
// arrives the moment its last event was written.
function fed(...batches) {
  const m = M.create();
  for (const events of batches) {
    const newest = Math.max(...events.map(e => e.t));
    m.push({events, agents: agents(), skills: {}, missed: 0}, newest + 1_000_000);
  }
  return m;
}
const at = (m, buffId, t) => m.summary(buffId, t + 1_000_000);

test("nothing is active before the first batch", () => {
  const m = M.create();
  assert.deepEqual(m.summary(STAB, 5), M.INACTIVE);
  assert.equal(m.status().synced, false);
});

test("stability stacks tick together: the longest decides", () => {
  const m = fed([buff(1000, STAB, 5000), buff(2000, STAB, 8000)]);
  assert.deepEqual(at(m, STAB, 4000), {active: true, stacks: 2, remaining_ms: 6000, permanent: false, peak_ms: 6000, uptime_ms: 3000});
  assert.equal(at(m, STAB, 7000).stacks, 1, "the first ran out at 6000");
  assert.equal(at(m, STAB, 10_000).active, false);
});

test("duration stacks wait their turn: the times add up", () => {
  const m = fed([buff(0, QUICK, 4000), buff(0, QUICK, 6000)]);
  const s = at(m, QUICK, 1000);
  assert.equal(s.stacks, 2);
  assert.equal(s.remaining_ms, 9000);
  assert.equal(at(m, QUICK, 5000).stacks, 1, "the first has run, the second ticks");
  // A stack that comes after the queue ran dry starts at once.
  const late = fed([buff(0, QUICK, 1000), buff(5000, QUICK, 2000)]);
  assert.equal(at(late, QUICK, 5500).remaining_ms, 1500);
});

test("buff_end and death take everything", () => {
  const m = fed([buff(0, STAB, 9000), buff(0, QUICK, 9000)],
    [{seq: 3, t: 1000, type: "buff_end", src: OTHER, dst: ME, skill: STAB}]);
  assert.equal(at(m, STAB, 1500).active, false);
  assert.equal(at(m, QUICK, 1500).active, true);
  m.push({events: [{seq: 4, t: 2000, type: "state", src: ME, dst: 0, state: "dead"}], agents: agents()}, 1_002_000);
  assert.equal(at(m, QUICK, 2500).active, false);
});

test("a stack without an end is permanent, whichever way the feed says so", () => {
  for (const d of [null, 4294967295, 4294967294, 0x7fffffff]) {
    const m = fed([buff(0, AEGIS, d)]);
    const s = at(m, AEGIS, 3_600_000);
    assert.equal(s.active && s.permanent, true, String(d));
    assert.equal(s.remaining_ms, 0);
    assert.equal(M.countdownText(s, true), "~");
  }
  const zero = fed([buff(0, AEGIS, 0)]);
  assert.equal(at(zero, AEGIS, 0).active, false, "a zero duration is no stack");
});

test("only your own buffs count", () => {
  const m = fed([buff(0, STAB, 9000, OTHER)]);
  assert.equal(at(m, STAB, 100).active, false);
});

test("a new you starts with nothing; an id that is now someone else is not you", () => {
  const m = fed([buff(0, STAB, 60_000)]);
  m.push({events: [buff(1000, QUICK, 9000, 50)], agents: {50: {kind: "squad", me: true}}}, 1_001_000);
  assert.equal(at(m, STAB, 1500).active, false, "the old character's stability is gone");
  assert.equal(at(m, QUICK, 1500).active, true, "the new character's own buffs count at once");
  assert.equal(m.status().me, 50);

  const reused = fed([buff(0, STAB, 60_000)]);
  reused.push({events: [buff(1000, STAB, 9000, ME)], agents: {[ME]: {kind: "npc", name: "Moa"}}}, 1_001_000);
  assert.equal(at(reused, STAB, 1500).active, false);
  assert.equal(reused.status().me, null);
});

test("the game keeps 25 stacks of stability at most", () => {
  const events = [];
  for (let i = 0; i < 30; i++) events.push(buff(i, STAB, 10_000 + i));
  const s = at(fed(events), STAB, 100);
  assert.equal(s.stacks, 25);
  assert.equal(s.remaining_ms, 10_029 + 29 - 100);
});

test("the clock follows the fastest delivery and ignores late batches", () => {
  const m = M.create();
  m.push({events: [buff(1000, STAB, 5000)], agents: agents()}, 501_000);          // 0 ms late
  m.push({events: [buff(1200, STAB, 5000)], agents: agents()}, 501_700);          // 500 ms late
  assert.equal(m.status().offset, 500_000);
  assert.equal(m.summary(STAB, 502_000).remaining_ms, 4200);
});

test("a feed clock that starts again forgets the old stacks", () => {
  const m = fed([buff(500_000, STAB, 60_000)]);
  m.push({events: [buff(100, QUICK, 5000)], agents: agents()}, 2_000_000);
  assert.equal(m.status().restarts, 1);
  assert.equal(m.summary(STAB, 2_000_000).active, false);
  assert.equal(m.summary(QUICK, 2_000_100).remaining_ms, 4900);
});

test("uptime and the sweep's peak start again with each uptime", () => {
  const m = fed([buff(0, STAB, 2000)], [buff(5000, STAB, 4000)]);
  const s = at(m, STAB, 6000);
  assert.equal(s.uptime_ms, 1000);
  assert.equal(s.peak_ms, 3000, "the most time left seen since it came back");
});

test("in a fight: you or your minion hit or were hit in the last 15 s", () => {
  const hit = (t, src, dst) => ({seq: t, t, type: "strike", src, dst, skill: 5, value: 100, result: "normal"});
  const m = fed([buff(0, STAB, 1000)]);
  assert.equal(m.fighting(1_000_500), false, "boons alone are no fight");
  m.push({events: [hit(2000, OTHER, ME)], agents: agents()}, 1_002_000);
  assert.equal(m.fighting(1_002_000), true);
  assert.equal(m.fighting(1_016_999), true);
  assert.equal(m.fighting(1_017_000), false, "15 s after the last hit");
  // A hit between two others is not yours; your minion's is.
  m.push({events: [hit(20_000, OTHER, 50)], agents: {...agents(), 50: {kind: "npc"}}}, 1_020_000);
  assert.equal(m.fighting(1_020_000), false);
  m.push({events: [hit(21_000, 60, OTHER)], agents: {...agents(), 60: {kind: "npc", master: ME}}}, 1_021_000);
  assert.equal(m.fighting(1_021_000), true);
});

test("everything dropped at once is counted, so alerts can tell it from a boon running out", () => {
  const m = fed([buff(0, STAB, 9000)]);
  const before = m.status().forgets;
  m.push({events: [{seq: 9, t: 1000, type: "state", src: ME, dst: 0, state: "dead"}], agents: agents()}, 1_001_000);
  assert.equal(m.status().forgets, before + 1);
});

test("countdown text", () => {
  const s = (remaining_ms, permanent = false) => ({active: true, stacks: 1, remaining_ms, permanent});
  assert.equal(M.countdownText(s(4230), true), "4.2");
  assert.equal(M.countdownText(s(4230), false), "5");
  assert.equal(M.countdownText(s(9990), true), "10.0");
  assert.equal(M.countdownText(s(10_000), true), "10");
  assert.equal(M.countdownText(s(12_100), true), "13");
  assert.equal(M.countdownText(s(40), true), "0.0");
  assert.equal(M.countdownText(s(999_000), true), "999");
  assert.equal(M.countdownText(s(1_000_000), true), "1h");
  assert.equal(M.countdownText(s(3_600_001), true), "2h");
  assert.equal(M.countdownText(s(0, true), true), "~");
});

test("the preview loops", () => {
  assert.equal(M.preview(0).remaining_ms, 8000);
  assert.equal(M.preview(3.5).remaining_ms, 4500);
  assert.equal(M.preview(8.5).active, false);
  assert.equal(M.preview(12.5).remaining_ms, 4500);
});

test("every boon is found by id and by name, once", () => {
  assert.equal(new Set(M.BOONS.map(b => b.id)).size, 12);
  for (const b of M.BOONS) {
    assert.equal(M.find(b.id), b);
    assert.equal(M.findByName(b.name), b);
    assert.equal(b.icon, `icons/${b.name.toLowerCase()}.png`);
    assert.ok(require("node:fs").existsSync(require("node:path").join(__dirname, b.icon)), `${b.icon} is bundled`);
    assert.match(b.source, /^[0-9A-F]{40}\/\d+\.png$/);
    assert.equal(b.voice, `sounds/${b.name.toLowerCase()}.wav`);
    const wav = require("node:fs").readFileSync(require("node:path").join(__dirname, b.voice));
    assert.ok(wav.toString("ascii", 0, 4) === "RIFF" && wav.length <= 512 * 1024, `${b.voice} is a WAV axidps plays`);
  }
});
