// A stand-in for axidps's /_sdk/axidps.js, for looking at the windows outside the game while
// the plugin is unverified (axidps loads a `combat` plugin nowhere, not even in its own preview,
// until it is verified or covered by a developer pass). dev/serve.js serves it at the SDK's
// path. The page's query string sets the window's settings (`?boon=Quickness&size=96`);
// `edit=1` is Arrange mode; `scenario=none` sends no combat at all.
(function () {
  "use strict";
  const q = new URLSearchParams(location.search);
  const settings = {};
  for (const [k, v] of q) {
    if (k === "edit" || k === "scenario" || k === "bg" || k === "fight" || k === "sdk") continue;
    settings[k] = v === "true" ? true : v === "false" ? false : v !== "" && !isNaN(Number(v)) ? Number(v) : v;
  }
  const handlers = {};
  const last = {};
  const emit = (type, v) => {
    if (type !== "combat") last[type] = v;
    for (const fn of handlers[type] || []) fn(v);
  };
  window.axidps = {
    api: 1,
    events: ["combat", "settings", "edit", "look", "channel"],
    on(type, fn) { (handlers[type] = handlers[type] || []).push(fn); if (type in last) fn(last[type]); },
    ready(fn) { setTimeout(() => fn({plugin: "darkredbeard.boon-tracker", window: "boon-1", api: 1, permissions: ["combat"]}), 0); },
    window: {setTitle(t) { document.title = t; }, setStatus() {}, autoSize() {}, resize() {}},
    settings: {get: () => ({...settings}), set(v) { console.info("settings.set", JSON.stringify(v)); }},
    send(channel, data) { console.info("send", channel, JSON.stringify(data)); },
    // axidps 1.1.5's buffIcon (the meter's SVGs, served by dev/serve.js from the installed
    // axidps); `sdk=1.1.4` in the query string leaves it out, as older axidps does, and
    // `sdk=broken` gives URLs that don't load: either way each boon is its shape in its colour.
    ...(q.get("sdk") === "1.1.4" ? {} : {buffIcon(buff) {
      const files = {743: "aegis", 30328: "alacrity", 725: "fury", 740: "might", 717: "protection", 1187: "quickness",
        718: "regeneration", 26980: "resistance", 873: "resolution", 1122: "stability", 719: "swiftness", 726: "vigor"};
      const f = files[Number(buff)];
      return f ? `/_sdk/icons/buffs/${q.get("sdk") === "broken" ? "missing-" : ""}${f}.svg` : "";
    }}),
    toast(text, kind) { console.info("toast", kind || "info", text); },
    sound(name) { console.info("sound", name, `at ${(performance.now() / 1000).toFixed(2)} s`); },
    esc: s => String(s),
  };
  document.documentElement.style.setProperty("--font", "'Segoe UI', sans-serif");
  // A rough copy of one axidps theme, for the settings page.
  const theme = {"--text": "#d8dde6", "--title": "#f2f4f8", "--dim": "#8a93a3", "--raise": "#1d2230", "--raise-hi": "#262c3c",
    "--line": "#323a4c", "--accent": "#6c9cff", "--accent-hi": "#9cbcff", "--accent-soft": "#24304a", "--btn": "#2a3142",
    "--btn-hi": "#343c50", "--rs": "4px", "--bw": "1px", "--fs": "13px"};
  for (const [k, v] of Object.entries(theme)) document.documentElement.style.setProperty(k, v);
  document.documentElement.style.font = "13px 'Segoe UI', sans-serif";
  document.documentElement.style.color = "var(--text)";
  // Something game-like behind the window (in the game its background is see-through).
  document.documentElement.style.background = q.get("bg") || "#3b4a3f";
  setTimeout(() => {
    // The boons window keeps the settings page's copy under `shared`; the page owns them.
    emit("settings", location.pathname.endsWith("/boon.html") ? {shared: settings} : settings);
    emit("edit", q.get("edit") === "1");
    emit("look", {});
  }, 0);
  if (q.get("scenario") === "none") return;

  // A 20 s loop on you (agent 7): Stability 3 stacks, Might 12, Quickness twice, Swiftness,
  // an endless Aegis that a block takes at 14 s; Stability is stripped at 11 s. A foe (agent 9)
  // hits you every 2 s, so you are always in a fight; `fight=0` leaves the hits out.
  const ME = 7, FOE = 9, BASE = 1_000_000;
  const plan = [];
  const add = (at, e) => plan.push({at, e});
  add(0, {type: "buff", skill: 1122, duration: 8000});
  add(0.2, {type: "buff", skill: 1122, duration: 6000});
  add(0.4, {type: "buff", skill: 1122, duration: 10000});
  for (let i = 0; i < 12; i++) add(0.1 * i, {type: "buff", skill: 740, duration: 15000});
  add(0, {type: "buff", skill: 1187, duration: 5000});
  add(0.5, {type: "buff", skill: 1187, duration: 5000});
  add(0, {type: "buff", skill: 719, duration: 12000});
  add(1, {type: "buff", skill: 743, duration: 4294967295});
  add(11, {type: "buff_end", skill: 1122});
  add(14, {type: "buff_end", skill: 743});
  if (q.get("fight") !== "0") for (let at = 0; at < 20; at += 2) add(at, {type: "strike", skill: 5, value: 300, result: "normal", from: FOE});
  plan.sort((a, b) => a.at - b.at);

  const start = performance.now();
  let next = 0, loop = 0, seq = 0;
  setInterval(() => {
    const now = performance.now();
    const events = [];
    for (;;) {
      if (next >= plan.length) { next = 0; loop++; }
      const at = start + (loop * 20 + plan[next].at) * 1000;
      if (at > now) break;
      const {e} = plan[next++];
      const {from, ...row} = e;
      events.push({...row, seq: ++seq, t: Math.round(at - start) + BASE, src: from || (e.type === "buff" ? 4 : 0), dst: ME});
    }
    if (events.length) {
      emit("combat", {events, agents: {[ME]: {kind: "squad", me: true}, 4: {kind: "squad", me: false}, [FOE]: {kind: "npc"}}, skills: {}, missed: 0});
    }
  }, 500);
})();
