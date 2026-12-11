// The AxiDPS tenets (https://dps.axi.link/docs/tenets/), as far as a test can hold the plugin to
// them: it makes no sound and shows no notice, bundles nothing to play, and has no setting for an
// alert, a warning colour, a red look for a boon that dropped, or a countdown finer than whole
// seconds.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// The files the plugin runs on: its pages and scripts at the top of the folder (dev/ and the
// tests stay out of the package).
const runtime = fs.readdirSync(__dirname).filter(f => /\.(js|html)$/.test(f) && !f.endsWith(".test.js"));

test("the plugin never asks axidps for a sound or a notice, and plays nothing itself", () => {
  assert.ok(runtime.includes("boon.js") && runtime.includes("settings.js"));
  for (const f of runtime) {
    const text = fs.readFileSync(path.join(__dirname, f), "utf8");
    for (const banned of ["axidps.sound", "axidps.toast", "new Audio", "<audio", "AudioContext", "speechSynthesis"]) {
      assert.ok(!text.includes(banned), `${f} uses ${banned}`);
    }
  }
});

test("nothing to play is bundled", () => {
  const found = [];
  const walk = dir => {
    for (const e of fs.readdirSync(dir, {withFileTypes: true})) {
      if ([".git", "node_modules", "dist"].includes(e.name)) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (/\.(wav|mp3|ogg|flac|m4a)$/i.test(e.name)) found.push(path.relative(__dirname, full));
    }
  };
  walk(__dirname);
  assert.deepEqual(found, []);
});

test("no setting for an alert, a warning or tenths of a second", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, "axidps-plugin.json"), "utf8"));
  const declared = manifest.windows.flatMap(w => w.settings || []).map(s => s.key);
  assert.deepEqual(declared, ["stacks", "uptime", "sweep"]);
  const C = require("./config.js");
  assert.deepEqual(C.SLIDERS.map(s => s.key), ["columns", "rows", "size", "text-scale", "opacity"]);
  for (const s of manifest.windows.flatMap(w => w.settings || []).concat(C.SLIDERS)) {
    assert.doesNotMatch(s.label, /alert|warn|tenth|sound|voice|say/i, s.label);
  }
  assert.deepEqual(C.DOWN, [["Dimmed", "dim"], ["Hidden", "hide"]], "a boon that is down is dimmed or hidden, never red");
});
