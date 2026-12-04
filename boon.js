// The boons window: every boon the settings page picked, big, side by side, with countdowns.
(function () {
  "use strict";

  const M = window.boonModel;
  const D = window.boonDraw;
  const C = window.boonConfig;
  const A = window.boonAlert;
  const model = M.create();
  const alerts = A.create();
  const ended = []; // boon ids whose buff_end came since the alert last looked
  const canvas = document.getElementById("boon");
  const stage = document.getElementById("stage");
  const note = document.getElementById("note");
  const ctx = canvas.getContext("2d");
  const clock = () => (window.performance && performance.now ? performance.now() : Date.now());
  const known = id => !!M.find(id);
  const MAX_SIDE = 1000;

  // The settings page's last word, kept in this window's own store so it starts right.
  let shared = null;
  let edit = false;
  let gotCombat = false;
  let font = "sans-serif";
  let shape = "";
  let lastDrawn = ""; // what the canvas shows now (see frame)

  // Each boon's icon is axidps's own SVG, a page image under the canvas (D.iconLayer): axidps's
  // browser draws nothing from an SVG on a canvas. A boon without one (axidps before 1.1.5, or
  // an icon that didn't load) is drawn as its shape in its colour.
  const failed = new Set();
  const icons = D.iconLayer(stage, canvas, src => {
    if (failed.has(src)) return;
    failed.add(src);
    console.warn(`axidps's icon ${src} did not load; drawing the boon's shape instead`);
    lastDrawn = "";
  });
  const iconOf = def => { const u = C.iconUrl(def, axidps); return u && !failed.has(u) ? u : ""; };

  // A boon dropped: its name, said through axidps ("Stability down"; the volume is axidps's
  // plugin sound volume).
  function raise(names) {
    if (typeof axidps.sound !== "function") return;
    if (!spoken.length) spokenSince = clock();
    for (const name of names) {
      const def = M.findByName(name);
      if (def && !spoken.includes(def.voice)) spoken.push(def.voice);
    }
    if (!voiceTimer) voiceTimer = setTimeout(say, Math.max(0, lastSaid + VOICE_GAP_MS - clock()));
  }

  // axidps plays one sound a second per plugin and a new one cuts off the one playing, so the
  // names go one after another, each when the last has had time to finish (the longest is 1.1 s).
  // One still waiting after a few seconds is old news and is dropped.
  const VOICE_GAP_MS = 1250;
  const VOICE_STALE_MS = 4000;
  let spoken = [];      // voice files waiting their turn
  let spokenSince = 0;  // when the oldest of them was queued
  let lastSaid = -Infinity;
  let voiceTimer = 0;
  function say() {
    voiceTimer = 0;
    if (!spoken.length) return;
    const now = clock();
    if (now - spokenSince > VOICE_STALE_MS) { spoken = []; return; }
    lastSaid = now;
    axidps.sound(spoken.shift());
    if (spoken.length) voiceTimer = setTimeout(say, VOICE_GAP_MS);
  }

  function frame() {
    const cfg = C.normalize(shared, known, font);
    const local = clock();
    // What each boon shows now; while the player arranges windows, a made-up countdown shows
    // how big they will be.
    let shown = [];
    const now = []; // every chosen boon as it really is (for the alert)
    for (const id of cfg.boons) {
      let s = gotCombat ? model.summary(id, local) : M.INACTIVE;
      now.push({id, name: M.find(id).name, active: s.active});
      if (edit && !s.active) s = M.preview(local / 1000);
      // A boon being dragged stays, even if it went down meanwhile.
      if (s.active || cfg.down !== "hide" || edit || (drag && drag.id === id)) shown.push({id, s});
    }
    if (gotCombat) {
      const dropped = alerts.check({boons: now, cfg, forgets: model.status().forgets, fighting: model.fighting(local),
        ended: ended.splice(0), now: local});
      if (dropped) raise(dropped);
    }
    if (!shown.length) {
      if (shape !== "hidden") { shape = "hidden"; stage.style.display = "none"; lastDrawn = ""; }
      geom = null;
      return;
    }
    // While a boon is dragged, the others make room where it would land.
    let held = null;
    if (drag && drag.moved) {
      const from = shown.findIndex(x => x.id === drag.id);
      if (from >= 0) {
        held = shown[from];
        shown = shown.filter((_, i) => i !== from);
        shown.splice(Math.min(drag.to, shown.length), 0, null);
      }
    }
    const lay = D.layout(ctx, cfg);
    const gap = Math.max(4, Math.round(cfg.size * 0.08));
    const g = C.grid(cfg, shown.length);
    const full = [lay.total[0] * g.cols + gap * (g.cols - 1), lay.total[1] * g.rows + gap * (g.rows - 1)];
    // axidps windows are at most 1000 px each way: a grid bigger than that is drawn smaller.
    const scale = Math.min(1, MAX_SIDE / full[0], MAX_SIDE / full[1]);
    const w = Math.min(MAX_SIDE, Math.ceil(full[0] * scale)), h = Math.min(MAX_SIDE, Math.ceil(full[1] * scale));
    const dpr = window.devicePixelRatio || 1;
    const next = `${w}x${h}@${dpr}`;
    if (shape !== next) {
      shape = next;
      stage.style.display = "block";
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      canvas.width = Math.ceil(w * dpr);
      canvas.height = Math.ceil(h * dpr);
    }
    const k = dpr * scale;
    const pitch = [(lay.total[0] + gap) * scale, (lay.total[1] + gap) * scale];
    geom = {cols: g.cols, n: g.cells.length, pitch, ids: shown.map(x => (x ? x.id : held.id))};
    // What this frame would draw, down to the pixel: the same as last frame's (nothing up, or the
    // countdowns showing the same text and the sweep at the same row) skips the drawing. A
    // pulsing warning outline changes every frame, so it is always drawn.
    const looks = x => x && [x.id, x.s.active, x.s.stacks, x.s.permanent, M.countdownText(x.s, cfg.decimals),
      cfg.sweep && x.s.active && !x.s.permanent && x.s.peak_ms > 0
        ? Math.round(lay.size * k * (1 - Math.min(1, x.s.remaining_ms / x.s.peak_ms))) : 0,
      cfg.uptime && x.s.active ? Math.floor(x.s.uptime_ms / 1000) : 0, iconOf(M.find(x.id))];
    const pulsing = shown.concat(held).some(x => x && D.warning(cfg, x.s));
    const key = JSON.stringify([next, cfg, shown.map(looks), looks(held), held && [drag.x, drag.y]]);
    if (!pulsing && key === lastDrawn) return;
    lastDrawn = key;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const box = D.iconBox(lay.icon[0], lay.icon[1], lay.size);
    const items = [];
    // One boon with its top left corner at (ox, oy) in CSS px: its icon placed, the rest drawn.
    const place = (id, s, ox, oy) => {
      const def = M.find(id);
      const src = iconOf(def);
      if (src) {
        const look = D.iconLook(cfg, s);
        items.push({src, x: `${ox + box[0] * scale}px`, y: `${oy + box[1] * scale}px`,
          w: `${box[2] * scale}px`, h: `${box[3] * scale}px`, opacity: look.opacity, filter: look.filter});
      }
      ctx.setTransform(k, 0, 0, k, ox * dpr, oy * dpr);
      D.drawBoon(ctx, lay, cfg, s, local / 1000, M, src ? null : C.color(def));
    };
    g.cells.forEach(([col, row], i) => {
      if (shown[i]) place(shown[i].id, shown[i].s, col * pitch[0], row * pitch[1]);
    });
    if (held) {
      // The dragged boon follows the mouse, kept inside the window, over the others.
      const x = Math.max(0, Math.min(w - lay.total[0] * scale, drag.x - drag.grab[0]));
      const y = Math.max(0, Math.min(h - lay.total[1] * scale, drag.y - drag.grab[1]));
      place(held.id, held.s, x, y);
    }
    icons.show(items);
  }

  // ---- Dragging a boon to another place in the grid ----
  // geom: the last frame's grid (columns, how many cells, the cell pitch in CSS px, and the
  // boon in each cell); drag: the boon being moved.
  let geom = null;
  let drag = null;
  const DRAG_START_PX = 5;

  function cellAt(x, y) {
    if (!geom) return -1;
    const col = Math.max(0, Math.min(geom.cols - 1, Math.floor(x / geom.pitch[0])));
    const row = Math.max(0, Math.floor(y / geom.pitch[1]));
    return Math.min(geom.n - 1, row * geom.cols + col);
  }

  function point(e) {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }

  canvas.addEventListener("mousedown", e => {
    if (e.button !== 0 || edit || !geom) return;
    const [x, y] = point(e);
    const i = cellAt(x, y);
    if (i < 0) return;
    const col = i % geom.cols, row = Math.floor(i / geom.cols);
    drag = {id: geom.ids[i], from: i, to: i, x, y, start: [x, y],
      grab: [x - col * geom.pitch[0], y - row * geom.pitch[1]], moved: false};
    e.preventDefault();
  });
  window.addEventListener("mousemove", e => {
    if (!drag) return;
    [drag.x, drag.y] = point(e);
    if (!drag.moved && Math.hypot(drag.x - drag.start[0], drag.y - drag.start[1]) < DRAG_START_PX) return;
    drag.moved = true;
    canvas.style.cursor = "grabbing";
    // Where the boon's centre is decides the cell it lands in.
    const c = cellAt(drag.x - drag.grab[0] + geom.pitch[0] / 2, drag.y - drag.grab[1] + geom.pitch[1] / 2);
    if (c >= 0) drag.to = c;
  });
  window.addEventListener("mouseup", () => {
    if (!drag) return;
    const d = drag;
    drag = null;
    canvas.style.cursor = "";
    if (!d.moved || d.to === d.from) return;
    const cfg = C.normalize(shared, known, font);
    const shownIds = geom ? geom.ids.slice() : [];
    // geom was drawn with the dragged boon lifted out: put it back where it started first.
    const lifted = shownIds.indexOf(d.id);
    if (lifted >= 0) { shownIds.splice(lifted, 1); shownIds.splice(d.from, 0, d.id); }
    const boons = C.reorder(cfg.boons, shownIds, d.from, d.to);
    take({...(shared || {}), boons});
    // The settings page owns the list: it saves it and sends everything back.
    if (typeof axidps.send === "function") axidps.send(C.CHANNEL, {order: boons});
  });

  function take(v) {
    if (!v || typeof v !== "object") return;
    shared = v;
    // Kept so the next load draws the right boons before the settings page answers.
    axidps.settings.set({shared: v});
  }

  axidps.on("settings", v => { if (shared === null && v && v.shared) shared = v.shared; });
  axidps.on("edit", on => { edit = on === true; });
  axidps.on("look", () => {
    const f = getComputedStyle(document.body).getPropertyValue("--font").trim();
    if (f) font = f;
  });
  axidps.on("channel", m => {
    if (m && m.channel === C.CHANNEL && m.data && m.data.settings) take(m.data.settings);
  });
  axidps.on("combat", batch => {
    gotCombat = true;
    // The game's buff_ends for you, kept for the alert's next look.
    for (const id of model.push(batch, clock()).ended) ended.push(id);
  });
  axidps.ready(() => {
    const ev = axidps.events || [];
    if (!ev.includes("combat")) {
      note.textContent = "Boon Tracker needs a newer axidps (one with the combat feed).";
      note.hidden = false;
      return;
    }
    if (typeof axidps.buffIcon !== "function") {
      note.textContent = "Update axidps to 1.1.5 or later for the boon icons.";
      note.hidden = false;
    }
    // Ask the settings page for the current settings (it also sends them whenever they change).
    if (typeof axidps.send === "function") axidps.send(C.CHANNEL, {ask: true});
    setInterval(frame, 33);
    frame();
  });
})();
