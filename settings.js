// The settings page (Options -> Plugins -> Boon Tracker). The hub draws the declared look
// settings above this frame; this frame adds the boon picker and sends everything to the boons
// window on the plugin's channel.
(function () {
  "use strict";

  const M = window.boonModel;
  const C = window.boonConfig;
  const known = id => !!M.find(id);
  const list = document.getElementById("boons");
  const fit = document.getElementById("fit");
  const measure = document.createElement("canvas").getContext("2d");

  // What the grid can't show as asked: boons past Columns x Rows, or a grid over axidps's
  // 1000 px window limit (the window then draws it smaller).
  function fitText(ids) {
    const cfg = C.normalize(current, known);
    const room = C.capacity(cfg);
    if (ids.length > room) {
      return `Columns × Rows has room for ${room} of your ${ids.length} boons: the last ${ids.length - room} won't show. ` +
        `Add a row or a column, or set Rows to 0.`;
    }
    const g = C.grid(cfg, ids.length);
    const lay = window.boonDraw.layout(measure, cfg);
    const gap = Math.max(4, Math.round(cfg.size * 0.08));
    const w = lay.total[0] * g.cols + gap * (g.cols - 1), h = lay.total[1] * g.rows + gap * (g.rows - 1);
    const scale = Math.min(1, 1000 / w, 1000 / h);
    if (scale < 1) {
      return `${g.cols} × ${g.rows} boons at ${cfg.size} px make ${Math.round(w)} × ${Math.round(h)} px, more than an axidps ` +
        `window's 1000 × 1000, so they are drawn at ${Math.round(cfg.size * scale)} px.`;
    }
    return "";
  }

  let current = {};

  const chosen = () => C.boonList(current.boons, known);

  function broadcast() {
    if (typeof axidps.send === "function") axidps.send(C.CHANNEL, {settings: current});
  }

  // A change made on this page: kept in the page's store, sent to the boons window, shown.
  function commit(patch) {
    current = {...current, ...patch};
    axidps.settings.set({...axidps.settings.get(), ...current});
    broadcast();
    render();
  }

  const save = boons => commit({boons});

  function picture(def) {
    const c = "#" + def.color.toString(16).padStart(6, "0");
    // Only the picture (axidps's SVG with axidps 1.1.5 and later, else the bundled PNG): the
    // boon's colour behind it until it loads, never letters.
    return `<span class="ic" style="background:${c}"><img src="${C.iconSrc(def, axidps)}" data-png="${def.icon}" alt=""></span>`;
  }

  // A speaker, with sound waves when the boon says its name as it drops, crossed out when not.
  const SPEAKER_ON = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6h3l4-3v10l-4-3H2z" fill="currentColor"/>` +
    `<path d="M11.2 5.6a3.4 3.4 0 0 1 0 4.8M13 3.8a6 6 0 0 1 0 8.4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>`;
  const SPEAKER_OFF = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6h3l4-3v10l-4-3H2z" fill="currentColor"/>` +
    `<path d="M11 6l4 4M15 6l-4 4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>`;

  // Every boon keeps its tile in the same place whatever is chosen; a chosen one shows a speaker
  // (say its name when it drops, or not) and its place in the window's order, with arrows to
  // move it earlier or later.
  function render() {
    const ids = chosen();
    const speak = C.normalize(current, known).speak;
    list.innerHTML = M.BOONS.map(def => {
      const at = ids.indexOf(def.id);
      const says = speak.includes(def.id);
      const name = axidps.esc(def.name);
      const spk = at < 0 ? "" : `<i class="spk${says ? " on" : ""}" data-speak data-tip="` +
        (says ? `says &quot;${name} down&quot; when it drops: click to stop` : `click to say &quot;${name} down&quot; when it drops`) +
        `">${says ? SPEAKER_ON : SPEAKER_OFF}</i>`;
      const ord = at < 0 ? "" : `<span class="ord">` +
        `<i data-move="-1"${at === 0 ? ' class="off"' : ' data-tip="earlier in the window"'}>&lsaquo;</i>` +
        `<b>${at + 1}</b>` +
        `<i data-move="1"${at === ids.length - 1 ? ' class="off"' : ' data-tip="later in the window"'}>&rsaquo;</i></span>`;
      return `<div class="b${at >= 0 ? " on" : ""}" data-id="${def.id}">` +
        `<span class="pick" data-tip="${at >= 0 ? "click to stop tracking it" : "click to track it"}">` +
        picture(def) + `<span class="n">${name}</span></span>` + spk + ord + `</div>`;
    }).join("");
    // axidps's SVG that can't load falls back to the bundled PNG; a PNG that can't load leaves the
    // plain colour, not a broken-image mark.
    list.querySelectorAll(".ic img").forEach(img => img.addEventListener("error", function failed() {
      if (img.getAttribute("src") !== img.dataset.png) { img.src = img.dataset.png; return; }
      img.style.visibility = "hidden";
      img.removeEventListener("error", failed);
    }));
    showFit();
    syncSliders();
    drawPictures();
    syncBar();
  }

  // ---- Settings picked from pictures: where the countdown goes, how a boon that is down looks ----
  // A boon as the countdown samples show it: 3 stacks, 6.4 s left of 10.
  const SAMPLE = {active: true, stacks: 3, remaining_ms: 6400, permanent: false, peak_ms: 10000, uptime_ms: 3600};
  const SAMPLE_SIZE = 64;
  // key: the setting stored; options: [stored text, the drawing's name]; field: its name in the
  // normalized settings; state: the sample boon's state.
  const pickers = [
    {box: "pos", key: "text-position", options: C.POSITIONS, field: "textPos", state: SAMPLE},
    {box: "down", key: "down", options: C.DOWN, field: "down", state: M.INACTIVE},
  ].map(p => {
    const box = document.getElementById(p.box);
    const tiles = p.options.map(([text, value]) => {
      const tile = document.createElement("div");
      tile.className = "pos";
      tile.dataset.value = text;
      const pic = document.createElement("div");
      pic.className = "pic";
      const canvas = document.createElement("canvas");
      pic.append(canvas);
      const label = document.createElement("span");
      label.textContent = text;
      tile.append(pic, label);
      box.append(tile);
      return {tile, canvas, value};
    });
    box.addEventListener("click", e => {
      const tile = e.target.closest(".pos");
      if (tile && current[p.key] !== tile.dataset.value) commit({[p.key]: tile.dataset.value});
    });
    return {...p, tiles};
  });
  const sampleIcons = new Map(); // icon file -> Image, drawn once it has loaded

  function sampleIcon(def) {
    const src = C.iconSrc(def, axidps);
    let img = sampleIcons.get(src);
    if (!img) {
      img = new Image();
      img.onload = drawPictures;
      img.onerror = () => { if (img.getAttribute("src") !== def.icon) img.src = def.icon; };
      img.src = src;
      sampleIcons.set(src, img);
    }
    return img.complete && img.naturalWidth > 0 ? img : null;
  }

  // Each sample uses the page's other settings (countdown place, tenths, stacks, sweep, countdown
  // size, warning), at one small size and full opacity, with the first boon chosen (Stability if
  // none). A hidden boon is shown as the empty place it leaves.
  function drawPictures() {
    const font = getComputedStyle(document.body).getPropertyValue("--font").trim() || "sans-serif";
    const base = C.normalize(current, known, font);
    const def = M.find(chosen()[0]) || M.find(M.STABILITY);
    const img = sampleIcon(def);
    const dpr = window.devicePixelRatio || 1;
    for (const p of pickers) {
      for (const t of p.tiles) {
        // A boon that is down has no countdown, so its samples need no room for one.
        const cfg = {...base, ...(p.field === "down" ? {textPos: "over"} : {}), [p.field]: t.value, size: SAMPLE_SIZE, opacity: 1};
        const ctx = t.canvas.getContext("2d");
        const lay = window.boonDraw.layout(ctx, cfg);
        const w = Math.ceil(lay.total[0]), h = Math.ceil(lay.total[1]);
        t.canvas.width = Math.ceil(w * dpr);
        t.canvas.height = Math.ceil(h * dpr);
        t.canvas.style.width = `${w}px`;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        if (p.field === "down" && t.value === "hide") {
          ctx.setLineDash([5, 4]);
          ctx.strokeStyle = "rgba(160,170,185,0.6)";
          ctx.lineWidth = 1.5;
          ctx.strokeRect(lay.icon[0] + 1, lay.icon[1] + 1, SAMPLE_SIZE - 2, SAMPLE_SIZE - 2);
          ctx.setLineDash([]);
        } else if (img) {
          window.boonDraw.drawBoon(ctx, lay, cfg, def.id, p.state, 0, img, M);
        }
        t.tile.classList.toggle("on", t.value === base[p.field]);
      }
    }
  }

  function showFit() {
    const ids = chosen();
    const why = ids.length ? fitText(ids) : "No boons chosen: the window shows nothing.";
    fit.textContent = why;
    fit.hidden = !why;
  }

  // ---- The number settings as sliders ----
  const sliderBox = document.getElementById("sliders");
  const sliders = C.SLIDERS.map(sl => {
    const label = document.createElement("span");
    label.textContent = sl.label;
    const bar = document.createElement("div");
    bar.className = "sl";
    bar.innerHTML = `<div class="rail"></div><div class="fill"></div><div class="knob"></div>`;
    const val = document.createElement("span");
    val.className = "sl-val";
    sliderBox.append(label, bar, val);
    return {sl, bar, val, fill: bar.querySelector(".fill"), knob: bar.querySelector(".knob")};
  });
  let slide = null; // the slider being dragged

  function showSlider(s, v) {
    const pct = (v - s.sl.min) / (s.sl.max - s.sl.min) * 100;
    s.knob.style.left = `${pct}%`;
    s.fill.style.width = `${pct}%`;
    s.val.textContent = s.sl.text(v);
  }

  function syncSliders() {
    for (const s of sliders) if (s !== slide) showSlider(s, C.sliderValue(s.sl, current));
  }

  // The value under the mouse; a change goes to the boons window at once and is saved when the
  // mouse is let go.
  function slideTo(s, clientX) {
    const r = s.bar.getBoundingClientRect();
    const f = r.width > 0 ? (clientX - r.left) / r.width : 0;
    const v = C.snap(s.sl, s.sl.min + f * (s.sl.max - s.sl.min));
    showSlider(s, v);
    if (current[s.sl.key] === v) return;
    current = {...current, [s.sl.key]: v};
    broadcast();
    showFit();
    drawPictures(); // the samples follow the countdown size and the red warning
  }

  for (const s of sliders) {
    s.bar.addEventListener("mousedown", e => {
      if (e.button !== 0) return;
      slide = s;
      s.bar.classList.add("on");
      slideTo(s, e.clientX);
      e.preventDefault();
    });
  }
  window.addEventListener("mousemove", e => { if (slide) slideTo(slide, e.clientX); });
  window.addEventListener("mouseup", () => {
    if (!slide) return;
    slide.bar.classList.remove("on");
    slide = null;
    axidps.settings.set({...axidps.settings.get(), ...current});
  });

  // ---- The boon list's scrollbar: drawn here, kept in step with the list ----
  const track = document.querySelector(".track");
  const thumb = document.querySelector(".thumb");
  let grab = null; // while the thumb is dragged: [mouse y, scrollTop] where it started

  function syncBar() {
    const view = list.clientHeight, all = list.scrollHeight;
    track.hidden = all <= view + 1;
    if (track.hidden) return;
    const room = track.clientHeight;
    const h = Math.max(20, room * view / all);
    thumb.style.height = `${h}px`;
    thumb.style.top = `${(room - h) * list.scrollTop / (all - view)}px`;
  }
  // How far the list scrolls for one pixel of thumb travel.
  const ratio = () => (list.scrollHeight - list.clientHeight) / Math.max(1, track.clientHeight - thumb.offsetHeight);

  list.addEventListener("scroll", syncBar);
  window.addEventListener("resize", syncBar);
  if (typeof ResizeObserver === "function") new ResizeObserver(syncBar).observe(list);
  thumb.addEventListener("mousedown", e => {
    grab = [e.clientY, list.scrollTop];
    thumb.classList.add("on");
    e.preventDefault();
    e.stopPropagation();
  });
  window.addEventListener("mousemove", e => {
    if (grab) list.scrollTop = grab[1] + (e.clientY - grab[0]) * ratio();
  });
  window.addEventListener("mouseup", () => { grab = null; thumb.classList.remove("on"); });
  // A click on the track beside the thumb pages the list that way.
  track.addEventListener("mousedown", e => {
    if (e.target === thumb) return;
    const below = e.clientY > thumb.getBoundingClientRect().top;
    list.scrollTop += (below ? 1 : -1) * list.clientHeight * 0.9;
    e.preventDefault();
  });

  list.addEventListener("click", e => {
    const b = e.target.closest("[data-id]");
    if (!b) return;
    const id = Number(b.dataset.id);
    const ids = chosen();
    if (e.target.closest("[data-speak]")) {
      // The speaker: this boon says its name when it drops, or stops saying it. Turned on, it
      // says it once now, so the player hears it.
      const speak = C.normalize(current, known).speak;
      const on = !speak.includes(id);
      commit({speak: on ? speak.concat(id) : speak.filter(x => x !== id)});
      if (on && typeof axidps.sound === "function") axidps.sound(M.find(id).voice);
      return;
    }
    const mv = e.target.closest("[data-move]");
    if (mv) {
      // An arrow: swap with the neighbour in the order; the tiles themselves stay put.
      const i = ids.indexOf(id), j = i + Number(mv.dataset.move);
      if (i < 0 || j < 0 || j >= ids.length) return;
      [ids[i], ids[j]] = [ids[j], ids[i]];
      save(ids);
      return;
    }
    // Anywhere else on a tile: track it (last in the order) or stop tracking it.
    if (!e.target.closest(".ord")) save(ids.includes(id) ? ids.filter(x => x !== id) : ids.concat(id).slice(0, C.MAX_BOONS));
  });

  // The hub sends the whole object, declared fields at their defaults until changed, whenever
  // the player changes one of them.
  axidps.on("settings", v => {
    current = v && typeof v === "object" ? {...v} : {};
    broadcast();
    render();
  });
  axidps.on("channel", m => {
    if (!m || m.channel !== C.CHANNEL || !m.data) return;
    if (m.data.ask) broadcast();
    // The boons window had a boon dragged to another place: the same boons, in a new order.
    if (Array.isArray(m.data.order)) {
      const next = C.boonList(m.data.order, known);
      const now = chosen();
      if (next.length === now.length && next.every(id => now.includes(id))) save(next);
    }
  });
  axidps.ready(() => render());
})();
