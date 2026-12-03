// When to say a boon dropped. Pure: loaded in a page it sets `boonAlert`; under node it is the
// module's export (see alert.test.js).
//
// The game's word is exact: `buff_end` comes once every stack of a boon is gone (run out, or
// stripped or used up, like Stability spent on hits), so a boon that was up and gets one is
// said at once. The model's own estimate of an expiry is not: a refresh written in the last
// half second before it reaches the page in the next batch, after the estimate has already
// ended the boon. So a boon the estimate ends, with no buff_end, is held for HOLD_MS (a batch and
// a margin); a refresh in that time cancels it, and the game's buff_end or the time running out
// says it.
(function (root) {
  "use strict";

  const HOLD_MS = 750;

  function create() {
    let was = new Map();  // boon id -> whether it was up at the last look
    let held = new Map(); // boon id -> when the model's estimate ended it (local ms)
    let forgets = null;
    return {
      // One look at the tracked boons: `boons` [{id, name, active}] (hidden ones too), `cfg` the
      // normalized settings, `forgets` the model's count of times it dropped everything (death,
      // a map change: then nothing "dropped"), `fighting` whether you are in a fight, `ended`
      // the boon ids whose buff_end came since the last look (model.push's `ended`), `now` the
      // local time in ms. The names of the boons that dropped and should be said, or null.
      check({boons, cfg, forgets: f, fighting, ended = [], now = 0}) {
        const all = forgets !== f;
        forgets = f;
        const dropped = [];
        const next = new Map();
        for (const b of boons) {
          next.set(b.id, b.active);
          if (all) continue;
          const up = was.get(b.id) === true;
          if (b.active) {
            // Up (or back: refreshed in time, or a new stack right after a buff_end).
            held.delete(b.id);
          } else if (ended.includes(b.id)) {
            if (up || held.has(b.id)) dropped.push(b);
            held.delete(b.id);
          } else if (up) {
            held.set(b.id, now);
          } else if (held.has(b.id) && now - held.get(b.id) >= HOLD_MS) {
            dropped.push(b);
            held.delete(b.id);
          }
        }
        if (all) held = new Map();
        for (const id of [...held.keys()]) if (!next.has(id)) held.delete(id);
        was = next;
        const say = dropped.filter(b => cfg.speak.includes(b.id)).map(b => b.name);
        if (!say.length || (cfg.alertFight && !fighting)) return null;
        return say;
      },
    };
  }

  const api = {create, HOLD_MS};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.boonAlert = api;
})(typeof window !== "undefined" ? window : globalThis);
