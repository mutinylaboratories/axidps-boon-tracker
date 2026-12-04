// The plugin's settings as both windows read them. The settings page owns them (the hub keeps
// its declared fields, the page adds `boons`); it sends them to the boons window on the
// plugin's channel, and the boons window keeps the last copy in its own store. Loaded in a page
// it sets `boonConfig`; under node it is the module's export.
(function (root) {
  "use strict";

  const CHANNEL = "darkredbeard.boon-tracker";
  // Stability, Quickness, Swiftness, Aegis: the boons tracked until the player picks.
  const DEFAULT_BOONS = [1122, 1187, 719, 743];
  const MAX_BOONS = 12;

  const num = (v, lo, hi, fallback) => (typeof v === "number" && isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback);
  const flag = (v, fallback) => (typeof v === "boolean" ? v : fallback);

  // Which tracked boons say their name when they drop, until the player picks: Stability.
  const DEFAULT_SPEAK = [1122];

  // A list of boon ids as the page stores it (`boons`, `speak`; the dev harness passes
  // "1122,740"), kept to known, distinct ids in order; `fallback` when nothing is stored. Never
  // empty unless it was stored empty on purpose.
  function boonList(v, known, fallback = DEFAULT_BOONS) {
    if (v === undefined || v === null) return fallback.slice();
    const raw = Array.isArray(v) ? v : String(v).split(",");
    const out = [];
    for (const x of raw) {
      const id = Number(x);
      if (Number.isInteger(id) && known(id) && !out.includes(id) && out.length < MAX_BOONS) out.push(id);
    }
    return out;
  }

  // Where the countdown goes: the stored text (the hub's old choice values, kept so a stored
  // choice still counts) and the drawing's name for it. The settings page shows a picture of each.
  const POSITIONS = [["Over the icon", "over"], ["Below the icon", "below"], ["Right of the icon", "right"]];

  // What a boon that is down looks like: dimmed, tinted red with a red outline, or left out of
  // the window. Stored text and the drawing's name, as for POSITIONS.
  const DOWN = [["Dimmed", "dim"], ["Red", "red"], ["Hidden", "hide"]];

  // `down` from a settings object; before it existed, the toggle `inactive` (off: hidden).
  function downOf(s) {
    const d = DOWN.find(x => x[0] === s.down);
    if (d) return d[1];
    return s.inactive === false ? "hide" : "dim";
  }

  // Everything the drawing needs, from a settings object (defaults for anything missing).
  function normalize(s, known, font) {
    s = s && typeof s === "object" ? s : {};
    return {
      boons: boonList(s.boons, known),
      // Boons fill a grid left to right, then down; 0 rows is as many as needed.
      columns: Math.round(num(s.columns, 1, MAX_BOONS, 4)),
      rows: Math.round(num(s.rows, 0, MAX_BOONS, 0)),
      size: Math.round(num(s.size, 24, 384, 128)),
      textPos: (POSITIONS.find(p => p[0] === s["text-position"]) || POSITIONS[0])[1],
      textScale: num(s["text-scale"], 0.25, 3, 1),
      decimals: flag(s.tenths, true),
      stacks: flag(s.stacks, true),
      uptime: flag(s.uptime, false),
      sweep: flag(s.sweep, true),
      warnSeconds: num(s.warn, 0, 30, 2),
      down: downOf(s),
      // The alert: which boons say their name when they drop (the speaker on each tile of the
      // settings page; every speaker off is no alert), and only in a fight or anywhere.
      speak: boonList(s.speak, known, DEFAULT_SPEAK),
      alertFight: flag(s["alert-fight"], true),
      opacity: num(s.opacity, 0.1, 1, 1),
      font: font || "sans-serif",
    };
  }

  // The number settings, drawn as sliders on the settings page (axidps draws a declared number
  // setting only as − / + steppers, so these aren't declared in the manifest; the hub keeps
  // them in the page's store all the same). `text` is how a value reads beside its slider.
  const SLIDERS = [
    {key: "columns", label: "Columns", min: 1, max: 12, step: 1, def: 4, text: v => String(v)},
    {key: "rows", label: "Rows", min: 0, max: 12, step: 1, def: 0, text: v => (v === 0 ? "as needed" : String(v))},
    {key: "size", label: "Icon size", min: 24, max: 384, step: 8, def: 128, text: v => `${v} px`},
    {key: "text-scale", label: "Countdown size", min: 0.5, max: 3, step: 0.25, def: 1, text: v => `${v}×`},
    {key: "warn", label: "Turn red below", min: 0, max: 30, step: 0.5, def: 2, text: v => (v === 0 ? "never" : `${v} s`)},
    {key: "opacity", label: "Opacity", min: 0.1, max: 1, step: 0.05, def: 1, text: v => `${Math.round(v * 100)}%`},
  ];

  // `v` on the slider's step grid from its min, within its range (as axidps snaps a number).
  function snap(sl, v) {
    const x = Math.min(sl.max, Math.max(sl.min, v));
    let k = Math.round((x - sl.min) / sl.step);
    if (sl.min + k * sl.step > sl.max + 1e-9) k -= 1;
    return Number((sl.min + k * sl.step).toFixed(10));
  }

  // A slider's value in a settings object: the stored number, snapped, else its default.
  const sliderValue = (sl, s) => {
    const v = s && typeof s === "object" ? s[sl.key] : undefined;
    return typeof v === "number" && isFinite(v) ? snap(sl, v) : sl.def;
  };

  // A boon's icon: axidps's own (`axidps.buffIcon`, axidps 1.1.5 and later), an SVG shown as a
  // page image; "" when this axidps has none.
  function iconUrl(def, sdk) {
    const url = sdk && typeof sdk.buffIcon === "function" ? sdk.buffIcon(def.id) : "";
    return typeof url === "string" ? url : "";
  }

  // A boon's colour as CSS: the shape drawn for a boon without an icon, and the tiles' colour.
  const color = def => "#" + def.color.toString(16).padStart(6, "0");

  // How many boons the grid has room for (Infinity with rows at 0).
  const capacity = cfg => (cfg.rows > 0 ? cfg.columns * cfg.rows : Infinity);

  // Where `count` boons go: the grid's columns and rows, and each boon's [column, row].
  function grid(cfg, count) {
    const n = Math.min(count, capacity(cfg));
    const cols = Math.max(1, Math.min(cfg.columns, n));
    const rows = Math.max(1, Math.ceil(n / cols));
    const cells = [];
    for (let i = 0; i < n; i++) cells.push([i % cols, Math.floor(i / cols)]);
    return {cols, rows, cells};
  }

  // The whole boon list after the shown boon at `from` was dragged to place `to` among the
  // shown ones. Boons not shown (down, with the dim icon off) keep their places in the list.
  function reorder(all, shown, from, to) {
    if (from === to || from < 0 || from >= shown.length || to < 0 || to >= shown.length) return all.slice();
    const moved = shown.slice();
    const [id] = moved.splice(from, 1);
    moved.splice(to, 0, id);
    const slots = shown.map(x => all.indexOf(x)).sort((a, b) => a - b);
    const out = all.slice();
    slots.forEach((slot, i) => { out[slot] = moved[i]; });
    return out;
  }

  const api = {CHANNEL, DEFAULT_BOONS, MAX_BOONS, DEFAULT_SPEAK, SLIDERS, POSITIONS, DOWN, normalize, boonList, iconUrl, color, snap, sliderValue, capacity, grid, reorder};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.boonConfig = api;
})(typeof window !== "undefined" ? window : globalThis);
