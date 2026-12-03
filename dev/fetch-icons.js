// Downloads the twelve boon icons that the plugin bundles in icons/, from ArenaNet's image
// server (the files axidps's own meter shows), and checks each is a 32x32 PNG before keeping it.
//   node dev/fetch-icons.js
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const M = require("../model.js");

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const root = path.resolve(__dirname, "..");

(async () => {
  fs.mkdirSync(path.join(root, "icons"), {recursive: true});
  let bad = 0;
  for (const b of M.BOONS) {
    const url = M.ICON_SOURCE + b.source;
    const res = await fetch(url);
    const body = Buffer.from(await res.arrayBuffer());
    const png = res.ok && body.length > 24 && body.subarray(0, 8).equals(PNG) && body.toString("latin1", 12, 16) === "IHDR";
    const w = png ? body.readUInt32BE(16) : 0, h = png ? body.readUInt32BE(20) : 0;
    if (!png || w !== 32 || h !== 32) {
      console.error(`${b.name}: ${url} gave ${res.status}, ${body.length} bytes, ${png ? `${w}x${h} PNG` : "not a PNG"}`);
      bad++;
      continue;
    }
    fs.writeFileSync(path.join(root, b.icon), body);
    console.log(`${b.name.padEnd(12)} ${b.icon}  ${body.length} bytes`);
  }
  process.exitCode = bad ? 1 : 0;
})();
