// Serves this plugin with the stand-in SDK, for looking at it in a browser:
//   node dev/serve.js [port]   then open http://127.0.0.1:8712/boon.html?boon=Stability
"use strict";
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const port = Number(process.argv[2]) || 8712;
const types = {".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".png": "image/png"};

http.createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  // dev/readme-art.html saves the README's pictures here: POST /media/<name>.png, a PNG.
  const save = /^\/media\/([a-z0-9-]+\.png)$/.exec(url.pathname);
  if (req.method === "POST" && save) {
    const parts = [];
    req.on("data", c => parts.push(c));
    req.on("end", () => {
      const body = Buffer.concat(parts);
      if (body.length > 2 * 1024 * 1024 || body.toString("latin1", 1, 4) !== "PNG") { res.writeHead(400).end("not a PNG"); return; }
      fs.mkdirSync(path.join(root, "media"), {recursive: true});
      fs.writeFileSync(path.join(root, "media", save[1]), body);
      res.writeHead(200).end(`saved media/${save[1]}`);
    });
    return;
  }
  // axidps 1.1.5's boon icons (axidps.buffIcon), read from the installed axidps, which has them
  // under overlay/page/icons/buffs/ (they are axidps's files, not bundled with this plugin).
  const buff = /^\/_sdk\/icons\/buffs\/([a-z-]+\.svg)$/.exec(url.pathname);
  if (buff) {
    const dir = path.join(process.env.LOCALAPPDATA || "", "Programs", "axidps", "overlay", "page", "icons", "buffs");
    fs.readFile(path.join(dir, buff[1]), (err, body) => {
      if (err) { res.writeHead(404).end("not found"); return; }
      res.writeHead(200, {"content-type": "image/svg+xml", "cache-control": "no-store"}).end(body);
    });
    return;
  }
  const file = url.pathname === "/_sdk/axidps.js"
    ? path.join(__dirname, "sdk-stub.js")
    : path.join(root, decodeURIComponent(url.pathname));
  if (!file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
  fs.readFile(file, (err, body) => {
    if (err) { res.writeHead(404).end("not found"); return; }
    res.writeHead(200, {"content-type": types[path.extname(file)] || "application/octet-stream", "cache-control": "no-store"});
    res.end(body);
  });
}).listen(port, "127.0.0.1", () => console.log(`http://127.0.0.1:${port}/boon.html`));
