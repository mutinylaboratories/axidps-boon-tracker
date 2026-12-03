// When to tell the player a boon dropped: a boon that was up and now isn't (it ran out or was
// stripped), among the boons whose speaker is on. Pure: loaded in a page it sets `boonAlert`;
// under node it is the module's export (see alert.test.js).
(function (root) {
  "use strict";

  function create() {
    let was = new Map(); // boon id -> whether it was up at the last look
    let forgets = null;
    return {
      // One look at the tracked boons: `boons` [{id, name, active}] (hidden ones too), `cfg`
      // the normalized settings, `forgets` the model's count of times it dropped everything
      // (death, a map change: then nothing "dropped"), `fighting` whether you are in a fight.
      // The names of the boons that just dropped and should be said, or null.
      check({boons, cfg, forgets: f, fighting}) {
        const all = forgets !== f;
        forgets = f;
        const dropped = [];
        const next = new Map();
        for (const b of boons) {
          next.set(b.id, b.active);
          if (!all && was.get(b.id) === true && !b.active && cfg.speak.includes(b.id)) dropped.push(b.name);
        }
        was = next;
        if (!dropped.length || (cfg.alertFight && !fighting)) return null;
        return dropped;
      },
    };
  }

  const api = {create};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.boonAlert = api;
})(typeof window !== "undefined" ? window : globalThis);
