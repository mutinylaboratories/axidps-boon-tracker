// Builds the store package: dist/boon-tracker.zip, with axidps-plugin.json at its root and only
// the files the plugin runs on (the same set dev/deploy.js copies to the game).
//
//   node dev/package.js
//
// It stages the files with dev/deploy.js (which runs the tests and checks the manifest first),
// checks them with axidps's own `plugin check` when axidps is installed, and zips them with
// forward-slash names, as the registry requires.
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const {spawnSync} = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(ROOT, "dist", "boon-tracker.zip");
const stage = fs.mkdtempSync(path.join(os.tmpdir(), "boon-tracker-"));
const run = (cmd, args, opts = {}) => spawnSync(cmd, args, {encoding: "utf8", ...opts});
const stop = why => { fs.rmSync(stage, {recursive: true, force: true}); console.error(`not packaged: ${why}`); process.exit(1); };

const dep = run(process.execPath, [path.join(__dirname, "deploy.js"), stage]);
if (dep.status !== 0) stop(dep.stderr || dep.stdout);

// axidps's own check, when it is installed here (Windows).
const axidps = process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "Programs", "axidps", "axidps.exe");
if (axidps && fs.existsSync(axidps)) {
  const log = path.join(stage, "..", `${path.basename(stage)}-check.txt`);
  const ps = `Start-Process -FilePath '${axidps}' -ArgumentList 'plugin','check','${stage}' -RedirectStandardOutput '${log}' -NoNewWindow -Wait`;
  run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ps]);
  const said = fs.existsSync(log) ? fs.readFileSync(log, "utf8").trim() : "";
  fs.rmSync(log, {force: true});
  if (!said.startsWith("ok:")) stop(`axidps plugin check: ${said || "no answer"}`);
  console.log(`axidps plugin check: ${said}`);
}

// Zip with Python's zipfile: names relative to the stage, "/" between folders.
fs.mkdirSync(path.dirname(OUT), {recursive: true});
fs.rmSync(OUT, {force: true});
const zipper = `
import os, sys, zipfile
src, out = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
    for d, _, files in os.walk(src):
        for f in sorted(files):
            full = os.path.join(d, f)
            z.write(full, os.path.relpath(full, src).replace(os.sep, "/"))
`;
const zip = run("python", ["-I", "-c", zipper, stage, OUT]);
fs.rmSync(stage, {recursive: true, force: true});
if (zip.status !== 0) stop(zip.stderr);
console.log(`packaged ${path.relative(ROOT, OUT)} (${(fs.statSync(OUT).size / 1024).toFixed(0)} KB)`);
