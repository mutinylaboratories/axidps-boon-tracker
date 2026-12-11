// Copies the plugin into the folder axidps loads it from, all at once.
//
//   node dev/deploy.js [target]      (default: ../axidps-boon-tracker-live)
//   node dev/deploy.js --reload      also when nothing changed: re-dates the pages so axidps
//                                    reloads the plugin's windows (no game restart needed)
//
// axidps (developer mode) reloads a plugin once its files have been still for 0.2 s. Edited here
// one file at a time, it would load half-finished changes; this writes every changed file in one
// burst (all read first), so it reloads once, with files that belong together. Before copying it
// runs the tests and checks the manifest is what dev/make-manifest.js writes; either failing
// stops it, and nothing is copied.
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const {spawnSync} = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const args = process.argv.slice(2);
const reload = args.includes("--reload");
const named = args.find(a => !a.startsWith("--"));
const target = path.resolve(named || path.join(ROOT, "..", "axidps-boon-tracker-live"));

// What the plugin needs at run time: the manifest, its pages and scripts, and the licence and
// readme. Not dev/, not the tests. (icons/*.png and sounds/*.wav only so that a folder deployed
// by an earlier version, which bundled icons until 1.1.0 and spoken alerts until 1.2.0, has them
// removed.)
function runtimeFiles(dir) {
  const out = [];
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) {
      if (name === "icons") for (const f of fs.readdirSync(full)) if (f.endsWith(".png")) out.push(`icons/${f}`);
      if (name === "sounds") for (const f of fs.readdirSync(full)) if (f.endsWith(".wav")) out.push(`sounds/${f}`);
    } else if (["axidps-plugin.json", "LICENSE", "README.md"].includes(name) || name.endsWith(".html")
      || (name.endsWith(".js") && !name.endsWith(".test.js"))) {
      out.push(name);
    }
  }
  return out.sort();
}

function stop(why) {
  console.error(`not deployed: ${why}`);
  process.exit(1);
}

if (target === ROOT || target.startsWith(ROOT + path.sep)) stop("the target is inside the project");

// The tests.
const test = spawnSync(process.execPath, ["--test"], {cwd: ROOT, encoding: "utf8"});
if (test.status !== 0) stop(`the tests fail\n${test.stdout}${test.stderr}`);

// The manifest is the one make-manifest.js writes.
const fresh = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "boon-manifest-")), "axidps-plugin.json");
const made = spawnSync(process.execPath, [path.join(ROOT, "dev", "make-manifest.js"), fresh], {encoding: "utf8"});
if (made.status !== 0) stop(`dev/make-manifest.js failed\n${made.stderr}`);
const current = fs.readFileSync(path.join(ROOT, "axidps-plugin.json"));
const wanted = fs.readFileSync(fresh);
fs.rmSync(path.dirname(fresh), {recursive: true, force: true});
if (!current.equals(wanted)) stop("axidps-plugin.json is out of date: run node dev/make-manifest.js axidps-plugin.json");

// Everything read first, then written in one go.
const files = runtimeFiles(ROOT);
const data = new Map(files.map(f => [f, fs.readFileSync(path.join(ROOT, f))]));
const changed = files.filter(f => {
  const there = path.join(target, f);
  return !fs.existsSync(there) || !fs.readFileSync(there).equals(data.get(f));
});
const gone = fs.existsSync(target) ? runtimeFiles(target).filter(f => !data.has(f)) : [];

fs.mkdirSync(target, {recursive: true});
for (const f of changed) fs.writeFileSync(path.join(target, f), data.get(f));
for (const f of gone) fs.rmSync(path.join(target, f));
for (const old of ["icons", "sounds"].map(d => path.join(target, d))) {
  if (fs.existsSync(old) && !fs.readdirSync(old).length) fs.rmdirSync(old);
}

const version = JSON.parse(data.get("axidps-plugin.json")).version;
// The same pages with a new date: axidps sees a change and reloads the plugin's windows.
function redate() {
  const now = new Date();
  for (const f of files.filter(f => f.endsWith(".html"))) fs.utimesSync(path.join(target, f), now, now);
}
if (reload) redate();
// After a new manifest axidps has left the hub's settings page empty until the windows reload
// once more (seen three times, 2026-12-03), so that reload follows by itself.
if (changed.includes("axidps-plugin.json")) {
  setTimeout(() => { redate(); console.log("the manifest changed: the windows were reloaded once more"); }, 2000);
}
if (!changed.length && !gone.length) console.log(`nothing to deploy: ${target} already has ${version}` + (reload ? "; its windows reload" : ""));
else {
  console.log(`deployed ${version} to ${target}`);
  for (const f of changed) console.log(`  ${f}`);
  for (const f of gone) console.log(`  ${f} (removed)`);
}
