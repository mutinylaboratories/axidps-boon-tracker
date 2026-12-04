// Boon Tracker's buff model, fed by axidps's combat feed. Pure: loaded in a page it sets
// `boonModel`; under node it is the module's export (see model.test.js).
//
// What the combat feed leaves out:
// - `buff` gives a stack's duration but not whether it ticks at once or waits behind others,
//   so duration-stacking boons are laid end to end in the order they arrived.
// - `buff_end` comes only when every stack is gone. A single stack taken away (Stability used
//   up by a hit, one stack stripped) is not in the feed, so the stack count is the most there
//   can be, and a boon stripped down to part of its stacks keeps counting down.
// - Batches come about twice a second, so a boon shows up to about half a second late.
(function (root) {
  "use strict";

  const INTENSITY = "intensity";
  const DURATION = "duration";

  // The twelve standard boons. Their icons are axidps's own (config.js iconUrl). `voice` is the
  // spoken alert ("Stability down"), recorded by dev/make-voices.js.
  const BOONS = [
    {id: 1122, name: "Stability", stacking: INTENSITY, max: 25, color: 0xe89226, voice: "sounds/stability.wav"},
    {id: 740, name: "Might", stacking: INTENSITY, max: 25, color: 0xd9432f, voice: "sounds/might.wav"},
    {id: 725, name: "Fury", stacking: DURATION, max: 9, color: 0xe04a2a, voice: "sounds/fury.wav"},
    {id: 1187, name: "Quickness", stacking: DURATION, max: 5, color: 0xb44bd6, voice: "sounds/quickness.wav"},
    {id: 30328, name: "Alacrity", stacking: DURATION, max: 9, color: 0x7e5bd1, voice: "sounds/alacrity.wav"},
    {id: 717, name: "Protection", stacking: DURATION, max: 5, color: 0x3e8ed8, voice: "sounds/protection.wav"},
    {id: 718, name: "Regeneration", stacking: DURATION, max: 5, color: 0x4cb86a, voice: "sounds/regeneration.wav"},
    {id: 726, name: "Vigor", stacking: DURATION, max: 5, color: 0x68c9a6, voice: "sounds/vigor.wav"},
    {id: 743, name: "Aegis", stacking: DURATION, max: 5, color: 0x5fa8e8, voice: "sounds/aegis.wav"},
    {id: 719, name: "Swiftness", stacking: DURATION, max: 9, color: 0xe0c85a, voice: "sounds/swiftness.wav"},
    {id: 26980, name: "Resistance", stacking: DURATION, max: 5, color: 0xd8a94a, voice: "sounds/resistance.wav"},
    {id: 873, name: "Resolution", stacking: DURATION, max: 5, color: 0xe8df9a, voice: "sounds/resolution.wav"},
  ];
  const STABILITY = 1122;

  // A duration at or above this has no end. The feed turns the DLL's i32::MAX into `null`, but
  // the DLL also sends u32::MAX (and u32::MAX - 1 for a stack waiting behind it).
  const ENDLESS = 0x7fffffff;
  // How far back the clock estimate looks.
  const CLOCK_BUCKET_MS = 1000;
  const CLOCK_BUCKETS = 20;
  // A feed time this far behind the newest one means axidps started its clock again.
  const CLOCK_RESTART_MS = 60000;
  // In a fight: you (or your pet or minion) hit something, or were hit, this recently.
  const FIGHT_MS = 15000;

  const byId = new Map(BOONS.map(b => [b.id, b]));
  const byName = new Map(BOONS.map(b => [b.name, b]));
  const find = id => byId.get(id) || null;
  const findByName = name => byName.get(name) || null;
  const stackingOf = id => (byId.get(id) || {stacking: INTENSITY}).stacking;
  const maxOf = id => (byId.get(id) || {max: 25}).max;

  const INACTIVE = Object.freeze({active: false, stacks: 0, remaining_ms: 0, permanent: false, peak_ms: 0, uptime_ms: 0});

  // When each stack ends, in feed time (Infinity for no end): stacks by intensity all tick at
  // once; stacks by duration tick one after another in the order they came.
  function ends(stacks, stacking) {
    if (stacking !== DURATION) return stacks.map(s => s.duration === null ? Infinity : s.applied + s.duration);
    const sorted = stacks.slice().sort((a, b) => a.applied - b.applied);
    let cursor = -Infinity;
    return sorted.map(s => {
      if (s.duration === null) return Infinity;
      const end = Math.max(cursor, s.applied) + s.duration;
      cursor = end;
      return end;
    });
  }

  // `local` arguments are the page's own steady clock in ms; feed times are axidps's (`t`).
  function create() {
    let me = null;
    const buffs = new Map();   // buff id -> {stacks: [{applied, duration}], since, peak}
    let buckets = [];          // [{bucket, min: local - t}], oldest first
    let offset = null;         // local - t
    let newest = null;
    let lastFight = null;      // feed time of the last hit by or on you
    // forgets: how often everything was dropped at once (death, a new you, a clock restart), so
    // an alert can tell "it all went" from "a boon ran out".
    const stats = {batches: 0, events: 0, missed: 0, restarts: 0, forgets: 0};

    function forget() { buffs.clear(); lastFight = null; stats.forgets++; }

    function sample(local, t) {
      const d = local - t;
      const bucket = Math.floor(local / CLOCK_BUCKET_MS);
      const last = buckets[buckets.length - 1];
      if (last && last.bucket === bucket) last.min = Math.min(last.min, d);
      else buckets.push({bucket, min: d});
      while (buckets.length && buckets[0].bucket + CLOCK_BUCKETS <= bucket) buckets.shift();
      offset = Math.min(...buckets.map(b => b.min));
    }

    const coreNow = local => offset === null ? null : local - offset;

    function activeAt(b, stacking, t) {
      return ends(b.stacks, stacking).some(e => e > t);
    }

    function apply(buff, t, raw) {
      const duration = raw === null || raw === undefined || raw >= ENDLESS ? null : raw;
      if (duration !== null && !(duration > 0)) return;
      const stacking = stackingOf(buff);
      let b = buffs.get(buff);
      if (!b) { b = {stacks: [], since: null, peak: 0}; buffs.set(buff, b); }
      // Forget what had run out by now, and start a new uptime if nothing was left.
      const e = ends(b.stacks, stacking);
      const order = stacking === DURATION ? b.stacks.slice().sort((x, y) => x.applied - y.applied) : b.stacks;
      b.stacks = order.filter((_, i) => e[i] > t);
      if (!b.stacks.length) { b.since = t; b.peak = 0; }
      // The game keeps at most `max` stacks: a new one replaces the one ending first.
      const cap = maxOf(buff);
      if (b.stacks.length >= cap) {
        const left = ends(b.stacks, stacking);
        const sorted = stacking === DURATION ? b.stacks.slice().sort((x, y) => x.applied - y.applied) : b.stacks;
        let first = 0;
        for (let i = 1; i < left.length; i++) if (left[i] < left[first]) first = i;
        b.stacks = sorted.filter((_, i) => i !== first);
      }
      b.stacks.push({applied: t, duration});
    }

    return {
      // A batch from `axidps.on("combat")`, received at `local`. Returns {ended}: the boons the
      // game said ended for you in it (`buff_end`: every stack gone, run out or stripped), in
      // order, for the alert, which trusts these over the model's own estimate of an expiry.
      push(batch, local) {
        const ended = [];
        if (!batch || typeof batch !== "object" || !Array.isArray(batch.events)) return {ended};
        stats.batches++;
        if (typeof batch.missed === "number") stats.missed += batch.missed;
        const agents = batch.agents && typeof batch.agents === "object" ? batch.agents : {};
        // The batch names you (`me`); agent ids are reused, so an id that is now someone else is
        // no longer you, and a new you starts with nothing.
        let next = me;
        for (const [id, a] of Object.entries(agents)) if (a && a.me === true) next = Number(id);
        if (next === me && me !== null) {
          const a = agents[String(me)];
          if (a && a.me !== true) next = null;
        }
        if (next !== me) { forget(); me = next; }
        for (const e of batch.events) {
          if (!e || typeof e.t !== "number") continue;
          if (newest !== null && e.t < newest - CLOCK_RESTART_MS) {
            forget(); buckets = []; offset = null; newest = null; stats.restarts++;
          }
          newest = newest === null ? e.t : Math.max(newest, e.t);
          sample(local, e.t);
          stats.events++;
          if (me === null) continue;
          if (e.type === "strike" || e.type === "condi") {
            const src = agents[String(e.src)];
            if (e.src === me || e.dst === me || (src && src.master === me)) lastFight = e.t;
            continue;
          }
          if (e.type === "buff" && e.dst === me) apply(e.skill, e.t, e.duration);
          else if (e.type === "buff_end" && e.dst === me) { buffs.delete(e.skill); ended.push(e.skill); }
          else if (e.type === "state" && e.src === me && e.state === "dead") forget();
        }
        return {ended};
      },

      // What the overlay shows for `buff` at `local`.
      summary(buff, local) {
        const now = coreNow(local);
        const b = buffs.get(buff);
        if (now === null || !b) return INACTIVE;
        const stacking = stackingOf(buff);
        const alive = ends(b.stacks, stacking).filter(e => e > now);
        if (!alive.length) return INACTIVE;
        const permanent = alive.some(e => e === Infinity);
        const remaining = permanent ? 0 : Math.max(...alive) - now;
        b.peak = Math.max(b.peak, remaining);
        return {
          active: true,
          stacks: Math.min(alive.length, maxOf(buff)),
          remaining_ms: remaining,
          permanent,
          peak_ms: b.peak,
          uptime_ms: b.since === null ? 0 : Math.max(0, now - b.since),
        };
      },

      // Whether you hit something or were hit in the last 15 s, at `local`.
      fighting(local) {
        const now = coreNow(local);
        return now !== null && lastFight !== null && now - lastFight < FIGHT_MS;
      },

      // Whether a combat batch has come yet, who you are, the clock and the counters.
      status() {
        return {me, offset, synced: offset !== null, ...stats};
      },
    };
  }

  // The countdown's text: seconds, with tenths below 10 s if wanted; whole hours from 1000 s;
  // `~` for a boon with no end (drawn as an infinity sign).
  function countdownText(s, decimals) {
    if (s.permanent) return "~";
    const secs = s.remaining_ms / 1000;
    if (secs >= 1000) return Math.ceil(secs / 3600) + "h";
    if (decimals && secs < 10) return (Math.round(secs * 10) / 10).toFixed(1);
    return String(Math.ceil(secs));
  }

  // A made-up boon for placing and styling the overlay: 3 stacks for 8 s, on a 9 s loop.
  function preview(timeS) {
    const t = ((timeS % 9) + 9) % 9;
    const remaining = Math.max(0, (8 - t) * 1000);
    if (remaining === 0) return INACTIVE;
    return {active: true, stacks: 3, remaining_ms: remaining, permanent: false, peak_ms: 8000, uptime_ms: t * 1000};
  }

  const api = {create, countdownText, preview, find, findByName, BOONS, STABILITY, INACTIVE, ENDLESS};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.boonModel = api;
})(typeof window !== "undefined" ? window : globalThis);
